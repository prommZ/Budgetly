"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  adjustWalletBalance,
  deleteDocument,
  getDocuments,
  onSnapshotListener,
  orderBy,
  recordNotificationIfNew,
  setDocument,
  Timestamp,
  updateDocument,
  where,
} from "@/lib/firebase/firestore";
import { BILLING_CYCLES, EXPENSE_CATEGORIES } from "@/lib/constants";
import { normalizeMonthlySubscriptionCost } from "@/lib/health-score";
import {
  formatSafeDate,
  getISTMonthBoundsFromKey,
  getISTMonthKeyFromDate,
  getISTYearMonth,
  isWithinISTBounds,
  toISTCalendarDate,
  toSafeDate,
} from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import {
  BillingCycle,
  Budget,
  ExpenseCategory,
  Subscription,
  SubscriptionStatus,
  Wallet,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Repeat,
  CheckCircle2,
  Edit2,
  Trash2,
  Archive,
  Bell,
  BellOff,
  CalendarClock,
  Loader2,
} from "lucide-react";
import { addMonths, differenceInDays } from "date-fns";
import { toast } from "sonner";

function advanceRenewalDate(current: Date, cycle: BillingCycle): Date {
  const months = BILLING_CYCLES.find((c) => c.value === cycle)?.months || 1;
  return addMonths(current, months);
}

export default function SubscriptionsPage() {
  const { user, profile } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | SubscriptionStatus>("all");

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [category, setCategory] = useState<ExpenseCategory>("entertainment");
  const [startDateStr, setStartDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [nextRenewalStr, setNextRenewalStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [walletId, setWalletId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderDaysInput, setReminderDaysInput] = useState("7,3,0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubSubs = onSnapshotListener(
      user.uid,
      "subscriptions",
      (docs) => {
        setSubscriptions(docs as Subscription[]);
        setLoading(false);
      },
      [orderBy("nextRenewalDate", "asc")]
    );
    const unsubWallets = onSnapshotListener(user.uid, "wallets", (docs) => {
      setWallets((docs as Wallet[]).filter((w) => !w.isArchived));
    });
    return () => {
      unsubSubs();
      unsubWallets();
    };
  }, [user]);

  // Trigger deduplicated subscription renewal reminders
  useEffect(() => {
    if (!user || subscriptions.length === 0) return;
    const now = new Date();
    subscriptions.forEach((sub) => {
      if (sub.status !== "active" || !sub.reminderEnabled) return;
      const renewal = toSafeDate(sub.nextRenewalDate);
      if (!renewal) return;
      const daysLeft = differenceInDays(renewal, now);
      const reminderDays = sub.reminderDays && sub.reminderDays.length > 0 ? sub.reminderDays : [7, 3, 0];
      if (reminderDays.includes(daysLeft) || (daysLeft <= 0 && daysLeft >= -1)) {
        const key = `sub_${sub.id}_${formatSafeDate(renewal, "yyyy-MM-dd")}_d${daysLeft}`;
        recordNotificationIfNew(user.uid, key, {
          type: "subscription_renewal",
          priority: daysLeft <= 1 ? "high" : "medium",
          title:
            daysLeft <= 0
              ? `Subscription Renewal Due Today: ${sub.name}`
              : `Subscription Renewing in ${daysLeft} Days: ${sub.name}`,
          message: `${sub.name} (${formatCurrency(sub.amount)}) is scheduled for renewal on ${formatSafeDate(
            renewal,
            "MMM dd, yyyy"
          )}.`,
          actionUrl: "/subscriptions",
        }).catch(() => {});
      }
    });
  }, [user, subscriptions]);

  const activeSubs = useMemo(
    () => subscriptions.filter((s) => s.status === "active"),
    [subscriptions]
  );
  const inactiveSubs = useMemo(
    () => subscriptions.filter((s) => s.status !== "active"),
    [subscriptions]
  );

  const monthlyCost = useMemo(
    () => normalizeMonthlySubscriptionCost(subscriptions),
    [subscriptions]
  );
  const annualCost = Math.round(monthlyCost * 12 * 100) / 100;

  const upcomingRenewals = useMemo(() => {
    const now = new Date();
    return activeSubs.filter((s) => {
      const d = toSafeDate(s.nextRenewalDate);
      if (!d) return false;
      const diff = differenceInDays(d, now);
      return diff >= -3 && diff <= 14;
    });
  }, [activeSubs]);

  const recentlyRenewed = useMemo(() => {
    const now = new Date();
    return subscriptions.filter((s) => {
      const d = toSafeDate(s.lastPaidDate);
      if (!d) return false;
      return differenceInDays(now, d) <= 30;
    });
  }, [subscriptions]);

  const filteredSubs = useMemo(() => {
    if (statusFilter === "all") return subscriptions;
    return subscriptions.filter((s) => s.status === statusFilter);
  }, [subscriptions, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setAmount("");
    setCycle("monthly");
    setCategory("entertainment");
    const today = new Date().toISOString().slice(0, 10);
    setStartDateStr(today);
    setNextRenewalStr(today);
    setWalletId("");
    setPaymentMethod("UPI");
    setReminderEnabled(true);
    setReminderDaysInput("7,3,0");
    setNotes("");
    setModalOpen(true);
  };

  const openEdit = (sub: Subscription) => {
    setEditing(sub);
    setName(sub.name);
    setAmount(String(sub.amount));
    setCycle(sub.billingCycle);
    setCategory(sub.category || "entertainment");
    setStartDateStr(formatSafeDate(sub.startDate, "yyyy-MM-dd", new Date().toISOString().slice(0, 10)));
    setNextRenewalStr(
      formatSafeDate(sub.nextRenewalDate, "yyyy-MM-dd", new Date().toISOString().slice(0, 10))
    );
    setWalletId(sub.walletId || "");
    setPaymentMethod(sub.paymentMethod || "UPI");
    setReminderEnabled(sub.reminderEnabled !== false);
    setReminderDaysInput((sub.reminderDays || [7, 3, 0]).join(","));
    setNotes(sub.notes || "");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Number(amount);
    if (!name.trim() || !Number.isFinite(amt) || amt <= 0) {
      toast.error("Please enter a valid subscription name and positive amount");
      return;
    }

    const reminderDays = reminderDaysInput
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 60);

    const selectedWallet = wallets.find((w) => w.id === walletId);
    const startDt = toISTCalendarDate(new Date(`${startDateStr}T12:00:00+05:30`));
    const renewalDt = toISTCalendarDate(new Date(`${nextRenewalStr}T12:00:00+05:30`));

    setSaving(true);
    try {
      const payload = {
        userId: user.uid,
        name: name.trim(),
        amount: amt,
        billingCycle: cycle,
        category,
        startDate: Timestamp.fromDate(startDt),
        nextRenewalDate: Timestamp.fromDate(renewalDt),
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        paymentMethod: paymentMethod.trim() || "UPI",
        reminderEnabled,
        reminderDays: reminderDays.length > 0 ? reminderDays : [7, 3, 0],
        notes: notes.trim(),
        status: editing?.status || ("active" as SubscriptionStatus),
      };

      if (editing) {
        await updateDocument(user.uid, "subscriptions", editing.id, payload);
        toast.success("Subscription updated");
      } else {
        await addDocument(user.uid, "subscriptions", payload);
        toast.success("Subscription added");
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save subscription");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPayment = async (sub: Subscription) => {
    if (!user) return;
    const renewalDate = toSafeDate(sub.nextRenewalDate) || new Date();
    const periodKey = formatSafeDate(renewalDate, "yyyy-MM-dd");
    const deterministicExpenseId = `sub_${sub.id}_${periodKey}`;

    if (sub.lastPaidPeriodKey === periodKey) {
      toast.info(`Payment for ${periodKey} is already recorded.`);
      return;
    }

    setConfirmingId(sub.id);
    try {
      const paymentDate = new Date();
      // Deterministic ID prevents duplicate expense creation
      await setDocument(
        user.uid,
        "expenses",
        deterministicExpenseId,
        {
          amount: Number(sub.amount),
          category: sub.category || "entertainment",
          date: Timestamp.fromDate(paymentDate),
          notes: `Subscription renewal: ${sub.name} (${sub.billingCycle})`,
          walletId: sub.walletId || null,
          walletName: sub.walletName || null,
          paymentMethod: sub.paymentMethod || null,
          subscriptionId: sub.id,
          periodKey,
          isRecurring: true,
          recurrenceFrequency: sub.billingCycle === "half_yearly" ? "quarterly" : sub.billingCycle,
          createdAt: Timestamp.now(),
        },
        false
      );

      if (sub.walletId) {
        await adjustWalletBalance(user.uid, sub.walletId, -Number(sub.amount));
      }

      // Sync monthly budget spent if a budget exists for this month & category
      const monthKey = getISTMonthKeyFromDate(paymentDate) || getISTYearMonth().monthKey;
      const budgets = (await getDocuments(user.uid, "budgets", [
        where("month", "==", monthKey),
      ])) as Budget[];
      const targetBudget = budgets.find((b) => b.category === (sub.category || "entertainment"));
      if (targetBudget) {
        const bounds = getISTMonthBoundsFromKey(monthKey);
        const monthExpenses = await getDocuments(user.uid, "expenses", [
          where("date", ">=", bounds.startTimestamp),
          where("date", "<", bounds.endTimestamp),
        ]);
        const newSpent = monthExpenses
          .filter(
            (e: any) =>
              e.category === targetBudget.category &&
              isWithinISTBounds(e.date, bounds.start, bounds.endExclusive)
          )
          .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
        await updateDocument(user.uid, "budgets", targetBudget.id, { spent: newSpent });
      }

      const nextDate = advanceRenewalDate(renewalDate, sub.billingCycle);
      await updateDocument(user.uid, "subscriptions", sub.id, {
        lastPaidDate: Timestamp.fromDate(paymentDate),
        lastPaidPeriodKey: periodKey,
        nextRenewalDate: Timestamp.fromDate(nextDate),
      });

      toast.success(
        `Confirmed payment for ${sub.name}. Next renewal: ${formatSafeDate(nextDate, "MMM dd, yyyy")}`
      );
    } catch (err) {
      console.error(err);
      toast.error("Failed to record subscription payment");
    } finally {
      setConfirmingId(null);
    }
  };

  const handleStatusChange = async (sub: Subscription, status: SubscriptionStatus) => {
    if (!user) return;
    try {
      await updateDocument(user.uid, "subscriptions", sub.id, { status });
      toast.success(`Subscription marked as ${status}`);
    } catch {
      toast.error("Failed to update status");
    }
  };

  const handleDelete = async (sub: Subscription) => {
    if (!user) return;
    if (confirm(`Delete subscription "${sub.name}"?`)) {
      try {
        await deleteDocument(user.uid, "subscriptions", sub.id);
        toast.success("Subscription deleted");
      } catch {
        toast.error("Failed to delete subscription");
      }
    }
  };

  return (
    <>
      <PageHeader
        title="Subscription Manager"
        description="Track recurring memberships, renewal dates, reminders, and confirm payments without duplicate charges."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ModuleExportButtons
              testIdPrefix="subscriptions"
              buildTable={() => ({
                title: "Subscriptions Report",
                subtitle: "Recurring memberships and annualized costs",
                userName: profile?.fullName || user?.email || "Budgetly User",
                summaryMetrics: [
                  { label: "Active Subscriptions", value: `${activeSubs.length}` },
                  { label: "Monthly Cost", value: `${monthlyCost}`, numericAmount: monthlyCost },
                  { label: "Annualized Cost", value: `${annualCost}`, numericAmount: annualCost },
                ],
                headers: ["Service", "Cycle", "Amount (INR)", "Method", "Next Renewal", "Status"],
                rows: subscriptions.map((s) => [
                  s.name,
                  s.billingCycle,
                  s.amount,
                  s.paymentMethod,
                  formatSafeDate(s.nextRenewalDate, "yyyy-MM-dd"),
                  s.status,
                ]),
                filenamePrefix: "budgetly_subscriptions",
              })}
            />
            <Button onClick={openCreate} data-testid="subscriptions-add-btn" className="rounded-xl bg-primary hover:bg-primary/95">
              <Plus className="mr-2 h-4 w-4" /> Add Subscription
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Summary Dashboard Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 select-none">
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Active Subscriptions
              </span>
              <p className="text-xl font-black text-foreground mt-1">{activeSubs.length}</p>
            </Card>
            <Card className="glass-card border-primary/25 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Monthly Cost
              </span>
              <p className="text-xl font-black text-primary mt-1">{formatCurrency(monthlyCost)}</p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Annualized Cost
              </span>
              <p className="text-xl font-black text-foreground mt-1">{formatCurrency(annualCost)}</p>
            </Card>
            <Card className="glass-card border-amber-500/20 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Upcoming (14d)
              </span>
              <p className="text-xl font-black text-amber-500 mt-1">{upcomingRenewals.length}</p>
            </Card>
            <Card className="glass-card border-emerald-500/20 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Recently Renewed
              </span>
              <p className="text-xl font-black text-emerald-500 mt-1">{recentlyRenewed.length}</p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Inactive / Archived
              </span>
              <p className="text-xl font-black text-muted-foreground mt-1">{inactiveSubs.length}</p>
            </Card>
          </div>

          {/* Filter pills */}
          <div className="flex flex-wrap gap-2">
            {(["all", "active", "paused", "archived"] as const).map((st) => (
              <Button
                key={st}
                size="xs"
                variant={statusFilter === st ? "default" : "outline"}
                onClick={() => setStatusFilter(st)}
                className="rounded-xl capitalize text-xs h-8 px-3"
              >
                {st}
              </Button>
            ))}
          </div>

          {filteredSubs.length === 0 ? (
            <EmptyState
              icon={<Repeat className="h-6 w-6" />}
              title="No subscriptions found"
              description="Add Netflix, Spotify, gym memberships, cloud storage, or SaaS plans to stay ahead of renewals."
              actionLabel="Add Subscription"
              onAction={openCreate}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSubs.map((sub) => {
                const renewalDate = toSafeDate(sub.nextRenewalDate);
                const daysUntil = renewalDate ? differenceInDays(renewalDate, new Date()) : null;
                return (
                  <Card
                    key={sub.id}
                    className={`glass-card border-border ${
                      sub.status !== "active" ? "opacity-65" : "hover:border-primary/30"
                    }`}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <CardTitle className="text-base truncate">{sub.name}</CardTitle>
                          <CardDescription className="text-xs capitalize">
                            {sub.billingCycle.replace("_", "-")} • {sub.paymentMethod}
                            {sub.walletName ? ` • ${sub.walletName}` : ""}
                          </CardDescription>
                        </div>
                        <Badge
                          variant={sub.status === "active" ? "default" : "outline"}
                          className="text-[10px] capitalize shrink-0"
                        >
                          {sub.status}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex items-baseline justify-between">
                        <span className="text-2xl font-black text-primary">
                          {formatCurrency(sub.amount)}
                        </span>
                        <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {renewalDate ? formatSafeDate(renewalDate, "MMM dd, yyyy") : "—"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={
                            daysUntil !== null && daysUntil <= 3
                              ? "text-amber-500 font-semibold"
                              : "text-muted-foreground"
                          }
                        >
                          {daysUntil === null
                            ? ""
                            : daysUntil < 0
                            ? `${Math.abs(daysUntil)} day(s) overdue`
                            : daysUntil === 0
                            ? "Renews today"
                            : `Renews in ${daysUntil} day(s)`}
                        </span>
                        <span className="flex items-center gap-1 text-muted-foreground">
                          {sub.reminderEnabled ? (
                            <Bell className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <BellOff className="h-3 w-3" />
                          )}
                          {sub.reminderEnabled ? "Reminders on" : "Muted"}
                        </span>
                      </div>

                      {sub.notes && (
                        <p className="text-[11px] text-muted-foreground truncate">{sub.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
                        {sub.status === "active" && (
                          <Button
                            size="sm"
                            onClick={() => handleConfirmPayment(sub)}
                            disabled={confirmingId === sub.id}
                            className="h-8 text-xs flex-1 rounded-xl"
                          >
                            {confirmingId === sub.id ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            Confirm Paid
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(sub)}
                          title="Edit"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() =>
                            handleStatusChange(
                              sub,
                              sub.status === "archived" ? "active" : "archived"
                            )
                          }
                          title={sub.status === "archived" ? "Restore" : "Archive"}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDelete(sub)}
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Subscription" : "Add Subscription"}</DialogTitle>
            <DialogDescription>
              Track recurring memberships and receive advance renewal reminders.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Service Name *</Label>
                <Input
                  placeholder="Netflix, Spotify, Gym"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (INR) *</Label>
                <Input
                  type="number"
                  step="any"
                  placeholder="499"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Billing Cycle</Label>
                <Select value={cycle} onValueChange={(v) => setCycle(v as BillingCycle)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BILLING_CYCLES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Expense Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.icon} {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={startDateStr}
                  onChange={(e) => setStartDateStr(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Next Renewal Date</Label>
                <Input
                  type="date"
                  value={nextRenewalStr}
                  onChange={(e) => setNextRenewalStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Payment Wallet</Label>
                <Select value={walletId} onValueChange={(v) => setWalletId(v || "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {wallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Input
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  placeholder="UPI / Credit Card / Auto-Debit"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={reminderEnabled}
                  onChange={(e) => setReminderEnabled(e.target.checked)}
                />
                Enable Renewal Reminders
              </label>
              {reminderEnabled && (
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">
                    Notify days before renewal (comma-separated, e.g. 7,3,0)
                  </Label>
                  <Input
                    value={reminderDaysInput}
                    onChange={(e) => setReminderDaysInput(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Plan details, login email, cancellation policy..."
                className="h-16 resize-none"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Subscription
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
