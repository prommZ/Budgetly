import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  Timestamp,
  getAggregateFromServer,
  sum,
  runTransaction,
  writeBatch,
  QueryConstraint,
  DocumentData,
  Unsubscribe,
} from "firebase/firestore";
import { roundAmount } from "@/lib/money";
import { getFirebaseDb } from "./config";
import { syncQueue } from "./sync-queue";
import { useNetworkStore } from "@/stores/network-store";
import { normalizeDocumentDates, rehydrateTimestamps } from "@/lib/date-utils";

// Registry for active snapshot listeners so we can re-trigger UI updates when offline queue changes
interface ActiveListener {
  uid: string;
  collectionName: string;
  callback: (data: DocumentData[]) => void;
  latestRawData: DocumentData[];
}

const activeListeners = new Set<ActiveListener>();

// Helper to notify active listeners when queue changes
export function notifyQueueChanged(uid: string) {
  const store = useNetworkStore.getState();
  const queue = syncQueue.getQueue(uid);
  store.setPendingSyncCount(queue.length);

  activeListeners.forEach((listener) => {
    if (listener.uid === uid) {
      const overriddenData = applyQueueOverrides(uid, listener.collectionName, listener.latestRawData);
      listener.callback(overriddenData);
    }
  });
}

// Dynamically apply local sync queue overrides to raw Firestore query arrays
export function applyQueueOverrides(uid: string, collectionName: string, items: any[]): any[] {
  const queue = syncQueue.getQueue(uid);
  const relevantOps = queue.filter((op) => op.collectionName === collectionName);
  
  let result = [...items];

  // Apply queued changes sequentially
  for (const op of relevantOps) {
    const hydratedOpData = rehydrateTimestamps(op.data);
    if (op.action === "add") {
      result.unshift(
        normalizeDocumentDates({
          id: op.id,
          ...hydratedOpData,
          isPending: true, // Optimistic flag to render pending badge
        })
      );
    } else if (op.action === "update") {
      result = result.map((item) => {
        if (item.id === op.docId || item.id === op.id) {
          return normalizeDocumentDates({
            ...item,
            ...hydratedOpData,
            isPending: true,
          });
        }
        return item;
      });
    } else if (op.action === "delete") {
      result = result.filter((item) => item.id !== op.docId && item.id !== op.id);
    }
  }

  return result;
}

// ─── Get Collection Reference ────────────────────────────
function getCollectionRef(uid: string, collectionName: string) {
  return collection(getFirebaseDb(), "users", uid, collectionName);
}

// ─── Add Document ────────────────────────────────────────
export async function addDocument(
  uid: string,
  collectionName: string,
  data: DocumentData
) {
  const sanitizedData = rehydrateTimestamps(data);
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    // Client is offline, write to local sync queue instead
    const tempId = syncQueue.enqueue(uid, {
      action: "add",
      collectionName,
      data: {
        ...sanitizedData,
        createdAt: Timestamp.now(),
      },
    });
    notifyQueueChanged(uid);
    return tempId;
  }

  try {
    const colRef = getCollectionRef(uid, collectionName);
    const docRef = await addDoc(colRef, {
      ...sanitizedData,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  } catch (err) {
    console.error(`Error in addDocument inside ${collectionName}:`, err);
    throw new Error(`Failed to add record to ${collectionName}. Please check connectivity.`);
  }
}

// ─── Set Document (with custom ID) ──────────────────────
export async function setDocument(
  uid: string,
  collectionName: string,
  docId: string,
  data: DocumentData,
  merge: boolean = true
) {
  const sanitizedData = rehydrateTimestamps(data);
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    // Record an add/set action to play back when connection restored
    syncQueue.enqueue(uid, {
      action: "add",
      collectionName,
      docId,
      data: sanitizedData,
    });
    notifyQueueChanged(uid);
    return;
  }

  try {
    const docRef = doc(getFirebaseDb(), "users", uid, collectionName, docId);
    await setDoc(docRef, sanitizedData, { merge });
  } catch (err) {
    console.error(`Error in setDocument inside ${collectionName}:`, err);
    throw new Error(`Failed to save record to ${collectionName}.`);
  }
}

// ─── Update Document ────────────────────────────────────
export async function updateDocument(
  uid: string,
  collectionName: string,
  docId: string,
  data: Partial<DocumentData>
) {
  const sanitizedData = rehydrateTimestamps(data);
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    if (docId.startsWith("temp-")) {
      const queue = syncQueue.getQueue(uid);
      const updatedQueue = queue.map((op) => {
        if (op.id === docId && op.action === "add") {
          return {
            ...op,
            data: {
              ...op.data,
              ...sanitizedData,
            },
          };
        }
        return op;
      });
      syncQueue.saveQueue(uid, updatedQueue);
    } else {
      syncQueue.enqueue(uid, {
        action: "update",
        collectionName,
        docId,
        data: sanitizedData,
      });
    }
    notifyQueueChanged(uid);
    return;
  }

  try {
    const docRef = doc(getFirebaseDb(), "users", uid, collectionName, docId);
    await updateDoc(docRef, { ...sanitizedData, updatedAt: Timestamp.now() });
  } catch (err) {
    console.error(`Error in updateDocument inside ${collectionName}:`, err);
    throw new Error(`Failed to update record in ${collectionName}.`);
  }
}

// ─── Delete Document ────────────────────────────────────
export async function deleteDocument(
  uid: string,
  collectionName: string,
  docId: string
) {
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    if (docId.startsWith("temp-")) {
      let queue = syncQueue.getQueue(uid);
      queue = queue.filter((op) => op.id !== docId);
      syncQueue.saveQueue(uid, queue);
    } else {
      syncQueue.enqueue(uid, {
        action: "delete",
        collectionName,
        docId,
        data: {},
      });
    }
    notifyQueueChanged(uid);
    return;
  }

  try {
    const docRef = doc(getFirebaseDb(), "users", uid, collectionName, docId);
    await deleteDoc(docRef);
  } catch (err) {
    console.error(`Error in deleteDocument inside ${collectionName}:`, err);
    throw new Error(`Failed to delete record from ${collectionName}.`);
  }
}

// ─── Get Single Document ─────────────────────────────────
export async function getDocument(
  uid: string,
  collectionName: string,
  docId: string
) {
  try {
    const docRef = doc(getFirebaseDb(), "users", uid, collectionName, docId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return normalizeDocumentDates({ id: docSnap.id, ...docSnap.data() });
    }
    return null;
  } catch (err) {
    console.error(`Error in getDocument inside ${collectionName}:`, err);
    return null;
  }
}

// ─── Get All Documents ───────────────────────────────────
export async function getDocuments(
  uid: string,
  collectionName: string,
  constraints: QueryConstraint[] = []
) {
  try {
    const colRef = getCollectionRef(uid, collectionName);
    const q = query(colRef, ...constraints);
    const snapshot = await getDocs(q);
    const data = snapshot.docs.map((doc) =>
      normalizeDocumentDates({ id: doc.id, ...doc.data() })
    );
    return applyQueueOverrides(uid, collectionName, data);
  } catch (err) {
    console.error(`Error in getDocuments inside ${collectionName}:`, err);
    return applyQueueOverrides(uid, collectionName, []);
  }
}

// ─── Realtime Listener ──────────────────────────────────
export function onSnapshotListener(
  uid: string,
  collectionName: string,
  callback: (data: DocumentData[]) => void,
  constraints: QueryConstraint[] = []
): Unsubscribe {
  const colRef = getCollectionRef(uid, collectionName);
  const q = query(colRef, ...constraints);
  
  const listenerObj: ActiveListener = {
    uid,
    collectionName,
    callback,
    latestRawData: [],
  };
  activeListeners.add(listenerObj);

  const unsub = onSnapshot(
    q,
    (snapshot) => {
      const data = snapshot.docs.map((doc) =>
        normalizeDocumentDates({ id: doc.id, ...doc.data() })
      );
      listenerObj.latestRawData = data;
      
      const overriddenData = applyQueueOverrides(uid, collectionName, data);
      callback(overriddenData);
    },
    (err) => {
      console.error(`onSnapshot error for ${collectionName}:`, err);
    }
  );

  return () => {
    activeListeners.delete(listenerObj);
    unsub();
  };
}

// ─── Get User Profile ────────────────────────────────────
export async function getUserProfile(uid: string) {
  try {
    const docRef = doc(getFirebaseDb(), "users", uid, "profile", "data");
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return normalizeDocumentDates(docSnap.data());
    }
    return null;
  } catch (err) {
    console.error("Error in getUserProfile:", err);
    throw err; // Rethrow to let AuthProvider handle localStorage fallback
  }
}

// ─── Set User Profile ────────────────────────────────────
export async function setUserProfile(uid: string, data: DocumentData) {
  const sanitizedData = rehydrateTimestamps(data);
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    localStorage.setItem("cachedProfile", JSON.stringify({ ...sanitizedData, profileCompleted: true }));
    localStorage.setItem("profileCompleted", "true");

    let queue = syncQueue.getQueue(uid);
    queue = queue.filter((op) => !(op.collectionName === "profile" && op.action === "set_profile"));
    syncQueue.saveQueue(uid, queue);

    syncQueue.enqueue(uid, {
      action: "set_profile",
      collectionName: "profile",
      data: sanitizedData,
    });
    
    notifyQueueChanged(uid);
    return;
  }

  try {
    const docRef = doc(getFirebaseDb(), "users", uid, "profile", "data");
    await setDoc(docRef, { ...sanitizedData, updatedAt: Timestamp.now() }, { merge: true });
  } catch (err) {
    console.error("Error in setUserProfile:", err);
    throw new Error("Failed to save user profile configuration.");
  }
}

// ─── Check Username Availability ─────────────────────────
export async function isUsernameAvailable(username: string): Promise<boolean> {
  try {
    const docRef = doc(getFirebaseDb(), "usernames", username.toLowerCase());
    const docSnap = await getDoc(docRef);
    return !docSnap.exists();
  } catch (err) {
    console.error("Error in isUsernameAvailable:", err);
    return true; 
  }
}

// ─── Reserve Username ────────────────────────────────────
export async function reserveUsername(username: string, uid: string) {
  try {
    const docRef = doc(getFirebaseDb(), "usernames", username.toLowerCase());
    await setDoc(docRef, { uid, createdAt: Timestamp.now() });
  } catch (err) {
    console.error("Error in reserveUsername:", err);
    throw new Error("Username reservation failed.");
  }
}

// ─── Release Username ────────────────────────────────────
export async function releaseUsername(username: string) {
  try {
    const docRef = doc(getFirebaseDb(), "usernames", username.toLowerCase());
    await deleteDoc(docRef);
  } catch (err) {
    console.error("Error in releaseUsername:", err);
  }
}

// ─── Add Audit Log ───────────────────────────────────────
export async function addAuditLog(
  uid: string,
  actionType: "CREATE" | "UPDATE" | "DELETE",
  collectionName: string,
  docId: string,
  oldValue: any,
  newValue: any
) {
  try {
    await addDocument(uid, "audit_logs", {
      actionType,
      collectionName,
      docId,
      oldValue: oldValue || null,
      newValue: newValue || null,
      timestamp: Timestamp.now(),
    });
  } catch (err) {
    console.error("Failed to add audit log:", err);
  }
}

// ─── Efficient Server Aggregation (sum of amount) ────────
export async function getCollectionAmountSum(
  uid: string,
  collectionName: string
): Promise<number | null> {
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    return null;
  }

  try {
    const colRef = getCollectionRef(uid, collectionName);
    const snapshot = await getAggregateFromServer(colRef, {
      total: sum("amount"),
    });
    const baseTotal = Number(snapshot.data().total || 0);

    // Adjust for any offline-queued adds not yet synced to Firestore
    const queue = syncQueue.getQueue(uid);
    let delta = 0;
    for (const op of queue) {
      if (op.collectionName !== collectionName) continue;
      if (op.action === "add" && typeof op.data?.amount === "number") {
        delta += op.data.amount;
      }
    }

    return baseTotal + delta;
  } catch (err) {
    console.warn(`Unable to compute aggregate sum for ${collectionName}:`, err);
    return null;
  }
}

// ─── Atomic Wallet Balance Adjustment ────────────────────
export async function adjustWalletBalance(
  uid: string,
  walletId: string | undefined,
  delta: number
): Promise<void> {
  if (!walletId || !Number.isFinite(delta) || delta === 0) return;
  const store = useNetworkStore.getState();
  if (!store.isOnline) {
    const existing = (await getDocuments(uid, "wallets")) as any[];
    const target = existing.find((w) => w.id === walletId);
    if (target) {
      await updateDocument(uid, "wallets", walletId, {
        currentBalance: roundAmount((Number(target.currentBalance) || 0) + delta),
      });
    }
    return;
  }

  try {
    const dbInstance = getFirebaseDb();
    const walletRef = doc(dbInstance, "users", uid, "wallets", walletId);
    await runTransaction(dbInstance, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) return;
      const current = Number(snap.data().currentBalance || 0);
      tx.update(walletRef, {
        currentBalance: roundAmount(current + delta),
        updatedAt: Timestamp.now(),
      });
    });
  } catch (err) {
    console.warn("Wallet balance adjustment failed:", err);
  }
}

// ─── Atomic Wallet-to-Wallet Transfer ────────────────────
export async function executeWalletTransfer(
  uid: string,
  params: {
    fromWalletId: string;
    fromWalletName: string;
    toWalletId: string;
    toWalletName: string;
    amount: number;
    currency: string;
    date: Date;
    notes?: string;
  }
): Promise<string> {
  if (params.fromWalletId === params.toWalletId) {
    throw new Error("Source and destination wallets must be different.");
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error("Transfer amount must be positive.");
  }

  const dbInstance = getFirebaseDb();
  const linkedTransferId = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const transferRef = doc(collection(dbInstance, "users", uid, "transfers"));
  const fromRef = doc(dbInstance, "users", uid, "wallets", params.fromWalletId);
  const toRef = doc(dbInstance, "users", uid, "wallets", params.toWalletId);

  await runTransaction(dbInstance, async (tx) => {
    const fromSnap = await tx.get(fromRef);
    const toSnap = await tx.get(toRef);
    if (!fromSnap.exists() || !toSnap.exists()) {
      throw new Error("One or both wallets could not be found.");
    }

    const fromBal = Number(fromSnap.data().currentBalance || 0);
    const toBal = Number(toSnap.data().currentBalance || 0);

    tx.update(fromRef, {
      currentBalance: roundAmount(fromBal - params.amount),
      updatedAt: Timestamp.now(),
    });
    tx.update(toRef, {
      currentBalance: roundAmount(toBal + params.amount),
      updatedAt: Timestamp.now(),
    });
    tx.set(transferRef, {
      userId: uid,
      fromWalletId: params.fromWalletId,
      fromWalletName: params.fromWalletName,
      toWalletId: params.toWalletId,
      toWalletName: params.toWalletName,
      amount: roundAmount(params.amount),
      currency: params.currency || "INR",
      date: Timestamp.fromDate(params.date),
      notes: params.notes || "",
      linkedTransferId,
      createdAt: Timestamp.now(),
    });
  });

  return transferRef.id;
}

// ─── Deduplicated Notification Creation ──────────────────
export async function recordNotificationIfNew(
  uid: string,
  dedupeKey: string,
  payload: {
    type: string;
    priority?: "low" | "medium" | "high";
    title: string;
    message: string;
    actionUrl?: string;
  }
): Promise<boolean> {
  const safeId = dedupeKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const existing = await getDocument(uid, "notifications", safeId);
  if (existing) return false;

  await setDocument(
    uid,
    "notifications",
    safeId,
    {
      ...payload,
      dedupeKey,
      read: false,
      createdAt: Timestamp.now(),
    },
    false
  );
  return true;
}

// ─── Re-export query helpers ─────────────────────────────
export { where, orderBy, limit, Timestamp, query, writeBatch };
