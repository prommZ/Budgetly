import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  User,
  updateProfile,
} from "firebase/auth";
import { getFirebaseAuth } from "./config";

// ─── Sign Up ─────────────────────────────────────────────
export async function signUp(email: string, password: string) {
  const userCredential = await createUserWithEmailAndPassword(getFirebaseAuth(), email, password);
  return userCredential.user;
}

// ─── Sign In ─────────────────────────────────────────────
export async function signIn(email: string, password: string) {
  const userCredential = await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  return userCredential.user;
}

// ─── Sign Out ────────────────────────────────────────────
export async function signOut() {
  await firebaseSignOut(getFirebaseAuth());
  if (typeof window !== "undefined") {
    localStorage.removeItem("cachedProfile");
    localStorage.removeItem("profileCompleted");
  }
}

// ─── Reset Password ──────────────────────────────────────
export async function resetPassword(email: string) {
  await sendPasswordResetEmail(getFirebaseAuth(), email);
}

// ─── Update Display Name ─────────────────────────────────
export async function updateUserProfile(user: User, displayName: string, photoURL?: string) {
  await updateProfile(user, { displayName, photoURL: photoURL || null });
}

// ─── Auth State Observer ─────────────────────────────────
export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(getFirebaseAuth(), callback);
}
