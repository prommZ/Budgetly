"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  adjustWalletBalance,
  deleteDocument,
  onSnapshotListener,
  orderBy,
  recordNotificationIfNew,
  Timestamp,
  updateDocument,
} from "@/lib/firebase/firestore";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import {
  formatSafeDate,
  isWithinISTBounds,
  toISTCalendarDate,
  toSafeDate,
} from "@/lib/date-utils";
import { roundAmount } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import { GoalContribution, GoalPriority, SavingsGoal, Wallet } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
  Flag,
  ArrowUpRight,
  ArrowDownRight,
  RotateCcw,
  CheckCircle2,
  Edit2,
  Trash2,
  History,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { differenceInMonths } from "date-fns";
import { toast } from "sonner";

export default function SavingsGoalsPage() {
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loading, setLoading] = useState(true);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  // Goal Form Modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [gName, setGName] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gSaved, setGSaved] = useState("0");
  const [gStartStr, setGStartStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [gTargetDateStr, setGTargetDateStr] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [gPriority, setGPriority] = useState<GoalPriority>("medium");
  const [gCategory, setGCategory] = useState("Gadget / Lifestyle");
  const [gDescription, setGDescription] = useState("");
  const [gImageUrl, setGImageUrl] = useState("");
  const [gWalletId, setGWalletId] = useState("");
  const [gIsEmergency, setGIsEmergency] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);

  // Contribution Modal
  const [contribModalGoal, setContribModalGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<"deposit" | "withdrawal">("deposit");
  const [contribAmount, setContribAmount] = useState("");
  const [contribWalletId, setContribWalletId] = useState("");
  const [contribNotes, setContribNotes] = useState("");
  const [submittingContrib, setSubmittingContrib] = useState(false);

  // History Modal
  const [historyGoal, setHistoryGoal] = useState<SavingsGoal | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubGoals = onSnapshotListener(
      user.uid,
      "savings_goals",
      (docs) => {
        setGoals(docs as SavingsGoal[]);
        setLoading(false);
      },
      [orderBy("createdAt", "desc")]
    );
    const unsubContrib = onSnapshotListener(
      user.uid,
      "goal_contributions",
      (docs) => setContributions(docs as GoalContribution[]),
      [orderBy("date", "desc")]
    );
    const unsubWallets = onSnapshotListener(user.uid, "wallets", (docs) => {
      setWallets((docs as Wallet[]).filter((w) => !w.isArchived));
    });
    return () => {
      unsubGoals();
      unsubContrib();
      unsubWallets();
    };
  }, [user]);

  const savedThisMonthByGoal = useMemo(() => {
    const map = new Map<string, number>();
    contributions.forEach((c) => {
      if (c.isReversed) return;
      if (!isWithinISTBounds(c.date, currentMonth.start, currentMonth.endExclusive)) return;
      const delta = c.type === "deposit" ? Number(c.amount) : -Number(c.amount);
      map.set(c.goalId, roundAmount((map.get(c.goalId) || 0) + delta));
    });
    return map;
  }, [contributions, currentMonth]);

  const totalSavedAcrossGoals = useMemo(
    () => goals.reduce((s, g) => s + (Number(g.currentSavedAmount) || 0), 0),
    [goals]
  );

  const openCreate = () => {
    setEditingGoal(null);
    setGName("");
    setGTarget("");
    setGSaved("0");
    setGStartStr(new Date().toISOString().slice(0, 10));
    const sixMo = new Date();
    sixMo.setMonth(sixMo.getMonth() + 6);
    setGTargetDateStr(sixMo.toISOString().slice(0, 10));
    setGPriority("medium");
    setGCategory("General");
    setGDescription("");
    setGImageUrl("");
    setGWalletId("");
    setGIsEmergency(false);
    setGoalModalOpen(true);
  };

  const openEdit = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setGName(goal.name);
    setGTarget(String(goal.targetAmount));
    setGSaved(String(goal.currentSavedAmount));
    setGStartStr(formatSafeDate(goal.startDate, "yyyy-MM-dd", new Date().toISOString().slice(0, 10)));
    setGTargetDateStr(
      formatSafeDate(goal.targetDate, "yyyy-MM-dd", new Date().toISOString().slice(0, 10))
    );
    setGPriority(goal.priority || "medium");
    setGCategory(goal.category || "General");
    setGDescription(goal.description || "");
    setGImageUrl(goal.imageUrl || "");
    setGWalletId(goal.walletId || "");
    setGIsEmergency(Boolean(goal.isEmergencyFund));
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const targetAmt = Number(gTarget);
    const savedAmt = Number(gSaved || 0);
    if (!gName.trim() || !Number.isFinite(targetAmt) || targetAmt <= 0 || savedAmt < 0) {
      toast.error("Please enter valid goal details");
      return;
    }

    const selectedWallet = wallets.find((w) => w.id === gWalletId);
    const startDt = toISTCalendarDate(new Date(`${gStartStr}T12:00:00+05:30`));
    const targetDt = toISTCalendarDate(new Date(`${gTargetDateStr}T12:00:00+05:30`));
    const isComplete = savedAmt >= targetAmt;

    setSavingGoal(true);
    try {
      const payload = {
        userId: user.uid,
        name: gName.trim(),
        targetAmount: roundAmount(targetAmt),
        currentSavedAmount: roundAmount(savedAmt),
        startDate: Timestamp.fromDate(startDt),
        targetDate: Timestamp.fromDate(targetDt),
        priority: gPriority,
        category: gCategory.trim() || "General",
        description: gDescription.trim(),
        imageUrl: gImageUrl.trim(),
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        isEmergencyFund: gIsEmergency,
        status: isComplete ? "completed" : editingGoal?.status || "active",
      };

      if (editingGoal) {
        await updateDocument(user.uid, "savings_goals", editingGoal.id, payload);
        toast.success("Savings goal updated");
      } else {
        await addDocument(user.uid, "savings_goals", payload);
        toast.success("Savings goal created");
      }
      setGoalModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save goal");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleContributionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !contribModalGoal) return;
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a positive contribution amount");
      return;
    }
    if (
      contribType === "withdrawal" &&
      amt > (Number(contribModalGoal.currentSavedAmount) || 0)
    ) {
      toast.error("Withdrawal exceeds current saved amount in this goal");
      return;
    }

    setSubmittingContrib(true);
    try {
      const activeWalletId = contribWalletId || contribModalGoal.walletId || "";
      const selectedWallet = wallets.find((w) => w.id === activeWalletId);
      const linkedTransferId = activeWalletId
        ? `goal_tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        : undefined;

      // Record transfer/contribution (NEVER counted as income or expense)
      await addDocument(user.uid, "goal_contributions", {
        userId: user.uid,
        goalId: contribModalGoal.id,
        goalName: contribModalGoal.name,
        amount: roundAmount(amt),
        type: contribType,
        date: Timestamp.now(),
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        notes: contribNotes.trim(),
        isReversed: false,
        linkedTransferId: linkedTransferId || null,
      });

      const newSaved = roundAmount(
        contribType === "deposit"
          ? contribModalGoal.currentSavedAmount + amt
          : Math.max(0, contribModalGoal.currentSavedAmount - amt)
      );

      // Adjust source/destination wallet when contribution moves funds from/to a wallet
      if (selectedWallet?.id && selectedWallet.id !== contribModalGoal.walletId) {
        await adjustWalletBalance(
          user.uid,
          selectedWallet.id,
          contribType === "deposit" ? -amt : amt
        );
      }

      const reachedTarget = newSaved >= contribModalGoal.targetAmount;
      await updateDocument(user.uid, "savings_goals", contribModalGoal.id, {
        currentSavedAmount: newSaved,
        status: reachedTarget ? "completed" : "active",
      });

      if (reachedTarget) {
        await recordNotificationIfNew(user.uid, `goal_completed_${contribModalGoal.id}`, {
          type: "goal_milestone",
          priority: "high",
          title: `Goal Achieved: ${contribModalGoal.name}!`,
          message: `You reached 100% of your ${formatCurrency(contribModalGoal.targetAmount)} target for ${contribModalGoal.name}.`,
          actionUrl: "/goals",
        });
      }

      toast.success(
        contribType === "deposit"
          ? `Added ${formatCurrency(amt)} to ${contribModalGoal.name}`
          : `Withdrew ${formatCurrency(amt)} from ${contribModalGoal.name}`
      );
      setContribModalGoal(null);
      setContribAmount("");
      setContribNotes("");
    } catch (err) {
      console.error(err);
      toast.error("Failed to record goal contribution");
    } finally {
      setSubmittingContrib(false);
    }
  };

  const handleReverseContribution = async (contrib: GoalContribution, goal: SavingsGoal) => {
    if (!user || contrib.isReversed) return;
    if (!confirm("Reverse this contribution entry?")) return;

    try {
      const delta = contrib.type === "deposit" ? -contrib.amount : contrib.amount;
      const newSaved = Math.max(0, roundAmount(goal.currentSavedAmount + delta));

      await updateDocument(user.uid, "goal_contributions", contrib.id, {
        isReversed: true,
      });
      await addDocument(user.uid, "goal_contributions", {
        userId: user.uid,
        goalId: goal.id,
        goalName: goal.name,
        amount: contrib.amount,
        type: "reversal",
        date: Timestamp.now(),
        walletId: contrib.walletId || null,
        walletName: contrib.walletName || null,
        notes: `Reversal of ${contrib.type} (${formatCurrency(contrib.amount)})`,
        reversedContributionId: contrib.id,
      });
      await updateDocument(user.uid, "savings_goals", goal.id, {
        currentSavedAmount: newSaved,
        status: newSaved >= goal.targetAmount ? "completed" : "active",
      });

      if (contrib.walletId && contrib.walletId !== goal.walletId) {
        await adjustWalletBalance(
          user.uid,
          contrib.walletId,
          contrib.type === "deposit" ? contrib.amount : -contrib.amount
        );
      }

      toast.success("Contribution reversed");
    } catch {
      toast.error("Failed to reverse contribution");
    }
  };

  const handleMarkCompleted = async (goal: SavingsGoal) => {
    if (!user) return;
    try {
      await updateDocument(user.uid, "savings_goals", goal.id, { status: "completed" });
      toast.success(`${goal.name} marked completed!`);
    } catch {
      toast.error("Failed to update goal status");
    }
  };

  const handleDeleteGoal = async (goal: SavingsGoal) => {
    if (!user) return;
    if (confirm(`Delete goal "${goal.name}"?`)) {
      try {
        await deleteDocument(user.uid, "savings_goals", goal.id);
        toast.success("Goal deleted");
      } catch {
        toast.error("Failed to delete goal");
      }
    }
  };

  return (
    <>
      <PageHeader
        title="Savings Goals"
        description="Plan and fund specific targets (Laptop, Emergency Fund, Bike, Vacation) without distorting income or expenses."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ModuleExportButtons
              testIdPrefix="goals"
              buildTable={() => ({
                title: "Savings Goals Report",
                subtitle: "Targets, contributions, and completion progress",
                userName: profile?.fullName || user?.email || "Budgetly User",
                summaryMetrics: [
                  { label: "Total Saved", value: `${totalSavedAcrossGoals}`, numericAmount: totalSavedAcrossGoals },
                  { label: "Active Goals", value: `${goals.filter((g) => g.status === "active").length}` },
                  { label: "Completed", value: `${goals.filter((g) => g.status === "completed").length}` },
                ],
                headers: ["Goal", "Target (INR)", "Saved (INR)", "Progress", "Target Date", "Status"],
                rows: goals.map((g) => [
                  g.name,
                  g.targetAmount,
                  g.currentSavedAmount,
                  g.targetAmount > 0 ? `${Math.round((g.currentSavedAmount / g.targetAmount) * 100)}%` : "0%",
                  formatSafeDate(g.targetDate, "yyyy-MM-dd"),
                  g.status,
                ]),
                filenamePrefix: "budgetly_goals",
              })}
            />
            <Button onClick={openCreate} data-testid="goals-add-btn" className="rounded-xl bg-primary hover:bg-primary/95">
              <Plus className="mr-2 h-4 w-4" /> New Goal
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 select-none">
            <Card className="glass-card border-emerald-500/20 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Total Saved in Goals
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1">
                {formatCurrency(totalSavedAcrossGoals)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Active Goals
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                {goals.filter((g) => g.status === "active").length}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Completed Goals
              </span>
              <p className="text-2xl font-black text-foreground mt-1">
                {goals.filter((g) => g.status === "completed").length}
              </p>
            </Card>
          </div>

          {goals.length === 0 ? (
            <EmptyState
              icon={<Flag className="h-6 w-6" />}
              title="No savings goals created yet"
              description="Create a target for an Emergency Fund, Laptop, Vacation, or Bike and track monthly contributions."
              actionLabel="Create First Goal"
              onAction={openCreate}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {goals.map((goal) => {
                const progress =
                  goal.targetAmount > 0
                    ? Math.min(100, Math.round((goal.currentSavedAmount / goal.targetAmount) * 1000) / 10)
                    : 0;
                const remaining = Math.max(0, goal.targetAmount - goal.currentSavedAmount);
                const targetDt = toSafeDate(goal.targetDate);
                const monthsLeft = targetDt ? Math.max(1, differenceInMonths(targetDt, new Date()) + 1) : 1;
                const requiredMonthly = remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0;
                const savedThisMonth = savedThisMonthByGoal.get(goal.id) || 0;

                return (
                  <Card key={goal.id} className="glass-card border-border overflow-hidden">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <CardTitle className="text-base truncate">{goal.name}</CardTitle>
                            {goal.isEmergencyFund && (
                              <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[9px] gap-1">
                                <ShieldCheck className="h-3 w-3" /> Emergency Fund
                              </Badge>
                            )}
                          </div>
                          <CardDescription className="text-xs">
                            {goal.category} • Priority:{" "}
                            <span className="capitalize font-semibold">{goal.priority}</span>
                            {goal.walletName ? ` • ${goal.walletName}` : ""}
                          </CardDescription>
                        </div>
                        <Badge
                          variant={goal.status === "completed" ? "default" : "outline"}
                          className="capitalize text-[10px] shrink-0"
                        >
                          {goal.status}
                        </Badge>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-2xl font-black text-emerald-500">
                            {formatCurrency(goal.currentSavedAmount)}
                          </span>
                          <span className="text-xs text-muted-foreground ml-1.5">
                            / {formatCurrency(goal.targetAmount)}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-primary">{progress}%</span>
                      </div>

                      <Progress value={Math.min(100, progress)} className="h-2" />

                      <div className="grid grid-cols-3 gap-2 text-[11px] p-2.5 rounded-xl bg-secondary/20 border border-border/50">
                        <div>
                          <span className="text-muted-foreground block">Remaining</span>
                          <span className="font-bold">{formatCurrency(remaining)}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block">Saved This Month</span>
                          <span className="font-bold text-emerald-500">
                            {formatCurrency(savedThisMonth)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block">Needed / Mo</span>
                          <span className="font-bold">{formatCurrency(requiredMonthly)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Target Date: {formatSafeDate(goal.targetDate, "MMM dd, yyyy")}</span>
                        {goal.description && (
                          <span className="truncate max-w-[180px]">{goal.description}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
                        <Button
                          size="sm"
                          className="h-8 text-xs rounded-xl"
                          onClick={() => {
                            setContribModalGoal(goal);
                            setContribType("deposit");
                            setContribWalletId("");
                            setContribAmount("");
                            setContribNotes("");
                          }}
                        >
                          <ArrowUpRight className="mr-1 h-3.5 w-3.5" /> Contribute
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs rounded-xl"
                          onClick={() => {
                            setContribModalGoal(goal);
                            setContribType("withdrawal");
                            setContribWalletId("");
                            setContribAmount("");
                            setContribNotes("");
                          }}
                        >
                          <ArrowDownRight className="mr-1 h-3.5 w-3.5" /> Withdraw
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs"
                          onClick={() => setHistoryGoal(goal)}
                        >
                          <History className="mr-1 h-3.5 w-3.5" /> History
                        </Button>
                        {goal.status !== "completed" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-emerald-500"
                            onClick={() => handleMarkCompleted(goal)}
                            title="Mark Completed"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 ml-auto"
                          onClick={() => openEdit(goal)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDeleteGoal(goal)}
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

      {/* Goal Create / Edit Modal */}
      <Dialog open={goalModalOpen} onOpenChange={setGoalModalOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{editingGoal ? "Edit Savings Goal" : "Create Savings Goal"}</DialogTitle>
            <DialogDescription>
              Set a target amount, completion date, and optional linked wallet.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveGoal} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Goal Name *</Label>
              <Input
                placeholder="e.g., Laptop, Emergency Fund, Vacation"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Target Amount (INR) *</Label>
                <Input
                  type="number"
                  step="any"
                  value={gTarget}
                  onChange={(e) => setGTarget(e.target.value)}
                  placeholder="60000"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Current Saved Amount</Label>
                <Input
                  type="number"
                  step="any"
                  value={gSaved}
                  onChange={(e) => setGSaved(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={gStartStr}
                  onChange={(e) => setGStartStr(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Target Completion Date</Label>
                <Input
                  type="date"
                  value={gTargetDateStr}
                  onChange={(e) => setGTargetDateStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select value={gPriority} onValueChange={(v) => setGPriority(v as GoalPriority)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High Priority</SelectItem>
                    <SelectItem value="medium">Medium Priority</SelectItem>
                    <SelectItem value="low">Low Priority</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Input
                  value={gCategory}
                  onChange={(e) => setGCategory(e.target.value)}
                  placeholder="Tech, Travel, Safety"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Associated Wallet (Optional)</Label>
              <Select value={gWalletId} onValueChange={(v) => setGWalletId(v || "")}>
                <SelectTrigger>
                  <SelectValue placeholder="Separate Goal Pot (Not inside a wallet)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Separate Goal Pot</SelectItem>
                  {wallets.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary"
                checked={gIsEmergency}
                onChange={(e) => setGIsEmergency(e.target.checked)}
              />
              Count this goal toward Emergency Fund Coverage
            </label>

            <div className="space-y-1.5">
              <Label>Description (Optional)</Label>
              <Textarea
                value={gDescription}
                onChange={(e) => setGDescription(e.target.value)}
                className="h-16 resize-none"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGoalModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingGoal}>
                {savingGoal ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Goal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Contribution Modal */}
      <Dialog
        open={!!contribModalGoal}
        onOpenChange={(o) => !o && setContribModalGoal(null)}
      >
        <DialogContent className="sm:max-w-[420px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>
              {contribType === "deposit" ? "Add Contribution" : "Withdraw from Goal"} —{" "}
              {contribModalGoal?.name}
            </DialogTitle>
            <DialogDescription>
              Recorded as a savings allocation/transfer — never counted as new income or expense.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleContributionSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Amount (INR) *</Label>
              <Input
                type="number"
                step="any"
                value={contribAmount}
                onChange={(e) => setContribAmount(e.target.value)}
                placeholder="5000"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Transfer From / To Wallet (Optional)</Label>
              <Select value={contribWalletId} onValueChange={(v) => setContribWalletId(v || "")}>
                <SelectTrigger>
                  <SelectValue placeholder="No wallet balance adjustment" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None (Track goal amount only)</SelectItem>
                  {wallets.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Input
                value={contribNotes}
                onChange={(e) => setContribNotes(e.target.value)}
                placeholder="Monthly allocation"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setContribModalGoal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingContrib}>
                {submittingContrib ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Confirm
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Contribution History Modal */}
      <Dialog open={!!historyGoal} onOpenChange={(o) => !o && setHistoryGoal(null)}>
        <DialogContent className="sm:max-w-[520px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{historyGoal?.name} — Contribution History</DialogTitle>
            <DialogDescription>
              View deposits, withdrawals, or reverse an incorrect contribution.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-border/60">
            {contributions.filter((c) => c.goalId === historyGoal?.id).length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No contributions recorded for this goal yet.
              </p>
            ) : (
              contributions
                .filter((c) => c.goalId === historyGoal?.id)
                .map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-3 px-1 gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold capitalize">
                        {c.type}{" "}
                        {c.isReversed && (
                          <Badge variant="outline" className="text-[9px] ml-1">
                            Reversed
                          </Badge>
                        )}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {formatSafeDate(c.date, "MMM dd, yyyy hh:mm a")}
                        {c.walletName ? ` • ${c.walletName}` : ""}
                        {c.notes ? ` • ${c.notes}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold ${
                          c.type === "deposit" ? "text-emerald-500" : "text-primary"
                        }`}
                      >
                        {c.type === "deposit" ? "+" : "-"}
                        {formatCurrency(c.amount)}
                      </span>
                      {!c.isReversed && c.type !== "reversal" && historyGoal && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => handleReverseContribution(c, historyGoal)}
                          title="Reverse incorrect entry"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
