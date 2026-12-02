import { rehydrateTimestamps } from "@/lib/date-utils";

export interface QueuedOperation {
  id: string; // unique operation id, also acts as temp ID for optimistic UI
  action: "add" | "update" | "delete" | "set_profile";
  collectionName: string;
  docId?: string; // referenced target document ID for updates/deletes
  data: any;
  timestamp: number;
}

class SyncQueue {
  private getQueueKey(uid: string): string {
    return `budgetly_sync_queue_${uid}`;
  }

  getQueue(uid: string): QueuedOperation[] {
    if (typeof window === "undefined") return [];
    try {
      const data = localStorage.getItem(this.getQueueKey(uid));
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((op) => ({
        ...op,
        data: rehydrateTimestamps(op.data),
      }));
    } catch {
      return [];
    }
  }

  saveQueue(uid: string, queue: QueuedOperation[]): void {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(this.getQueueKey(uid), JSON.stringify(queue));
    } catch (e) {
      console.error("Failed to save sync queue", e);
    }
  }

  enqueue(uid: string, op: Omit<QueuedOperation, "id" | "timestamp">): string {
    // Generate a unique client-side ID to use for optimistic UI rendering and matching
    const tempId = `temp-${op.collectionName}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newOp: QueuedOperation = {
      ...op,
      id: tempId,
      timestamp: Date.now(),
    };
    const queue = this.getQueue(uid);
    queue.push(newOp);
    this.saveQueue(uid, queue);
    return tempId;
  }

  dequeue(uid: string, opId: string): void {
    let queue = this.getQueue(uid);
    queue = queue.filter((item) => item.id !== opId);
    this.saveQueue(uid, queue);
  }

  clear(uid: string): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem(this.getQueueKey(uid));
  }
}

export const syncQueue = new SyncQueue();
