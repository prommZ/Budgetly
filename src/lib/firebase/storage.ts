import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";
import { Timestamp } from "firebase/firestore";
import { getFirebaseStorage } from "./config";
import { AttachmentMeta } from "@/types";

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function validateAttachmentFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type)) {
    return {
      valid: false,
      error: "Unsupported file type. Upload JPG, PNG, WebP, or PDF.",
    };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      error: "File exceeds 5 MB size limit.",
    };
  }
  return { valid: true };
}

// ─── Upload Profile Picture ─────────────────────────────
export async function uploadProfilePicture(
  uid: string,
  file: File
): Promise<string> {
  const storageRef = ref(getFirebaseStorage(), `users/${uid}/profile-picture`);
  const snapshot = await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(snapshot.ref);
  return downloadURL;
}

// ─── Delete Profile Picture ─────────────────────────────
export async function deleteProfilePicture(uid: string): Promise<void> {
  const storageRef = ref(getFirebaseStorage(), `users/${uid}/profile-picture`);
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
  const storageRef = ref(getFirebaseStorage(), path);
  const snapshot = await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(snapshot.ref);
  return downloadURL;
}

// ─── Upload Secure User Financial Attachment ────────────
export async function uploadUserAttachment(
  uid: string,
  recordType: "expenses" | "income" | "bills" | "goals" | "receipts",
  file: File
): Promise<AttachmentMeta> {
  const check = validateAttachmentFile(file);
  if (!check.valid) {
    throw new Error(check.error || "Invalid attachment file");
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = `users/${uid}/attachments/${recordType}/${Date.now()}_${safeName}`;
  const storageRef = ref(getFirebaseStorage(), path);
  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type,
    customMetadata: {
      ownerUid: uid,
      recordType,
    },
  });
  const url = await getDownloadURL(snapshot.ref);

  return {
    url,
    path,
    name: file.name,
    mimeType: file.type,
    size: file.size,
    uploadedAt: Timestamp.now(),
  };
}

// ─── Delete Secure User Financial Attachment ────────────
export async function deleteUserAttachment(path?: string | null): Promise<void> {
  if (!path) return;
  try {
    const storageRef = ref(getFirebaseStorage(), path);
    await deleteObject(storageRef);
  } catch {
    // Ignore missing object
  }
}
