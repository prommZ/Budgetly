import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
} from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";

const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (useEmulators ? "demo-budgetly-key" : undefined),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (useEmulators ? "localhost" : undefined),
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (useEmulators ? "budgetly-test" : undefined),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || (useEmulators ? "budgetly-test.appspot.com" : undefined),
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || (useEmulators ? "1:000000000000:web:budgetlytest" : undefined),
};

// Initialize Firebase (prevent duplicate initialization)
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);

// Configure Firestore with persistent local caching for offline capability
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

export const storage = getStorage(app);

// Connect to local Firebase Emulators only when explicitly enabled for testing
const globalForEmulators = globalThis as typeof globalThis & { __budgetlyEmulatorsConnected?: boolean };
if (useEmulators && !globalForEmulators.__budgetlyEmulatorsConnected) {
  globalForEmulators.__budgetlyEmulatorsConnected = true;
  try {
    connectAuthEmulator(auth, process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
  } catch {
    // Already connected during HMR
  }
  try {
    const fsHost = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
    const fsPort = Number(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
    connectFirestoreEmulator(db, fsHost, fsPort);
  } catch {
    // Already connected during HMR
  }
  try {
    const stHost = process.env.NEXT_PUBLIC_STORAGE_EMULATOR_HOST || "127.0.0.1";
    const stPort = Number(process.env.NEXT_PUBLIC_STORAGE_EMULATOR_PORT || 9199);
    connectStorageEmulator(storage, stHost, stPort);
  } catch {
    // Already connected during HMR
  }
}

export default app;
