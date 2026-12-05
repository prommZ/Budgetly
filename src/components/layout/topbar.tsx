"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/stores/auth-store";
import { useUIStore } from "@/stores/ui-store";
import { useNotificationStore } from "@/stores/notification-store";
import { useNetworkStore } from "@/stores/network-store";
import { onSnapshotListener, orderBy, limit } from "@/lib/firebase/firestore";
import { signOut } from "@/lib/firebase/auth";
import { getGreeting } from "@/lib/utils";
import { AppNotification } from "@/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Bell,
  Sun,
  Moon,
  Menu,
  User,
  Settings,
  LogOut,
  ArrowDownRight,
  TrendingDown,
  Info,
  Sparkles,
  ArrowRightLeft,
  Coins,
  CreditCard,
  ChevronDown,
  TrendingUp,
  Briefcase,
  Plus,
  Handshake,
  Wifi,
  WifiOff,
  RefreshCw,
  Clock,
  Database,
} from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence } from "framer-motion";

export function TopBar() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { user, profile } = useAuthStore();
  const { toggleSidebar } = useUIStore();
  const { notifications, unreadCount, setNotifications } = useNotificationStore();
  const { isOnline, pendingSyncCount, lastSyncTime } = useNetworkStore();
  const [greeting, setGreeting] = useState("Hello");

  // Sync greeting once client side
  useEffect(() => {
    const timer = setTimeout(() => {
      setGreeting(getGreeting());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Listen to user notifications
  useEffect(() => {
    if (!user) return;
    const unsubscribe = onSnapshotListener(
      user.uid,
      "notifications",
      (docs) => {
        setNotifications(docs as AppNotification[]);
      },
      [orderBy("createdAt", "desc"), limit(20)]
    );
    return () => unsubscribe();
  }, [user, setNotifications]);

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out successfully");
    } catch {
      toast.error("Failed to sign out");
    }
  };

  const getInitials = () => {
    if (profile) {
      if (profile.firstName && profile.lastName) {
        return (profile.firstName[0] + profile.lastName[0]).toUpperCase();
      }
      if (profile.fullName) {
        const parts = profile.fullName.split(" ");
        if (parts.length >= 2) {
          return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return profile.fullName.substring(0, 2).toUpperCase();
      }
      if (profile.username) {
        return profile.username.substring(0, 2).toUpperCase();
      }
    }
    if (user?.displayName) {
      return user.displayName.substring(0, 2).toUpperCase();
    }
    if (user?.email) {
      return user.email.substring(0, 2).toUpperCase();
    }
    return "US";
  };

  const getGreetingName = () => {
    if (profile) {
      if (profile.fullName && profile.fullName.trim() !== "") {
        return profile.fullName;
      }
      if (profile.username && profile.username.trim() !== "") {
        return profile.username;
      }
    }
    return user?.email || "User";
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "budget_alert":
        return <TrendingDown className="h-4 w-4 text-warning" />;
      case "debt_reminder":
        return <ArrowDownRight className="h-4 w-4 text-destructive" />;
      default:
        return <Info className="h-4 w-4 text-primary" />;
    }
  };

  return (
    <header className="flex h-16 items-center justify-between px-4 border-b border-border bg-card/50 backdrop-blur-md sticky top-0 z-10 w-full">
      {/* Mobile Drawer Trigger & Greeting */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          data-testid="mobile-menu-trigger"
          className="md:hidden"
          onClick={toggleSidebar}
        >
          <Menu className="h-5 w-5" />
        </Button>
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground font-medium hidden sm:inline-block">
            {greeting},
          </span>
          <span className="text-sm font-semibold tracking-tight">
            {getGreetingName()}
          </span>
        </div>
      </div>

      {/* Action Icons */}
      <div className="flex items-center gap-2">
        {/* Clickable Network Status Panel Popover */}
        <Popover>
          <PopoverTrigger render={
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-2.5 rounded-xl flex items-center gap-1.5 border-border bg-card/40 hover:bg-accent text-xs font-semibold select-none shadow-sm"
              title={isOnline ? (pendingSyncCount > 0 ? "Status: Syncing..." : `Status: Online\nLast Synced: ${lastSyncTime || "N/A"}`) : `Status: Offline\nPending Changes: ${pendingSyncCount}`}
            >
              <span className={`h-2 w-2 rounded-full ${!isOnline ? "bg-red-500 animate-pulse" : pendingSyncCount > 0 ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} />
              <span className="hidden sm:inline">
                {!isOnline ? "Offline" : pendingSyncCount > 0 ? "Syncing..." : "Online"}
              </span>
            </Button>
          } />
          <PopoverContent className="w-64 p-4 premium-dropdown border-border select-none" align="end">
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="font-bold text-sm text-foreground font-sans">Sync Center</span>
                <span className={`flex items-center gap-1.5 font-bold text-[10px] uppercase font-sans ${!isOnline ? "text-red-500" : pendingSyncCount > 0 ? "text-amber-500" : "text-emerald-500"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${!isOnline ? "bg-red-500 animate-pulse" : pendingSyncCount > 0 ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} />
                  {!isOnline ? "Offline" : pendingSyncCount > 0 ? "Syncing..." : "Online"}
                </span>
              </div>

              <div className="space-y-3">
                {/* Connection Health */}
                <div className="flex items-start gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-background flex items-center justify-center border border-border shrink-0 mt-0.5">
                    {!isOnline ? (
                      <WifiOff className="h-4 w-4 text-red-500" />
                    ) : pendingSyncCount > 0 ? (
                      <RefreshCw className="h-4 w-4 text-amber-500 animate-spin" />
                    ) : (
                      <Wifi className="h-4 w-4 text-emerald-500" />
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-muted-foreground block leading-none font-sans">Connection Health</span>
                    <span className="font-bold text-foreground mt-1.5 block font-sans">
                      {isOnline ? "Excellent (Online)" : "No Internet (Offline)"}
                    </span>
                  </div>
                </div>

                {/* Last Sync */}
                <div className="flex items-start gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-background flex items-center justify-center border border-border shrink-0 mt-0.5">
                    <Clock className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-muted-foreground block leading-none font-sans">Last Synced</span>
                    <span className="font-bold text-foreground mt-1.5 block font-sans">
                      {lastSyncTime || "Not yet synced"}
                    </span>
                  </div>
                </div>

                {/* Pending changes */}
                <div className="flex items-start gap-2.5">
                  <div className="h-7 w-7 rounded-lg bg-background flex items-center justify-center border border-border shrink-0 mt-0.5">
                    <Database className="h-4 w-4 text-indigo-500" />
                  </div>
                  <div>
                    <span className="text-[10px] font-medium text-muted-foreground block leading-none font-sans">Pending Sync Changes</span>
                    <span className="font-bold text-foreground mt-1.5 block font-sans">
                      {pendingSyncCount} operations
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-t border-border/50 pt-2 text-[10px] text-muted-foreground leading-relaxed font-sans">
                {isOnline
                  ? pendingSyncCount > 0
                    ? "Processing queued offline operations sequentially..."
                    : "All changes are successfully synchronized with Cloud Firestore."
                  : `You are currently offline. ${pendingSyncCount > 0 ? `${pendingSyncCount} operations are queued locally` : "Changes are saved locally"} and will sync automatically when connection returns.`}
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* Quick Actions Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger render={
            <Button size="sm" className="rounded-xl bg-primary text-white hover:bg-primary/95 text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 shadow-sm h-9">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick Actions</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
          }>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[240px] p-1.5 premium-dropdown">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Cash Movements</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => router.push("/income?action=add")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> Add Income
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/expenses?action=add")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <TrendingDown className="h-3.5 w-3.5 text-primary" /> Add Expense
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/expenses?action=scan")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-pink-500" /> Scan Receipt (OCR)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/wallets")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <ArrowRightLeft className="h-3.5 w-3.5 text-sky-500" /> Wallet Transfer
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/ai-assistant")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-violet-500" /> Ask Budgetly AI
              </DropdownMenuItem>
            </DropdownMenuGroup>
            
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Lending & Debts</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => router.push("/debts?action=add")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Plus className="h-3.5 w-3.5 text-amber-500" /> Receive Debt Payment
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/debts?action=repay")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <CreditCard className="h-3.5 w-3.5 text-red-500" /> Pay Debt
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/lending?action=add")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Handshake className="h-3.5 w-3.5 text-indigo-500" /> Add Lending
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/lending?action=receive")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <User className="h-3.5 w-3.5 text-teal-500" /> Receive Lending Payment
              </DropdownMenuItem>
            </DropdownMenuGroup>

            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Assets & Savings</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => router.push("/portfolio?action=add")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Briefcase className="h-3.5 w-3.5 text-cyan-500" /> Add Investment
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/gullak?action=deposit")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <Coins className="h-3.5 w-3.5 text-yellow-500" /> Gullak Deposit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/gullak?action=withdraw")} className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                <ArrowRightLeft className="h-3.5 w-3.5 text-orange-500" /> Gullak Withdrawal
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Dark Mode Toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="rounded-xl h-9 w-9"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          <Sun className="h-[18px] w-[18px] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-[18px] w-[18px] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </Button>

        {/* Notifications Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger render={
            <Button variant="ghost" size="icon" className="rounded-xl h-9 w-9 relative" />
          }>
            <Bell className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <Badge className="absolute -top-1 -right-1 h-5 w-5 rounded-full flex items-center justify-center p-0 text-[10px] bg-primary border-2 border-card text-white">
                {unreadCount}
              </Badge>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[320px] p-2 premium-dropdown">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center justify-between px-2 py-1.5">
                <span className="font-semibold text-sm">Notifications</span>
                {unreadCount > 0 && (
                  <Badge variant="outline" className="text-[10px]">
                    {unreadCount} New
                  </Badge>
                )}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <div className="max-h-[280px] overflow-y-auto no-scrollbar py-1">
              <AnimatePresence>
                {notifications.length === 0 ? (
                  <div className="text-center py-6 text-xs text-muted-foreground">
                    No notifications yet
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <DropdownMenuItem
                      key={notif.id}
                      onClick={() => router.push("/notifications")}
                      className={`flex gap-3 items-start p-2.5 rounded-lg cursor-pointer transition-colors ${
                        !notif.read ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-accent"
                      }`}
                    >
                      <div className="h-7 w-7 rounded-full bg-background flex items-center justify-center border border-border shrink-0 mt-0.5">
                        {getNotificationIcon(notif.type)}
                      </div>
                      <div className="flex flex-col gap-0.5 overflow-hidden">
                        <span className={`text-xs font-semibold ${!notif.read ? "text-foreground" : "text-muted-foreground"}`}>
                          {notif.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                          {notif.message}
                        </span>
                      </div>
                    </DropdownMenuItem>
                  ))
                )}
              </AnimatePresence>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={<Link href="/notifications">View all notifications</Link>}
              className="text-center justify-center text-xs text-primary font-semibold cursor-pointer p-2 hover:bg-accent"
            />
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger render={
            <Button variant="ghost" className="h-9 w-9 rounded-full p-0 select-none" />
          }>
            <Avatar className="h-9 w-9 border border-border">
              <AvatarImage src={profile?.avatar || profile?.photoURL || user?.photoURL || ""} />
              <AvatarFallback className="bg-primary/10 text-primary font-semibold text-xs">
                {getInitials()}
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[200px] p-1.5 premium-dropdown">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="font-normal px-2 py-1.5">
                <div className="flex flex-col space-y-1">
                  <p className="text-xs font-medium text-muted-foreground leading-none">
                    Signed in as
                  </p>
                  <p className="text-sm font-semibold truncate leading-none pt-1">
                    {user?.email}
                  </p>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => router.push("/profile-setup")}
              className="flex items-center gap-2.5 p-2 rounded-lg cursor-pointer hover:bg-accent text-sm"
            >
              <User className="h-4 w-4" /> Profile Setup
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => router.push("/settings")}
              className="flex items-center gap-2.5 p-2 rounded-lg cursor-pointer hover:bg-accent text-sm"
            >
              <Settings className="h-4 w-4" /> Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleSignOut}
              className="flex items-center gap-2.5 p-2 rounded-lg cursor-pointer hover:bg-destructive/10 text-destructive text-sm"
            >
              <LogOut className="h-4 w-4" /> Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
