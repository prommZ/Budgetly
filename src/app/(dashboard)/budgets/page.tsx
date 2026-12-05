"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth-store";
import {
  onSnapshotListener,
  deleteDocument,
  updateDocument,
  setDocument,
  getDocuments,
  where,
  orderBy,
  Timestamp,
} from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import {
  getISTMonthBoundsFromKey,
  getISTPreviousMonthBounds,
  isWithinISTBounds,
  parseMonthKey,
} from "@/lib/date-utils";
import { calculateBudgetSummary } from "@/lib/financial-calculations";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { Budget, Expense } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { BudgetForm } from "@/components/budgets/budget-form";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  MoreVertical,
  Edit2,
  Trash2,
  CalendarDays,
  CheckCircle,
  AlertTriangle,
  Flame,
  RefreshCw,
  History,
  Lock,
  CopyPlus,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";

export default function BudgetsPage() {
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [monthExpenses, setMonthExpenses] = useState<Expense[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [carryingForward, setCarryingForward] = useState(false);

  // Dialog & Edit states
  const [formOpen, setFormOpen] = useState(false);
  const [selectedBudget, setSelectedBudget] = useState<Budget | null>(null);

  // Month state — automatically follows current IST month unless user switches manually
  const [manualMonth, setManualMonth] = useState<string | null>(null);
  const selectedMonth = manualMonth || currentMonth.monthKey;
  const loading = loadedMonth !== selectedMonth;
  const isCurrentActiveMonth = selectedMonth === currentMonth.monthKey;
  const selectedBounds = useMemo(
    () => getISTMonthBoundsFromKey(selectedMonth),
    [selectedMonth]
  );

  // Listen strictly to selectedMonth budgets and selectedMonth IST expenses
  useEffect(() => {
    if (!user) return;

    const unsubBudgets = onSnapshotListener(
      user.uid,
      "budgets",
      (docs) => {
        const filtered = (docs as Budget[]).filter((b) => b.month === selectedMonth);
        setBudgets(filtered);
        setLoadedMonth(selectedMonth);
      },
      [where("month", "==", selectedMonth)]
    );

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        const filtered = (docs as Expense[]).filter((e) =>
          isWithinISTBounds(e.date, selectedBounds.start, selectedBounds.endExclusive)
        );
        setMonthExpenses(filtered);
      },
      [
        where("date", ">=", selectedBounds.startTimestamp),
        where("date", "<", selectedBounds.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    return () => {
      unsubBudgets();
      unsubExpenses();
    };
  }, [user, selectedMonth, selectedBounds]);

  // Live budget utilization computed strictly from selectedMonth's expenses
  const budgetSummary = useMemo(
    () => calculateBudgetSummary(budgets, monthExpenses, [selectedMonth]),
    [budgets, monthExpenses, selectedMonth]
  );

  // Persist synchronized spent totals to Firestore budget documents for selectedMonth
  const handleSyncBudgets = async () => {
    if (!user) return;
    setSyncing(true);
    try {
      const freshExpenses = (await getDocuments(user.uid, "expenses", [
        where("date", ">=", selectedBounds.startTimestamp),
        where("date", "<", selectedBounds.endTimestamp),
      ])) as Expense[];

      const validMonthExpenses = freshExpenses.filter((exp) =>
        isWithinISTBounds(exp.date, selectedBounds.start, selectedBounds.endExclusive)
      );

      for (const budget of budgets) {
        const spent = validMonthExpenses
          .filter((exp) => exp.category === budget.category)
          .reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);

        await updateDocument(user.uid, "budgets", budget.id, { spent });
      }

      toast.success(`Budgets synchronized for ${selectedBounds.label}`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to synchronize budgets");
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    if (confirm("Are you sure you want to delete this budget limit?")) {
      try {
        await deleteDocument(user.uid, "budgets", id);
        toast.success("Budget limit deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete budget limit");
      }
    }
  };

  const handleEdit = (budget: Budget) => {
    setSelectedBudget(budget);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedBudget(null);
    setFormOpen(true);
  };

  // Optional user-controlled carry-forward from previous month (never overwrites existing categories)
  const handleCarryForward = async (includeUnspentSurplus: boolean) => {
    if (!user) return;
    setCarryingForward(true);
    try {
      const prevBounds = getISTPreviousMonthBounds(selectedBounds.start);
      const prevBudgets = (await getDocuments(user.uid, "budgets", [
        where("month", "==", prevBounds.monthKey),
      ])) as Budget[];

      if (prevBudgets.length === 0) {
        toast.info(`No budgets found in ${prevBounds.label} to carry forward.`);
        setCarryingForward(false);
        return;
      }

      const existingCategories = new Set(budgets.map((b) => b.category));
      const toCreate = prevBudgets.filter((b) => !existingCategories.has(b.category));
      if (toCreate.length === 0) {
        toast.info(`All categories from ${prevBounds.label} already exist in ${selectedBounds.label}.`);
        setCarryingForward(false);
        return;
      }

      const prevExpenses = includeUnspentSurplus
        ? ((await getDocuments(user.uid, "expenses", [
            where("date", ">=", prevBounds.startTimestamp),
            where("date", "<", prevBounds.endTimestamp),
          ])) as Expense[])
        : [];

      const parsedTarget = parseMonthKey(selectedMonth);
      let createdCount = 0;

      for (const prev of toCreate) {
        let carryAmount = 0;
        if (includeUnspentSurplus) {
          const prevSpent = prevExpenses
            .filter(
              (e) =>
                e.category === prev.category &&
                isWithinISTBounds(e.date, prevBounds.start, prevBounds.endExclusive)
            )
            .reduce((s, e) => s + (Number(e.amount) || 0), 0);
          carryAmount = Math.max(0, Math.round((Number(prev.limit) - prevSpent) * 100) / 100);
        }

        const currentCatSpent = monthExpenses
          .filter((e) => e.category === prev.category)
          .reduce((s, e) => s + (Number(e.amount) || 0), 0);

        const deterministicId = `${selectedMonth}_${prev.category}`;
        await setDocument(
          user.uid,
          "budgets",
          deterministicId,
          {
            userId: user.uid,
            category: prev.category,
            limit: Math.round((Number(prev.limit) + carryAmount) * 100) / 100,
            spent: currentCatSpent,
            month: selectedMonth,
            year: parsedTarget?.year ?? selectedBounds.year,
            monthNumber: parsedTarget?.month ?? selectedBounds.month,
            carryForwardAmount: carryAmount,
            carriedFromMonth: prevBounds.monthKey,
            createdAt: Timestamp.now(),
          },
          false
        );
        createdCount += 1;
      }

      toast.success(
        `Carried forward ${createdCount} ${createdCount === 1 ? "budget" : "budgets"} from ${prevBounds.label}`
      );
    } catch (err) {
      console.error(err);
      toast.error("Failed to carry forward budgets");
    } finally {
      setCarryingForward(false);
    }
  };

  const getBudgetBadge = (percent: number) => {
    if (percent >= 100) {
      return (
        <Badge className="bg-red-500 hover:bg-red-600 text-white border-none flex items-center gap-1">
          <Flame className="h-3 w-3 animate-pulse" /> Exceeded
        </Badge>
      );
    }
    if (percent >= 90) {
      return (
        <Badge className="bg-orange-500 hover:bg-orange-600 text-white border-none flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" /> Critical
        </Badge>
      );
    }
    if (percent >= 80) {
      return (
        <Badge className="bg-yellow-500 hover:bg-yellow-600 text-white border-none flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" /> Warning
        </Badge>
      );
    }
    return (
      <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white border-none flex items-center gap-1">
        <CheckCircle className="h-3 w-3" /> Safe
      </Badge>
    );
  };

  const getProgressColor = (percent: number) => {
    if (percent >= 100) return "bg-red-500";
    if (percent >= 90) return "bg-orange-500";
    if (percent >= 80) return "bg-yellow-500";
    return "bg-emerald-500";
  };

  return (
    <>
      <PageHeader
        title="Budgets"
        description={`Monthly budget cycle for ${selectedBounds.label}. Every new month starts fresh at ₹0.`}
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Link
              href="/reports"
              className="inline-flex items-center justify-center rounded-xl border border-border bg-card hover:bg-accent px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <History className="mr-1.5 h-3.5 w-3.5" />
              Historical Budgets
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    disabled={carryingForward}
                    className="rounded-xl border-border bg-card hover:bg-accent text-xs font-semibold"
                  >
                    <CopyPlus className="mr-1.5 h-3.5 w-3.5 text-primary" />
                    Carry Forward
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-[240px] premium-dropdown">
                <DropdownMenuItem
                  onClick={() => handleCarryForward(false)}
                  className="cursor-pointer text-xs font-medium"
                >
                  Copy previous month limits
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleCarryForward(true)}
                  className="cursor-pointer text-xs font-medium"
                >
                  Copy limits + carry unspent surplus
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ModuleExportButtons
              testIdPrefix="budgets"
              buildTable={() => ({
                title: "Budget Performance",
                subtitle: "Monthly category allocations vs actual spending",
                userName: profile?.fullName || user?.email || "Budgetly User",
                periodLabel: selectedBounds.label,
                summaryMetrics: [
                  { label: "Allocated", value: `${budgetSummary.allocated}`, numericAmount: budgetSummary.allocated },
                  { label: "Utilized", value: `${budgetSummary.utilized}`, numericAmount: budgetSummary.utilized },
                  { label: "Remaining", value: `${budgetSummary.remaining}`, numericAmount: budgetSummary.remaining },
                  { label: "Utilization", value: `${budgetSummary.utilizationPercent}%` },
                ],
                headers: ["Month", "Category", "Allocated (INR)", "Spent (INR)", "Remaining (INR)", "Used (%)"],
                rows: budgetSummary.rows.map((r) => [
                  r.monthLabel,
                  r.categoryLabel,
                  r.allocated,
                  r.spent,
                  r.remaining,
                  `${r.utilizationPercent}%`,
                ]),
                filenamePrefix: "budgetly_budgets",
              })}
            />
            <Button
              onClick={handleAddNew}
              data-testid="budgets-add-btn"
              className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm flex-1 sm:flex-initial"
            >
              <Plus className="mr-2 h-4 w-4" /> Create Budget
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-[200px] rounded-2xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Controls Bar: Month Selector & Cycle Status */}
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-card/40 p-4 rounded-2xl border border-border">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <CalendarDays className="h-5 w-5 text-muted-foreground" />
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                  Selected Budget Cycle
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold select-none">{selectedBounds.label}</span>
                  {isCurrentActiveMonth ? (
                    <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[10px]">
                      Active Month
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-amber-500 border-amber-500/30 bg-amber-500/10 text-[10px] flex items-center gap-1"
                    >
                      <Lock className="h-2.5 w-2.5" /> Closed Cycle
                    </Badge>
                  )}
                </div>
              </div>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  setManualMonth(val === currentMonth.monthKey ? null : val);
                }}
                className="ml-auto sm:ml-4 w-[160px] h-9 bg-background/50 border-input rounded-xl text-xs"
              />
              {!isCurrentActiveMonth && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setManualMonth(null)}
                  className="text-primary text-xs"
                >
                  Back to {currentMonth.label}
                </Button>
              )}
            </div>

            {budgets.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleSyncBudgets}
                disabled={syncing}
                className="w-full sm:w-auto rounded-xl border-input bg-background/50 hover:bg-accent text-xs font-semibold"
              >
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                Sync with Expenses
              </Button>
            )}
          </div>

          {/* Monthly Budget Totals Overview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 select-none">
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Budget Allocated
              </span>
              <p className="text-lg font-bold text-foreground mt-1">
                {formatCurrency(budgetSummary.allocated)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Budget Utilized
              </span>
              <p className="text-lg font-bold text-primary mt-1">
                {formatCurrency(budgetSummary.utilized)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Remaining Budget
              </span>
              <p className="text-lg font-bold text-emerald-500 mt-1">
                {formatCurrency(budgetSummary.remaining)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Utilization Rate
              </span>
              <p className="text-lg font-bold text-sky-500 mt-1">
                {budgetSummary.utilizationPercent}%
              </p>
            </Card>
          </div>

          {/* Budgets Output Grid */}
          {budgetSummary.rows.length === 0 ? (
            <EmptyState
              title={`No budgets allocated for ${selectedBounds.label}`}
              description={
                isCurrentActiveMonth
                  ? `Your ${selectedBounds.label} budget cycle starts fresh at ₹0. Previous months' budgets remain saved in Reports.`
                  : `No budgets were recorded for ${selectedBounds.label}.`
              }
              actionLabel="Create Budget"
              onAction={handleAddNew}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 select-none">
              <AnimatePresence>
                {budgetSummary.rows.map((row) => {
                  const sourceBudget = budgets.find((b) => b.id === row.id)!;
                  const percent = row.utilizationPercent;

                  return (
                    <motion.div
                      key={row.id}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.25 }}
                    >
                      <Card className="glass-card border-border relative overflow-hidden group hover:border-primary/20 transition-all">
                        <div className={`h-1 w-full absolute top-0 left-0 ${getProgressColor(percent)}`} />

                        <CardHeader className="pb-3 pt-5">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="h-10 w-10 rounded-2xl bg-background border border-border flex items-center justify-center text-lg shadow-sm">
                                {row.categoryIcon}
                              </div>
                              <div>
                                <CardTitle className="text-base capitalize">
                                  {row.categoryLabel}
                                </CardTitle>
                                <CardDescription className="text-xs">
                                  {row.monthLabel} Limit
                                </CardDescription>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {getBudgetBadge(percent)}
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  render={<Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" />}
                                >
                                  <MoreVertical className="h-4 w-4 text-muted-foreground" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-[120px] premium-dropdown">
                                  <DropdownMenuItem
                                    onClick={() => handleEdit(sourceBudget)}
                                    className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                  >
                                    <Edit2 className="h-3 w-3" /> Edit Limit
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleDelete(row.id)}
                                    className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-xs font-semibold"
                                  >
                                    <Trash2 className="h-3 w-3" /> Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-4">
                          <div className="flex justify-between items-baseline">
                            <span className="text-2xl font-bold tracking-tight text-foreground">
                              {formatCurrency(row.spent)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              Limit: {formatCurrency(row.allocated)}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <Progress
                              value={Math.min(100, percent)}
                              className="h-2 bg-muted"
                              indicatorClassName={getProgressColor(percent)}
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>{percent}% Used</span>
                              <span>
                                {row.isExceeded
                                  ? `Exceeded by ${formatCurrency(row.spent - row.allocated)}`
                                  : `${formatCurrency(row.remaining)} Remaining`}
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* Budget Limit Form Dialog */}
      <BudgetForm
        open={formOpen}
        onOpenChange={setFormOpen}
        budgetId={selectedBudget?.id}
        defaultMonth={selectedMonth}
        initialData={
          selectedBudget
            ? {
                category: selectedBudget.category,
                limit: selectedBudget.limit,
                month: selectedBudget.month,
              }
            : undefined
        }
      />
    </>
  );
}
