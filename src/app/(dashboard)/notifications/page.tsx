"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { useNotificationStore } from "@/stores/notification-store";
import { onSnapshotListener, updateDocument } from "@/lib/firebase/firestore";
import { formatDate } from "@/lib/utils";
import { AppNotification } from "@/types";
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
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

export default function NotificationsPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const { notifications, unreadCount, setNotifications } = useNotificationStore();
  const [activeTab, setActiveTab] = useState<string>("all");

  // Load Real-time Notifications
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "notifications",
      (docs) => {
        setNotifications(docs as AppNotification[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, setNotifications]);

  const handleMarkAsRead = async (id: string) => {
    if (!user) return;
    try {
      await updateDocument(user.uid, "notifications", id, { read: true });
    } catch (err) {
      console.error(err);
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
    } catch (err) {
      console.error(err);
      toast.error("Failed to mark notifications as read");
    }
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

  // Filter list by tab select
  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === "unread") return !n.read;
    return true;
  });

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Notifications"
        description="Stay updated with your budgets, payment schedules, and system alerts."
        action={
          unreadCount > 0 && (
            <Button
              variant="outline"
              onClick={handleMarkAllAsRead}
              className="rounded-xl border-input bg-card hover:bg-accent text-xs font-semibold w-full sm:w-auto"
            >
              <CheckCheck className="mr-2 h-4 w-4" /> Mark all read
            </Button>
          )
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6 select-none">
          {/* Filters tabs */}
          <Tabs defaultValue="all" value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="flex justify-between items-center border-b border-border pb-1">
              <TabsList className="bg-muted/50 p-1 rounded-xl">
                <TabsTrigger value="all" className="rounded-lg text-xs font-semibold">
                  All
                </TabsTrigger>
                <TabsTrigger value="unread" className="rounded-lg text-xs font-semibold relative">
                  Unread
                  {unreadCount > 0 && (
                    <Badge className="ml-1.5 h-4 w-4 rounded-full p-0 flex items-center justify-center text-[9px] bg-primary text-white border-none">
                      {unreadCount}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value={activeTab} className="mt-4">
              {filteredNotifications.length === 0 ? (
                <EmptyState
                  icon={<Bell className="h-6 w-6" />}
                  title={notifications.length === 0 ? "All caught up!" : "No unread notifications"}
                  description={
                    notifications.length === 0
                      ? "You don't have any alerts yet. Budgets and schedule reminders will trigger alerts here."
                      : "You have read all your alerts. Check the 'All' tab for previous notifications."
                  }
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
                            <div className="flex items-start gap-3.5 min-w-0">
                              <div className="h-9 w-9 rounded-2xl bg-background border border-border flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                                {getNotificationIcon(notif.type)}
                              </div>
                              <div className="min-w-0">
                                <h4 className={`text-sm font-semibold truncate ${!notif.read ? "text-foreground font-bold" : "text-muted-foreground"}`}>
                                  {notif.title}
                                </h4>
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
