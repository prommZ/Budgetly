import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";
import { storage } from "./config";

// ─── Upload Profile Picture ─────────────────────────────
export async function uploadProfilePicture(
  uid: string,
  file: File
): Promise<string> {
  const storageRef = ref(storage, `users/${uid}/profile-picture`);
  const snapshot = await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(snapshot.ref);
  return downloadURL;
}

// ─── Delete Profile Picture ─────────────────────────────
export async function deleteProfilePicture(uid: string): Promise<void> {
  const storageRef = ref(storage, `users/${uid}/profile-picture`);
  try {
    await deleteObject(storageRef);
  } catch {
    // File may not exist, ignore
  }
}

// ─── Upload Generic File ────────────────────────────────
export async function uploadFile(
  path: string,
  file: File
): Promise<string> {
  const storageRef = ref(storage, path);
  const snapshot = await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(snapshot.ref);
  return downloadURL;
}
