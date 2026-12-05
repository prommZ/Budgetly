import { syncQueue } from "./sync-queue";
import { setDocument, updateDocument, deleteDocument, setUserProfile, notifyQueueChanged } from "./firestore";
import { useNetworkStore } from "@/stores/network-store";
import { toast } from "sonner";

export async function syncOfflineData(uid: string) {
  const queue = syncQueue.getQueue(uid);
  if (queue.length === 0) return;

  const store = useNetworkStore.getState();
  if (store.isSyncing) return;

  store.setIsSyncing(true);

  // Define sync priorities matching the expected sync order:
  // 1. Profile
  // 2. Transactions (expenses, income)
  // 3. Debts
  // 4. Lending
  // 5. Portfolio
  // 6. Gullak
  const priorityOrder: Record<string, number> = {
    profile: 1,
    wallets: 1,
    expenses: 2,
    income: 2,
    transfers: 2,
    budgets: 3,
    subscriptions: 3,
    bills: 3,
    savings_goals: 3,
    goal_contributions: 4,
    debts: 3,
    lends: 4,
    assets: 5,
    gullak_config: 6,
    gullak_transactions: 6,
    financial_snapshots: 7,
  };

  const sortedQueue = [...queue].sort((a, b) => {
    const priorityA = priorityOrder[a.collectionName] || 10;
    const priorityB = priorityOrder[b.collectionName] || 10;
    if (priorityA !== priorityB) {
      return priorityA - priorityB;
    }
    return a.timestamp - b.timestamp;
  });

  const toastId = toast.info(`Syncing ${sortedQueue.length} pending changes...`, {
    duration: 10000,
  });

  try {
    for (let i = 0; i < sortedQueue.length; i++) {
      const op = sortedQueue[i];
      
      // Update syncing toast message dynamically
      toast.info(`Syncing changes (${i + 1}/${sortedQueue.length})...`, {
        id: toastId,
      });

      if (op.action === "add") {
        // Use setDocument to write to Firestore with our client-generated temp ID.
        // This ensures the ID remains identical to the optimistic UI representation
        // preventing duplicate keys, rendering blinks, or layout glitches.
        await setDocument(uid, op.collectionName, op.id, op.data);
      } else if (op.action === "update") {
        if (op.docId) {
          await updateDocument(uid, op.collectionName, op.docId, op.data);
        }
      } else if (op.action === "delete") {
        if (op.docId) {
          await deleteDocument(uid, op.collectionName, op.docId);
        }
      } else if (op.action === "set_profile") {
        await setUserProfile(uid, op.data);
      }

      // Dequeue upon successful operation processing
      syncQueue.dequeue(uid, op.id);
      
      // Re-trigger layout snapshot calculations to update active UI panels
      notifyQueueChanged(uid);
    }

    const syncTimeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    store.setLastSyncTime(syncTimeStr);
    store.setPendingSyncCount(0);

    toast.success("✅ All changes synced successfully.", {
      id: toastId,
    });
  } catch (err) {
    console.error("Offline sync playback failed:", err);
    const remainingCount = syncQueue.getQueue(uid).length;
    store.setPendingSyncCount(remainingCount);
    
    toast.error("Offline sync encountered an issue. Remaining changes will sync when network stabilizes.", {
      id: toastId,
    });
  } finally {
    store.setIsSyncing(false);
  }
}
