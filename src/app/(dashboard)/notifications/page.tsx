"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { useNotificationStore } from "@/stores/notification-store";
import {
  deleteDocument,
  getDocuments,
  limit,
  onSnapshotListener,
  orderBy,
  recordNotificationIfNew,
  updateDocument,
  where,
} from "@/lib/firebase/firestore";
import { evaluateSmartSpendingAlerts } from "@/lib/spending-alerts";
import { getISTPreviousMonthBounds } from "@/lib/date-utils";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { formatDate } from "@/lib/utils";
import { AppNotification, Budget, Expense, Income, SavingsGoal } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  TrendingDown,
  ArrowDownRight,
  Info,
  Sparkles,
  Trash2,
  Repeat,
  Receipt,
  Flag,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

export default function NotificationsPage() {
  const router = useRouter();
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const { notifications, unreadCount, setNotifications } = useNotificationStore();
  const [activeTab, setActiveTab] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "notifications",
      (docs) => {
        setNotifications(docs as AppNotification[]);
        setLoading(false);
      },
      [orderBy("createdAt", "desc"), limit(100)]
    );

    return () => unsubscribe();
  }, [user, setNotifications]);

  const handleMarkAsRead = async (id: string) => {
    if (!user) return;
    try {
      await updateDocument(user.uid, "notifications", id, { read: true });
    } catch {
      toast.error("Failed to update notification");
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!user) return;
    try {
      const unreadNotifs = notifications.filter((n) => !n.read);
      if (unreadNotifs.length === 0) return;

      for (const notif of unreadNotifs) {
        await updateDocument(user.uid, "notifications", notif.id, { read: true });
      }
      toast.success("All notifications marked as read");
    } catch {
      toast.error("Failed to mark notifications as read");
    }
  };

  const handleClearRead = async () => {
    if (!user) return;
    const readItems = notifications.filter((n) => n.read);
    if (readItems.length === 0) {
      toast.info("No read notifications to clear.");
      return;
    }
    try {
      for (const item of readItems) {
        await deleteDocument(user.uid, "notifications", item.id);
      }
      toast.success(`Cleared ${readItems.length} read notification(s)`);
    } catch {
      toast.error("Failed to clear notifications");
    }
  };

  const handleScanSmartAlerts = async () => {
    if (!user) return;
    setScanning(true);
    try {
      const prevBounds = getISTPreviousMonthBounds(currentMonth.start);
      const [curExp, prevExp, curInc, budgets, goals] = await Promise.all([
        getDocuments(user.uid, "expenses", [
          where("date", ">=", currentMonth.startTimestamp),
          where("date", "<", currentMonth.endTimestamp),
        ]),
        getDocuments(user.uid, "expenses", [
          where("date", ">=", prevBounds.startTimestamp),
          where("date", "<", prevBounds.endTimestamp),
        ]),
        getDocuments(user.uid, "income", [
          where("date", ">=", currentMonth.startTimestamp),
          where("date", "<", currentMonth.endTimestamp),
        ]),
        getDocuments(user.uid, "budgets", [where("month", "==", currentMonth.monthKey)]),
        getDocuments(user.uid, "savings_goals"),
      ]);

      const candidates = evaluateSmartSpendingAlerts({
        currentMonthKey: currentMonth.monthKey,
        previousMonthKey: prevBounds.monthKey,
        currentMonthExpenses: curExp as Expense[],
        previousMonthExpenses: prevExp as Expense[],
        currentMonthIncomes: curInc as Income[],
        budgets: budgets as Budget[],
        goals: goals as SavingsGoal[],
        monthlySavingsTarget: profile?.preferences?.monthlySavingsTarget,
        prefs: profile?.preferences?.notificationPreferences,
      });

      let created = 0;
      for (const c of candidates) {
        const added = await recordNotificationIfNew(user.uid, c.dedupeKey, {
          type: c.type,
          priority: c.priority,
          title: c.title,
          message: c.message,
          actionUrl: c.actionUrl,
        });
        if (added) created += 1;
      }

      if (created > 0) {
        toast.success(`Generated ${created} new smart alert(s)`);
      } else {
        toast.info("No new unusual spending or threshold alerts right now.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to evaluate smart spending alerts");
    } finally {
      setScanning(false);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "budget_alert":
        return <TrendingDown className="h-4 w-4 text-amber-500" />;
      case "debt_reminder":
        return <ArrowDownRight className="h-4 w-4 text-destructive" />;
      case "subscription_renewal":
        return <Repeat className="h-4 w-4 text-violet-400" />;
      case "bill_reminder":
      case "emi_reminder":
        return <Receipt className="h-4 w-4 text-amber-500" />;
      case "unusual_spending":
        return <AlertTriangle className="h-4 w-4 text-primary" />;
      case "goal_milestone":
        return <Flag className="h-4 w-4 text-emerald-500" />;
      default:
        return <Info className="h-4 w-4 text-primary" />;
    }
  };

  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === "unread" && n.read) return false;
    if (categoryFilter !== "all" && n.type !== categoryFilter) return false;
    return true;
  });

  return (
    <>
      <PageHeader
        title="Notifications & Smart Alerts"
        description="Budget thresholds, unusual spending alerts, bill/EMI reminders, subscription renewals, and goal milestones."
        action={
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              onClick={handleScanSmartAlerts}
              data-testid="notifications-scan-btn"
              disabled={scanning}
              className="rounded-xl text-xs font-semibold"
            >
              {scanning ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
              )}
              Run Smart Alert Check
            </Button>
            {unreadCount > 0 && (
              <Button
                variant="outline"
                onClick={handleMarkAllAsRead}
                data-testid="notifications-mark-all-btn"
                className="rounded-xl text-xs font-semibold"
              >
                <CheckCheck className="mr-1.5 h-3.5 w-3.5" /> Mark all read
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={handleClearRead}
              data-testid="notifications-clear-read-btn"
              className="rounded-xl text-xs text-muted-foreground"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Clear read
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-4 select-none">
          <Tabs defaultValue="all" value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border pb-2">
              <TabsList className="bg-muted/50 p-1 rounded-xl">
                <TabsTrigger value="all" data-testid="notifications-tab-all" className="rounded-lg text-xs font-semibold">
                  All ({notifications.length})
                </TabsTrigger>
                <TabsTrigger value="unread" data-testid="notifications-tab-unread" className="rounded-lg text-xs font-semibold">
                  Unread
                  {unreadCount > 0 && (
                    <Badge className="ml-1.5 h-4 w-4 rounded-full p-0 flex items-center justify-center text-[9px] bg-primary text-white border-none">
                      {unreadCount}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All Types" },
                  { id: "budget_alert", label: "Budgets" },
                  { id: "unusual_spending", label: "Spending" },
                  { id: "bill_reminder", label: "Bills" },
                  { id: "subscription_renewal", label: "Subscriptions" },
                  { id: "goal_milestone", label: "Goals" },
                ].map((cat) => (
                  <Button
                    key={cat.id}
                    size="xs"
                    data-testid={`notifications-filter-${cat.id}`}
                    variant={categoryFilter === cat.id ? "default" : "outline"}
                    onClick={() => setCategoryFilter(cat.id)}
                    className="rounded-xl text-[11px] h-7 px-2.5"
                  >
                    {cat.label}
                  </Button>
                ))}
              </div>
            </div>

            <TabsContent value={activeTab} className="mt-4">
              {filteredNotifications.length === 0 ? (
                <EmptyState
                  icon={<Bell className="h-6 w-6" />}
                  title={notifications.length === 0 ? "All caught up!" : "No matching notifications"}
                  description="Smart alerts, bill due dates, subscription renewals, and budget warnings will appear here."
                />
              ) : (
                <Card className="glass-card border-border">
                  <CardContent className="p-0">
                    <div className="divide-y divide-border/60">
                      <AnimatePresence initial={false}>
                        {filteredNotifications.map((notif) => (
                          <motion.div
                            key={notif.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className={`flex items-center justify-between p-4 hover:bg-accent/30 transition-colors ${
                              !notif.read ? "bg-primary/5 hover:bg-primary/10" : ""
                            }`}
                          >
                            <div
                              className="flex items-start gap-3.5 min-w-0 flex-1 cursor-pointer"
                              onClick={() => notif.actionUrl && router.push(notif.actionUrl)}
                            >
                              <div className="h-9 w-9 rounded-2xl bg-background border border-border flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                                {getNotificationIcon(notif.type)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4
                                    className={`text-sm font-semibold truncate ${
                                      !notif.read ? "text-foreground font-bold" : "text-muted-foreground"
                                    }`}
                                  >
                                    {notif.title}
                                  </h4>
                                  {notif.priority && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[9px] capitalize ${
                                        notif.priority === "high"
                                          ? "border-red-500/40 text-red-400"
                                          : notif.priority === "medium"
                                          ? "border-amber-500/40 text-amber-400"
                                          : "border-border text-muted-foreground"
                                      }`}
                                    >
                                      {notif.priority}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                                  {notif.message}
                                </p>
                                <span className="text-[10px] text-muted-foreground mt-1.5 flex items-center gap-1">
                                  <Clock className="h-3 w-3 shrink-0" />
                                  {formatDate(notif.createdAt)}
                                </span>
                              </div>
                            </div>

                            {!notif.read && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleMarkAsRead(notif.id)}
                                className="h-8 w-8 rounded-lg shrink-0 hover:bg-emerald-500/10 hover:text-emerald-500"
                                title="Mark read"
                              >
                                <Check className="h-4 w-4" />
                              </Button>
                            )}
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>
      )}
    </>
  );
}
