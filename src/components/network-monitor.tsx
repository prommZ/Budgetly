"use client";

import { useEffect } from "react";
import { useNetworkStore } from "@/stores/network-store";
import { useAuthStore } from "@/stores/auth-store";
import { syncOfflineData } from "@/lib/firebase/sync-engine";
import { syncQueue } from "@/lib/firebase/sync-queue";
import { notifyQueueChanged } from "@/lib/firebase/firestore";
import { toast } from "sonner";

export function NetworkMonitor() {
  const { user } = useAuthStore();
  const { setOnline, setPendingSyncCount } = useNetworkStore();

  useEffect(() => {
    // Initial connection state setup
    const initialOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
    setOnline(initialOnline);

    if (user) {
      const initialCount = syncQueue.getQueue(user.uid).length;
      setPendingSyncCount(initialCount);
      notifyQueueChanged(user.uid);
    }
  }, [user, setOnline, setPendingSyncCount]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      toast.success("✅ Internet restored. Syncing your data...", {
        id: "network-status",
        duration: 4000,
      });
      
      if (user) {
        syncOfflineData(user.uid);
      }
    };

    const handleOffline = () => {
      setOnline(false);
      toast.error("⚠️ You are offline. Budgetly is running in offline mode. Changes will sync automatically when internet returns.", {
        id: "network-status",
        duration: 8000,
      });
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // If online on mount and user is active, trigger sync check
    if (navigator.onLine && user) {
      syncOfflineData(user.uid);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [user, setOnline]);

  return null;
}
