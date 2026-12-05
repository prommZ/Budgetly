import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { connectStorageEmulator, FirebaseStorage, getStorage } from "firebase/storage";

interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

interface FirebaseSingletonCache {
  app?: FirebaseApp;
  auth?: Auth;
  db?: Firestore;
  storage?: FirebaseStorage;
  authEmulatorConnected?: boolean;
  firestoreEmulatorConnected?: boolean;
  storageEmulatorConnected?: boolean;
}

const globalForFirebase = globalThis as typeof globalThis & {
  __budgetlyFirebase?: FirebaseSingletonCache;
};

function getCache(): FirebaseSingletonCache {
  if (!globalForFirebase.__budgetlyFirebase) {
    globalForFirebase.__budgetlyFirebase = {};
  }
  return globalForFirebase.__budgetlyFirebase;
}

export function isUsingFirebaseEmulators(): boolean {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
}

export function getFirebaseClientConfig(): FirebaseClientConfig {
  const useEmulators = isUsingFirebaseEmulators();
  return {
    apiKey:
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      (useEmulators ? "demo-budgetly-key" : ""),
    authDomain:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      (useEmulators ? "localhost" : ""),
    projectId:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      (useEmulators ? "budgetly-test" : ""),
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      (useEmulators ? "budgetly-test.appspot.com" : ""),
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
      (useEmulators ? "000000000000" : ""),
    appId:
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      (useEmulators ? "1:000000000000:web:budgetlytest" : ""),
  };
}

export function validateFirebaseConfig(): {
  valid: boolean;
  missingKeys: string[];
  message?: string;
} {
  const useEmulators = isUsingFirebaseEmulators();
  if (useEmulators) {
    return { valid: true, missingKeys: [] };
  }

  const requiredEnvPairs: Array<[string, string | undefined]> = [
    ["NEXT_PUBLIC_FIREBASE_API_KEY", process.env.NEXT_PUBLIC_FIREBASE_API_KEY],
    ["NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN],
    ["NEXT_PUBLIC_FIREBASE_PROJECT_ID", process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID],
    ["NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET],
    ["NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID", process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID],
    ["NEXT_PUBLIC_FIREBASE_APP_ID", process.env.NEXT_PUBLIC_FIREBASE_APP_ID],
  ];

  const missingKeys = requiredEnvPairs
    .filter(([, val]) => !val || val.trim() === "")
    .map(([key]) => key);

  if (missingKeys.length > 0) {
    return {
      valid: false,
      missingKeys,
      message: `Missing required Firebase Web environment variable(s): ${missingKeys.join(", ")}.`,
    };
  }

  return { valid: true, missingKeys: [] };
}

/**
 * Lazily returns the singleton FirebaseApp instance after validating required config.
 * Never logs actual secret/key values.
 */
export function getFirebaseApp(): FirebaseApp {
  const cache = getCache();
  if (cache.app) return cache.app;

  const validation = validateFirebaseConfig();
  if (!validation.valid) {
    throw new Error(validation.message || "Invalid Firebase Web configuration.");
  }

  const config = getFirebaseClientConfig();
  const app = !getApps().length ? initializeApp(config) : getApp();
  cache.app = app;
  return app;
}

/**
 * Lazily initializes Firebase Authentication in browser context only.
 * Prevents SSR/Next.js static page prerendering from invoking getAuth() prematurely.
 */
export function getFirebaseAuth(): Auth {
  if (typeof window === "undefined") {
    throw new Error("Firebase Authentication can only be initialized in a browser client context.");
  }

  const cache = getCache();
  if (cache.auth) return cache.auth;

  const app = getFirebaseApp();
  const authInstance = getAuth(app);
  cache.auth = authInstance;

  if (isUsingFirebaseEmulators() && !cache.authEmulatorConnected) {
    cache.authEmulatorConnected = true;
    try {
      connectAuthEmulator(
        authInstance,
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099",
        { disableWarnings: true }
      );
    } catch {
      // Already connected during HMR
    }
  }

  return authInstance;
}

/**
 * Lazily returns the singleton Firestore instance.
 * Enables persistent multi-tab IndexedDB local cache on the client only.
 */
export function getFirebaseDb(): Firestore {
  const cache = getCache();
  if (cache.db) return cache.db;

  const app = getFirebaseApp();
  let dbInstance: Firestore;

  if (typeof window !== "undefined") {
    try {
      dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      // Fallback if Firestore was already initialized across HMR
      dbInstance = getFirestore(app);
    }
  } else {
    dbInstance = getFirestore(app);
  }

  cache.db = dbInstance;

  if (isUsingFirebaseEmulators() && !cache.firestoreEmulatorConnected) {
    cache.firestoreEmulatorConnected = true;
    try {
      const fsHost = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
      const fsPort = Number(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);
      connectFirestoreEmulator(dbInstance, fsHost, fsPort);
    } catch {
      // Already connected during HMR
    }
  }

  return dbInstance;
}

/**
 * Lazily returns the singleton Firebase Storage instance in browser context.
 */
export function getFirebaseStorage(): FirebaseStorage {
  if (typeof window === "undefined") {
    throw new Error("Firebase Storage can only be initialized in a browser client context.");
  }

  const cache = getCache();
  if (cache.storage) return cache.storage;

  const app = getFirebaseApp();
  const storageInstance = getStorage(app);
  cache.storage = storageInstance;

  if (isUsingFirebaseEmulators() && !cache.storageEmulatorConnected) {
    cache.storageEmulatorConnected = true;
    try {
      const stHost = process.env.NEXT_PUBLIC_STORAGE_EMULATOR_HOST || "127.0.0.1";
      const stPort = Number(process.env.NEXT_PUBLIC_STORAGE_EMULATOR_PORT || 9199);
      connectStorageEmulator(storageInstance, stHost, stPort);
    } catch {
      // Already connected during HMR
    }
  }

  return storageInstance;
}
