"use client";
import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/topbar";
import { MobileDrawer } from "@/components/layout/mobile-drawer";
import { motion, AnimatePresence } from "framer-motion";
import { usePathname } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { useNetworkStore } from "@/stores/network-store";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { isOnline } = useNetworkStore();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background">
      {/* Desktop Sidebar */}
      <Sidebar />

      {/* Mobile Sidebar Drawer */}
      <MobileDrawer />

      {/* Main Container */}
      <div className="flex flex-col flex-1 h-full min-w-0 relative">
        {/* Connection Offline Warning Banner */}
        {!isOnline && (
          <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-500 text-xs font-semibold px-4 py-2.5 text-center flex items-center justify-center gap-2 select-none shrink-0 animate-pulse">
            <AlertTriangle className="h-4 w-4" />
            You are currently offline. Running in offline cache mode. Changes will synchronize automatically when online.
          </div>
        )}

        {/* Top Header Bar */}
        <TopBar />

        {/* Scrollable Page Content */}
        <main className="flex-1 overflow-y-auto bg-background/50 relative p-4 sm:p-6 md:p-8 no-scrollbar">
          <AnimatePresence mode="wait">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: "easeInOut" }}
              className="h-full w-full max-w-7xl mx-auto flex flex-col gap-6"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
