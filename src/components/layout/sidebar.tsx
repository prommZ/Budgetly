"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUIStore } from "@/stores/ui-store";
import { useNetworkStore } from "@/stores/network-store";
import { signOut } from "@/lib/firebase/auth";
import { NAV_GROUPS, APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  ArrowDownCircle,
  ArrowUpCircle,
  Target,
  BarChart3,
  CalendarDays,
  FileText,
  CreditCard,
  Handshake,
  Bell,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Briefcase,
  PiggyBank,
  AlertTriangle,
  Wallet,
  Repeat,
  Receipt,
  Flag,
  ShieldCheck,
  Users,
  Bot,
  LineChart,
  Sliders,
  Upload,
  Sparkles,
  Trophy,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";

const iconMap: Record<string, any> = {
  LayoutDashboard,
  ArrowDownCircle,
  ArrowUpCircle,
  Target,
  BarChart3,
  CalendarDays,
  FileText,
  CreditCard,
  Handshake,
  Bell,
  Settings,
  Briefcase,
  PiggyBank,
  Wallet,
  Repeat,
  Receipt,
  Flag,
  ShieldCheck,
  Users,
  Bot,
  LineChart,
  Sliders,
  Upload,
  Sparkles,
  Trophy,
};

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebarCollapsed } = useUIStore();
  const { isOnline, pendingSyncCount, lastSyncTime } = useNetworkStore();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out successfully");
    } catch {
      toast.error("Failed to sign out");
    }
  };

  return (
    <aside
      className={cn(
        "hidden md:flex flex-col h-screen bg-card border-r border-border transition-all duration-300 relative z-20",
        sidebarCollapsed ? "w-[72px]" : "w-64"
      )}
    >
      {/* Sidebar Header */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-border shrink-0">
        {!sidebarCollapsed && (
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            className="flex items-center gap-2"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white font-bold select-none shadow-sm">
              B
            </div>
            <span className="font-bold text-lg tracking-tight select-none">
              {APP_NAME}
            </span>
          </motion.div>
        )}
        {sidebarCollapsed && (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white font-bold select-none shadow-sm mx-auto">
            B
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 absolute -right-4 top-4 rounded-full border border-border bg-card shadow-sm hover:bg-accent hover:text-accent-foreground z-30"
          onClick={toggleSidebarCollapsed}
        >
          {sidebarCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Grouped Navigation list */}
      <nav className="flex-1 space-y-3 p-3 overflow-y-auto no-scrollbar">
        {NAV_GROUPS.map((group) => {
          const isGroupActive = group.items.some((i) => pathname === i.href);
          const isGroupCollapsed = !sidebarCollapsed && collapsedGroups[group.id] && !isGroupActive;

          return (
            <div key={group.id} className="space-y-1">
              {!sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80 hover:text-foreground transition-colors select-none"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform duration-200",
                      isGroupCollapsed && "-rotate-90"
                    )}
                  />
                </button>
              )}

              {!isGroupCollapsed &&
                group.items.map((item) => {
                  const IconComponent = iconMap[item.icon];
                  const isActive = pathname === item.href;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      data-testid={`nav-${item.href === "/" ? "dashboard" : item.href.replace("/", "")}`}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all group relative",
                        isActive
                          ? "bg-primary text-primary-foreground shadow-[0_4px_12px_rgba(255,91,138,0.15)]"
                          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                      )}
                    >
                      {IconComponent && (
                        <IconComponent
                          className={cn(
                            "h-4 w-4 min-w-[16px] transition-transform duration-300 group-hover:scale-110",
                            isActive ? "text-primary-foreground" : "text-muted-foreground"
                          )}
                        />
                      )}
                      {!sidebarCollapsed && (
                        <span className="truncate text-[13px]">{item.label}</span>
                      )}
                      {/* Collapsed Tooltip */}
                      {sidebarCollapsed && (
                        <div className="absolute left-16 scale-0 group-hover:scale-100 rounded-lg bg-popover border border-border px-2.5 py-1.5 text-xs font-semibold text-popover-foreground shadow-md transition-all origin-left z-50 whitespace-nowrap">
                          {item.label}
                        </div>
                      )}
                    </Link>
                  );
                })}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-border space-y-2 shrink-0">
        {!sidebarCollapsed && (
          <div className="px-2 py-1.5 rounded-xl bg-secondary/30 text-[10px] text-muted-foreground flex flex-col gap-1 select-none border border-border/40">
            <div className="flex items-center justify-between">
              <span>Status:</span>
              {isOnline ? (
                <span className="text-emerald-500 font-bold flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Online
                </span>
              ) : (
                <span className="text-amber-500 font-bold flex items-center gap-1 animate-pulse">
                  <AlertTriangle className="h-3 w-3" /> Offline
                </span>
              )}
            </div>
            {pendingSyncCount > 0 && (
              <div className="flex items-center justify-between font-semibold text-foreground">
                <span>Pending Sync:</span>
                <span className="bg-amber-500/10 text-amber-500 rounded px-1.5 py-0.5 font-bold">
                  {pendingSyncCount}
                </span>
              </div>
            )}
            {lastSyncTime && (
              <div className="flex items-center justify-between text-[9px]">
                <span>Last Synced:</span>
                <span className="font-semibold text-foreground">{lastSyncTime}</span>
              </div>
            )}
          </div>
        )}

        <Button
          variant="ghost"
          onClick={handleSignOut}
          data-testid="sidebar-logout"
          className={cn(
            "w-full flex items-center justify-start gap-3 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive px-3 py-2.5",
            sidebarCollapsed && "justify-center px-0"
          )}
        >
          <LogOut className="h-4 w-4 min-w-[16px]" />
          {!sidebarCollapsed && <span>Logout</span>}
        </Button>
      </div>
    </aside>
  );
}
