"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  deleteDocument,
  onSnapshotListener,
  orderBy,
  Timestamp,
  updateDocument,
} from "@/lib/firebase/firestore";
import { DEFAULT_ESSENTIAL_CATEGORIES, EXPENSE_CATEGORIES } from "@/lib/constants";
import { evaluateAchievementsAndStreaks, evaluateNoSpendChallenge } from "@/lib/gamification";
import { formatSafeDate, toISTCalendarDate } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import {
  Budget,
  Expense,
  ExpenseCategory,
  GullakGoal,
  Income,
  NoSpendChallenge,
  SavingsGoal,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Trophy, Flame, CheckCircle2, Trash2, Loader2 } from "lucide-react";
import { addDays } from "date-fns";
import { toast } from "sonner";

export default function ChallengesPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [challenges, setChallenges] = useState<NoSpendChallenge[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);

  // Create Challenge Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [durationDays, setDurationDays] = useState(7);
  const [startDateStr, setStartDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetCategories, setTargetCategories] = useState<ExpenseCategory[]>([
    "shopping",
    "entertainment",
    "food",
  ]);
  const [excludedCategories, setExcludedCategories] = useState<ExpenseCategory[]>(
    DEFAULT_ESSENTIAL_CATEGORIES
  );
  const [dailyBaseline, setDailyBaseline] = useState("400");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(
        user.uid,
        "challenges",
        (d) => {
          setChallenges(d as NoSpendChallenge[]);
          setLoading(false);
        },
        [orderBy("createdAt", "desc")]
      ),
      onSnapshotListener(user.uid, "expenses", (d) => setExpenses(d as Expense[])),
      onSnapshotListener(user.uid, "income", (d) => setIncomes(d as Income[])),
      onSnapshotListener(user.uid, "budgets", (d) => setBudgets(d as Budget[])),
      onSnapshotListener(user.uid, "savings_goals", (d) => setGoals(d as SavingsGoal[])),
      onSnapshotListener(user.uid, "gullak_config", (d) => {
        if (d.length > 0) setGullak(d[0] as GullakGoal);
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user]);

  const gamification = useMemo(
    () =>
      evaluateAchievementsAndStreaks({
        expenses,
        incomes,
        budgets,
        goals,
        challenges,
        gullakBalance: gullak?.currentSavings || 0,
      }),
    [expenses, incomes, budgets, goals, challenges, gullak]
  );

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const startDt = toISTCalendarDate(new Date(`${startDateStr}T12:00:00+05:30`));
    const endDt = addDays(startDt, Math.max(1, durationDays - 1));

    setSaving(true);
    try {
      await addDocument(user.uid, "challenges", {
        userId: user.uid,
        title: title.trim() || `${durationDays}-Day Mindful Spend Challenge`,
        durationDays,
        startDate: Timestamp.fromDate(startDt),
        endDate: Timestamp.fromDate(endDt),
        targetCategories,
        excludedEssentialCategories: excludedCategories,
        dailyBudgetAllowance: 0,
        estimatedDailyBaseline: Number(dailyBaseline) || 300,
        status: "active",
      });
      toast.success("No-Spend Challenge started! You've got this.");
      setModalOpen(false);
      setTitle("");
    } catch {
      toast.error("Failed to start challenge");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="No-Spend Challenges & Streaks"
        description="Build mindful spending habits while excluding essential bills like rent, medicine, and utilities."
        action={
          <Button onClick={() => setModalOpen(true)} className="rounded-xl bg-primary">
            <Plus className="mr-2 h-4 w-4" /> Start Challenge
          </Button>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Habit Streaks Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 select-none">
            <Card className="glass-card border-primary/25 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground flex items-center gap-1">
                <Flame className="h-3.5 w-3.5 text-primary" /> Expense Logging Streak
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                {gamification.loggingStreakDays} day(s)
              </p>
            </Card>
            <Card className="glass-card border-emerald-500/20 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Positive Savings Months
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1">
                {gamification.positiveSavingsMonths} month(s)
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-amber-500" /> Achievements Unlocked
              </span>
              <p className="text-2xl font-black text-foreground mt-1">
                {gamification.badges.filter((b) => b.unlocked).length} /{" "}
                {gamification.badges.length}
              </p>
            </Card>
          </div>

          {/* Active & Past Challenges */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold">Your No-Spend Challenges</h2>
            {challenges.length === 0 ? (
              <EmptyState
                icon={<Flame className="h-6 w-6" />}
                title="No active challenges yet"
                description="Start a positive 7-day, 14-day, or 30-day mindful no-spend challenge on discretionary categories."
                actionLabel="Start 7-Day Challenge"
                onAction={() => {
                  setDurationDays(7);
                  setModalOpen(true);
                }}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {challenges.map((ch) => {
                  const evalRes = evaluateNoSpendChallenge(ch, expenses);
                  return (
                    <Card key={ch.id} className="glass-card border-border">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{ch.title}</CardTitle>
                            <CardDescription className="text-xs">
                              {formatSafeDate(ch.startDate, "MMM dd")} –{" "}
                              {formatSafeDate(ch.endDate, "MMM dd, yyyy")} • {evalRes.totalDays} days
                            </CardDescription>
                          </div>
                          <Badge
                            variant={ch.status === "completed" ? "default" : "outline"}
                            className="capitalize text-[10px]"
                          >
                            {ch.status}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex justify-between text-xs">
                          <span className="text-muted-foreground">
                            {evalRes.successfulNoSpendDays} / {evalRes.totalDays} mindful days
                          </span>
                          <span className="font-bold text-emerald-500">
                            Est. Saved: {formatCurrency(evalRes.estimatedSavings)}
                          </span>
                        </div>
                        <Progress value={evalRes.progressPercent} className="h-2" />

                        {/* Daily Pills */}
                        <div className="flex flex-wrap gap-1 pt-1">
                          {evalRes.dayStatuses.map((ds) => (
                            <span
                              key={ds.dayKey}
                              title={ds.dayKey}
                              className={`h-3 w-3 rounded-sm ${
                                ds.status === "success"
                                  ? "bg-emerald-500"
                                  : ds.status === "spent"
                                  ? "bg-amber-500/70"
                                  : "bg-muted"
                              }`}
                            />
                          ))}
                        </div>

                        <p className="text-[11px] text-muted-foreground">
                          Best streak: {evalRes.streakDays} day(s). Essential categories (
                          {ch.excludedEssentialCategories.join(", ") || "none"}) are excluded so necessary bills never count against you.
                        </p>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/50">
                          {ch.status === "active" && (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                user &&
                                updateDocument(user.uid, "challenges", ch.id, {
                                  status: "completed",
                                })
                              }
                            >
                              <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-500" />
                              Complete
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive"
                            onClick={() => user && deleteDocument(user.uid, "challenges", ch.id)}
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

          {/* Achievement Badges */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                Financial Habit Achievements
              </CardTitle>
              <CardDescription className="text-xs">
                Positive milestones earned from consistent, healthy financial habits.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {gamification.badges.map((b) => (
                <div
                  key={b.key}
                  className={`p-3.5 rounded-xl border transition-all ${
                    b.unlocked
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : "border-border bg-card/30 opacity-75"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-2xl">{b.icon}</span>
                    <Badge
                      variant={b.unlocked ? "default" : "outline"}
                      className={`text-[9px] ${
                        b.unlocked ? "bg-emerald-500 text-white border-none" : ""
                      }`}
                    >
                      {b.unlocked ? "Unlocked" : b.progressText}
                    </Badge>
                  </div>
                  <h4 className="text-xs font-bold mt-2">{b.title}</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{b.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create Challenge Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[460px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Start a No-Spend Challenge</DialogTitle>
            <DialogDescription>
              Pick discretionary categories to pause while keeping essential spending excluded.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateChallenge} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Challenge Title</Label>
              <Input
                placeholder="7-Day Impulse-Free Challenge"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Duration (Days)</Label>
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value) || 7)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={startDateStr}
                  onChange={(e) => setStartDateStr(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Est. Daily Save</Label>
                <Input
                  type="number"
                  value={dailyBaseline}
                  onChange={(e) => setDailyBaseline(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Target Categories to Pause</Label>
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_CATEGORIES.map((c) => {
                  const selected = targetCategories.includes(c.value);
                  return (
                    <Button
                      key={c.value}
                      type="button"
                      size="xs"
                      variant={selected ? "default" : "outline"}
                      onClick={() =>
                        setTargetCategories((prev) =>
                          prev.includes(c.value)
                            ? prev.filter((x) => x !== c.value)
                            : [...prev, c.value]
                        )
                      }
                      className="rounded-lg text-[11px]"
                    >
                      {c.icon} {c.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Excluded Essentials (Never Marked as Failure)</Label>
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_CATEGORIES.map((c) => {
                  const selected = excludedCategories.includes(c.value);
                  return (
                    <Button
                      key={c.value}
                      type="button"
                      size="xs"
                      variant={selected ? "secondary" : "outline"}
                      onClick={() =>
                        setExcludedCategories((prev) =>
                          prev.includes(c.value)
                            ? prev.filter((x) => x !== c.value)
                            : [...prev, c.value]
                        )
                      }
                      className="rounded-lg text-[11px]"
                    >
                      {c.icon} {c.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Start Challenge
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
