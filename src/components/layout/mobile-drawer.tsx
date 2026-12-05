"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUIStore } from "@/stores/ui-store";
import { signOut } from "@/lib/firebase/auth";
import { NAV_GROUPS, APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
} from "lucide-react";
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

export function MobileDrawer() {
  const pathname = usePathname();
  const { sidebarOpen, setSidebarOpen } = useUIStore();

  const handleSignOut = async () => {
    try {
      await signOut();
      setSidebarOpen(false);
      toast.success("Signed out successfully");
    } catch {
      toast.error("Failed to sign out");
    }
  };

  return (
    <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <SheetContent side="left" className="w-[280px] p-0 flex flex-col h-full bg-card border-r border-border">
        <SheetHeader className="h-16 px-6 flex items-center justify-between border-b border-border flex-row">
          <SheetTitle className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white font-bold select-none shadow-sm">
              B
            </div>
            <span className="font-bold text-lg tracking-tight select-none">
              {APP_NAME}
            </span>
          </SheetTitle>
        </SheetHeader>

        <nav className="flex-1 space-y-4 p-4 overflow-y-auto no-scrollbar">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                {group.label}
              </p>
              {group.items.map((item) => {
                const IconComponent = iconMap[item.icon];
                const isActive = pathname === item.href;

                const slug = item.href === "/" ? "dashboard" : item.href.replace(/^\//, "");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-testid={`mobile-nav-${slug}`}
                    onClick={() => setSidebarOpen(false)}
                    className={cn(
                      "flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all group",
                      isActive
                        ? "bg-primary text-primary-foreground shadow-[0_4px_12px_rgba(255,91,138,0.15)]"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    )}
                  >
                    {IconComponent && (
                      <IconComponent
                        className={cn(
                          "h-[18px] w-[18px] transition-transform duration-300 group-hover:scale-110",
                          isActive ? "text-primary-foreground" : "text-muted-foreground"
                        )}
                      />
                    )}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-border">
          <Button
            variant="ghost"
            data-testid="mobile-logout"
            onClick={handleSignOut}
            className="w-full flex items-center justify-start gap-3 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive px-4 py-3"
          >
            <LogOut className="h-[18px] w-[18px]" />
            <span>Logout</span>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
