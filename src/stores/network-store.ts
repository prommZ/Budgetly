import { create } from "zustand";

interface NetworkState {
  isOnline: boolean;
  lastSyncTime: string | null;
  pendingSyncCount: number;
  isSyncing: boolean;
  setOnline: (online: boolean) => void;
  setLastSyncTime: (time: string | null) => void;
  setPendingSyncCount: (count: number) => void;
  setIsSyncing: (syncing: boolean) => void;
}

export const useNetworkStore = create<NetworkState>((set) => ({
  isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  lastSyncTime: typeof window !== "undefined" ? localStorage.getItem("lastSyncTime") : null,
  pendingSyncCount: 0,
  isSyncing: false,
  setOnline: (isOnline) => set({ isOnline }),
  setLastSyncTime: (lastSyncTime) => {
    if (lastSyncTime) {
      localStorage.setItem("lastSyncTime", lastSyncTime);
    }
    set({ lastSyncTime });
  },
  setPendingSyncCount: (pendingSyncCount) => set({ pendingSyncCount }),
  setIsSyncing: (isSyncing) => set({ isSyncing }),
}));
