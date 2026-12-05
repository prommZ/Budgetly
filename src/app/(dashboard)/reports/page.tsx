"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { getDocuments, onSnapshotListener, orderBy, where } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import {
  compareDatesDesc,
  formatMonthKeyLabel,
  formatSafeDate,
  getISTDayRangeBounds,
  getISTLastNMonthsBounds,
  getISTMonthBounds,
  getISTMonthKeysInRange,
  getISTPreviousMonthBounds,
  ISTPeriodBounds,
  isWithinISTBounds,
} from "@/lib/date-utils";
import {
  buildMonthlyComparisonSeries,
  calculateBudgetSummary,
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
  calculatePeriodFinancialSummary,
} from "@/lib/financial-calculations";
import { normalizeMonthlySubscriptionCost } from "@/lib/health-score";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { exportCSV, exportExcel, exportPDF, ReportExportPayload } from "@/lib/report-generator";
import {
  Asset,
  Budget,
  Debt,
  Expense,
  FinancialSnapshot,
  GoalContribution,
  GullakGoal,
  Income,
  Lend,
  SavingsGoal,
  Subscription,
  Wallet as WalletAccount,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileText,
  FileSpreadsheet,
  Download,
  Calendar as CalendarIcon,
  Printer,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Target,
  Percent,
  Wallet,
  Filter,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { toast } from "sonner";

type PresetType =
  | "this-month"
  | "last-month"
  | "last-3-months"
  | "last-4-months"
  | "current-year"
  | "previous-year"
  | "custom";

export default function ReportsPage() {
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();

  const [preset, setPreset] = useState<PresetType>("this-month");
  const [customStartInput, setCustomStartInput] = useState<string>(() =>
    formatSafeDate(currentMonth.start, "yyyy-MM-dd")
  );
  const [customEndInput, setCustomEndInput] = useState<string>(() =>
    formatSafeDate(new Date(currentMonth.endExclusive.getTime() - 1), "yyyy-MM-dd")
  );
  const [appliedCustomBounds, setAppliedCustomBounds] = useState<ISTPeriodBounds | null>(null);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [goalContributions, setGoalContributions] = useState<GoalContribution[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [lends, setLends] = useState<Lend[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [snapshots, setSnapshots] = useState<FinancialSnapshot[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);
  const [loadedPeriodKey, setLoadedPeriodKey] = useState<string | null>(null);
  const [mounted, setMounted] = useState<boolean>(false);
  const [budgetMonthFilter, setBudgetMonthFilter] = useState<string>("all");

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(t);
  }, []);

  // Compute active IST reporting bounds based on preset or applied custom filter
  const activePeriod: ISTPeriodBounds = useMemo(() => {
    if (preset === "last-month") {
      const prev = getISTPreviousMonthBounds(currentMonth.start);
      return {
        start: prev.start,
        endExclusive: prev.endExclusive,
        startTimestamp: prev.startTimestamp,
        endTimestamp: prev.endTimestamp,
        monthKeys: [prev.monthKey],
        label: prev.label,
      };
    }
    if (preset === "last-3-months") {
      return getISTLastNMonthsBounds(3, currentMonth.start);
    }
    if (preset === "last-4-months") {
      return getISTLastNMonthsBounds(4, currentMonth.start);
    }
    if (preset === "current-year" || preset === "previous-year") {
      const targetYear =
        preset === "current-year" ? currentMonth.year : currentMonth.year - 1;
      const jan = getISTMonthBounds(targetYear, 1);
      const dec = getISTMonthBounds(targetYear, 12);
      return {
        start: jan.start,
        endExclusive: dec.endExclusive,
        startTimestamp: jan.startTimestamp,
        endTimestamp: dec.endTimestamp,
        monthKeys: getISTMonthKeysInRange(jan.start, dec.endExclusive),
        label: `Year ${targetYear}`,
      };
    }
    if (preset === "custom" && appliedCustomBounds) {
      return appliedCustomBounds;
    }
    // Default: This Month
    return {
      start: currentMonth.start,
      endExclusive: currentMonth.endExclusive,
      startTimestamp: currentMonth.startTimestamp,
      endTimestamp: currentMonth.endTimestamp,
      monthKeys: [currentMonth.monthKey],
      label: currentMonth.label,
    };
  }, [preset, appliedCustomBounds, currentMonth]);

  const activePeriodKey = `${activePeriod.start.getTime()}_${activePeriod.endExclusive.getTime()}`;
  const loading = loadedPeriodKey !== activePeriodKey;
  const effectiveBudgetMonthFilter = activePeriod.monthKeys.includes(budgetMonthFilter)
    ? budgetMonthFilter
    : "all";

  // Query Firestore efficiently for ONLY the selected reporting period & months
  useEffect(() => {
    if (!user) return;

    let expensesLoaded = false;
    let incomesLoaded = false;
    let budgetsLoaded = activePeriod.monthKeys.length === 0;
    const markIfReady = () => {
      if (expensesLoaded && incomesLoaded && budgetsLoaded) {
        setLoadedPeriodKey(activePeriodKey);
      }
    };

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        const filtered = (docs as Expense[]).filter((e) =>
          isWithinISTBounds(e.date, activePeriod.start, activePeriod.endExclusive)
        );
        setExpenses(filtered);
        expensesLoaded = true;
        markIfReady();
      },
      [
        where("date", ">=", activePeriod.startTimestamp),
        where("date", "<", activePeriod.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => {
        const filtered = (docs as Income[]).filter((i) =>
          isWithinISTBounds(i.date, activePeriod.start, activePeriod.endExclusive)
        );
        setIncomes(filtered);
        incomesLoaded = true;
        markIfReady();
      },
      [
        where("date", ">=", activePeriod.startTimestamp),
        where("date", "<", activePeriod.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    let unsubBudgets: (() => void) | undefined;
    let active = true;

    if (activePeriod.monthKeys.length > 0 && activePeriod.monthKeys.length <= 30) {
      unsubBudgets = onSnapshotListener(
        user.uid,
        "budgets",
        (docs) => {
          const allowed = new Set(activePeriod.monthKeys);
          setBudgets((docs as Budget[]).filter((b) => allowed.has(b.month)));
          budgetsLoaded = true;
          markIfReady();
        },
        [where("month", "in", activePeriod.monthKeys)]
      );
    } else if (activePeriod.monthKeys.length > 30) {
      // Chunk large multi-year custom ranges into <=30 month slices
      (async () => {
        const results: Budget[] = [];
        for (let i = 0; i < activePeriod.monthKeys.length; i += 30) {
          const chunk = activePeriod.monthKeys.slice(i, i + 30);
          const docs = (await getDocuments(user.uid, "budgets", [
            where("month", "in", chunk),
          ])) as Budget[];
          results.push(...docs);
        }
        if (active) {
          setBudgets(results);
          budgetsLoaded = true;
          markIfReady();
        }
      })();
    }

    return () => {
      active = false;
      unsubExpenses();
      unsubIncomes();
      if (unsubBudgets) unsubBudgets();
    };
  }, [user, activePeriod, activePeriodKey]);

  // Load wealth & obligation archive context once per user
  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(user.uid, "wallets", (d) => setWallets(d as WalletAccount[])),
      onSnapshotListener(user.uid, "subscriptions", (d) => setSubscriptions(d as Subscription[])),
      onSnapshotListener(user.uid, "goal_contributions", (d) => setGoalContributions(d as GoalContribution[])),
      onSnapshotListener(user.uid, "debts", (d) => setDebts(d as Debt[])),
      onSnapshotListener(user.uid, "lends", (d) => setLends(d as Lend[])),
      onSnapshotListener(user.uid, "assets", (d) => setAssets(d as Asset[])),
      onSnapshotListener(user.uid, "financial_snapshots", (d) => setSnapshots(d as FinancialSnapshot[])),
      onSnapshotListener(user.uid, "savings_goals", (d) => setGoals(d as SavingsGoal[])),
      onSnapshotListener(user.uid, "gullak_config", (d) => {
        if (d.length > 0) setGullak(d[0] as GullakGoal);
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user]);

  const handleApplyCustomRange = () => {
    if (!customStartInput || !customEndInput) {
      toast.error("Please select both a start date and an end date.");
      return;
    }
    const [sy, sm, sd] = customStartInput.split("-").map((n) => Number.parseInt(n, 10));
    const [ey, em, ed] = customEndInput.split("-").map((n) => Number.parseInt(n, 10));
    if (!sy || !sm || !sd || !ey || !em || !ed) {
      toast.error("Invalid custom date range.");
      return;
    }
    const startLocal = new Date(sy, sm - 1, sd);
    const endLocal = new Date(ey, em - 1, ed);
    const bounds = getISTDayRangeBounds(startLocal, endLocal);
    setAppliedCustomBounds(bounds);
    setPreset("custom");
    toast.success(`Applied filter: ${bounds.label}`);
  };

  // Financial Calculations
  const summary = useMemo(
    () =>
      calculatePeriodFinancialSummary(
        expenses,
        incomes,
        budgets,
        activePeriod.monthKeys
      ),
    [expenses, incomes, budgets, activePeriod.monthKeys]
  );

  const expenseBreakdown = useMemo(() => calculateExpenseBreakdown(expenses), [expenses]);
  const incomeBreakdown = useMemo(() => calculateIncomeBreakdown(incomes), [incomes]);

  const budgetSummary = useMemo(
    () => calculateBudgetSummary(budgets, expenses, activePeriod.monthKeys),
    [budgets, expenses, activePeriod.monthKeys]
  );

  const monthlyComparison = useMemo(
    () =>
      buildMonthlyComparisonSeries(
        activePeriod.monthKeys,
        expenses,
        incomes,
        budgets,
        true
      ),
    [activePeriod.monthKeys, expenses, incomes, budgets]
  );

  // Filtered historical budget table rows if user drills into one month
  const visibleBudgetRows = useMemo(() => {
    if (effectiveBudgetMonthFilter === "all") return budgetSummary.rows;
    return budgetSummary.rows.filter((r) => r.month === effectiveBudgetMonthFilter);
  }, [budgetSummary.rows, effectiveBudgetMonthFilter]);

  // Unified transaction history
  const unifiedTransactions = useMemo(
    () =>
      [
        ...incomes.map((i) => ({
          id: i.id,
          type: "income" as const,
          date: i.date,
          label: i.source,
          notes: i.notes,
          amount: i.amount,
        })),
        ...expenses.map((e) => ({
          id: e.id,
          type: "expense" as const,
          date: e.date,
          label: e.category,
          notes: e.notes,
          amount: e.amount,
        })),
      ].sort((a, b) => compareDatesDesc(a.date, b.date)),
    [incomes, expenses]
  );

  const getExportData = (): ReportExportPayload => ({
    userName: profile?.fullName || profile?.username || user?.displayName || "Budgetly User",
    userEmail: user?.email || "",
    periodLabel: activePeriod.label,
    currency: profile?.preferences?.currency || "INR",
    startDate: activePeriod.start,
    endDateInclusive: new Date(activePeriod.endExclusive.getTime() - 1),
    summary,
    incomeBreakdown: incomeBreakdown.bySource,
    expenseBreakdown: expenseBreakdown.byCategory,
    budgetRows: budgetSummary.rows,
    monthlyComparison,
    expenses,
    incomes,
    wallets,
    debts,
    lends,
    assets,
    subscriptions,
    goals,
    snapshots,
    gullakBalance: gullak?.currentSavings || 0,
  });

  const handleDownloadPDF = () => {
    try {
      exportPDF(getExportData());
      toast.success("PDF statement downloaded successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate PDF statement");
    }
  };

  const handleDownloadCSV = () => {
    try {
      exportCSV(getExportData());
      toast.success("CSV report downloaded successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate CSV report");
    }
  };

  const handleDownloadExcel = () => {
    try {
      exportExcel(getExportData());
      toast.success("Excel sheet generated successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate Excel sheet");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Reports"
        description="Centralized historical financial statements, budget audits, and downloadable PDF & CSV reports."
        action={
          <div className="flex flex-wrap gap-2 w-full sm:w-auto print:hidden">
            <Button
              variant="outline"
              onClick={handlePrint}
              className="flex-1 sm:flex-initial rounded-xl border-input bg-card hover:bg-accent text-xs"
            >
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadExcel}
              data-testid="report-export-xlsx"
              className="flex-1 sm:flex-initial rounded-xl border-input bg-card hover:bg-accent text-xs"
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadCSV}
              data-testid="report-export-csv"
              className="flex-1 sm:flex-initial rounded-xl border-input bg-card hover:bg-accent text-xs"
            >
              <Download className="mr-2 h-4 w-4" /> CSV
            </Button>
            <Button
              onClick={handleDownloadPDF}
              data-testid="report-export-pdf"
              className="flex-1 sm:flex-initial rounded-xl bg-primary text-white hover:bg-primary/95 text-xs shadow-sm"
            >
              <FileText className="mr-2 h-4 w-4" /> PDF Statement
            </Button>
          </div>
        }
      />

      <div className="space-y-6 select-none print:bg-white print:text-black print:p-0">
        {/* Date Filter Bar */}
        <div className="space-y-4 bg-card/40 p-4 rounded-2xl border border-border print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "this-month", label: "This Month" },
                  { id: "last-month", label: "Last Month" },
                  { id: "last-3-months", label: "Last 3 Months" },
                  { id: "last-4-months", label: "Last 4 Months" },
                  { id: "current-year", label: "Current Year" },
                  { id: "previous-year", label: "Previous Year" },
                  { id: "custom", label: "Custom Date Range" },
                ] as const
              ).map((item) => (
                <Button
                  key={item.id}
                  data-testid={`report-preset-${item.id}`}
                  variant={preset === item.id ? "default" : "outline"}
                  size="xs"
                  onClick={() => setPreset(item.id)}
                  className="rounded-xl text-xs font-semibold h-8 px-3"
                >
                  {item.label}
                </Button>
              ))}
            </div>

            <Badge
              variant="outline"
              data-testid="report-period-badge"
              className="rounded-xl px-3 py-1.5 text-xs font-semibold border-primary/25 bg-primary/10 text-primary flex items-center gap-1.5"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              {activePeriod.label} (IST)
            </Badge>
          </div>

          {preset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border/60 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="reportStartDate" className="text-xs">
                  Start Date
                </Label>
                <Input
                  id="reportStartDate"
                  type="date"
                  value={customStartInput}
                  onChange={(e) => setCustomStartInput(e.target.value)}
                  className="bg-background/60 border-input rounded-xl text-xs h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reportEndDate" className="text-xs">
                  End Date
                </Label>
                <Input
                  id="reportEndDate"
                  type="date"
                  value={customEndInput}
                  onChange={(e) => setCustomEndInput(e.target.value)}
                  className="bg-background/60 border-input rounded-xl text-xs h-9"
                />
              </div>
              <Button
                onClick={handleApplyCustomRange}
                className="rounded-xl bg-primary text-white hover:bg-primary/95 text-xs h-9 font-semibold"
              >
                <Filter className="mr-2 h-3.5 w-3.5" />
                Apply Filter
              </Button>
            </div>
          )}
        </div>

        {/* Report Statement Container */}
        <Card className="glass-card border-border shadow-md overflow-hidden print:border-none print:shadow-none print:bg-transparent">
          <div className="hidden print:block bg-primary p-4 text-white">
            <h1 className="text-xl font-bold">BUDGETLY — REPORT STATEMENT</h1>
            <p className="text-xs">
              Period: {activePeriod.label} • Generated on:{" "}
              {formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")} IST
            </p>
          </div>

          <CardHeader className="border-b border-border/60 pb-5">
            <CardTitle className="text-base sm:text-lg">
              Financial Statement — {activePeriod.label}
            </CardTitle>
            <CardDescription className="text-xs">
              Showing IST entries from {formatSafeDate(activePeriod.start, "MMMM dd, yyyy")} to{" "}
              {formatSafeDate(
                new Date(activePeriod.endExclusive.getTime() - 1),
                "MMMM dd, yyyy"
              )}
              .
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-8 pt-6">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                  Total Income
                </div>
                <p data-testid="report-kpi-income" className="text-sm sm:text-base font-bold text-emerald-500 mt-1">
                  {formatCurrency(summary.totalIncome)}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <TrendingDown className="h-3.5 w-3.5 text-primary" />
                  Total Expenses
                </div>
                <p data-testid="report-kpi-expenses" className="text-sm sm:text-base font-bold text-primary mt-1">
                  {formatCurrency(summary.totalExpenses)}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <PiggyBank className="h-3.5 w-3.5 text-violet-500" />
                  Net Savings
                </div>
                <p
                  data-testid="report-kpi-savings"
                  className={`text-sm sm:text-base font-bold mt-1 ${
                    summary.netSavings >= 0 ? "text-violet-500" : "text-destructive"
                  }`}
                >
                  {formatCurrency(summary.netSavings)}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <Percent className="h-3.5 w-3.5 text-cyan-500" />
                  Savings Rate
                </div>
                <p data-testid="report-kpi-savings-rate" className="text-sm sm:text-base font-bold text-cyan-500 mt-1">
                  {summary.savingsRate}%
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <Wallet className="h-3.5 w-3.5 text-sky-500" />
                  Budget Allocated
                </div>
                <p data-testid="report-kpi-budget-allocated" className="text-sm sm:text-base font-bold text-sky-500 mt-1">
                  {formatCurrency(summary.budgetAllocated)}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <Target className="h-3.5 w-3.5 text-amber-500" />
                  Budget Utilized
                </div>
                <p data-testid="report-kpi-budget-utilized" className="text-sm sm:text-base font-bold text-amber-500 mt-1">
                  {formatCurrency(summary.budgetUtilized)} ({summary.budgetUtilizationPercent}%)
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-border bg-card/20">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase font-semibold">
                  <Wallet className="h-3.5 w-3.5 text-emerald-500" />
                  Remaining Budget
                </div>
                <p data-testid="report-kpi-budget-remaining" className="text-sm sm:text-base font-bold text-emerald-500 mt-1">
                  {formatCurrency(summary.remainingBudget)}
                </p>
              </div>
            </div>

            {/* Charts Row: Monthly Income vs Expenses + Monthly Budget Comparison */}
            {mounted && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:hidden">
                <Card className="border-border bg-card/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Monthly Income vs Expenses</CardTitle>
                    <CardDescription className="text-xs">
                      Cashflow comparison across {activePeriod.monthKeys.length} month(s).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-[260px]">
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart
                        data={monthlyComparison}
                        margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Expenses" fill="#ff5b8a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="border-border bg-card/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Expense Category Distribution</CardTitle>
                    <CardDescription className="text-xs">
                      Share of spending by category during this period.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-[260px]">
                    {expenseBreakdown.byCategory.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                        No expenses in selected period
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={260}>
                        <PieChart>
                          <Pie
                            data={expenseBreakdown.byCategory}
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={80}
                            paddingAngle={3}
                            dataKey="amount"
                            nameKey="label"
                          >
                            {expenseBreakdown.byCategory.map((entry) => (
                              <Cell key={entry.key} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                          <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 10 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Category-wise Income & Category-wise Expenses Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3 p-4 rounded-2xl border border-border bg-card/10">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Category-wise Income
                </h3>
                {incomeBreakdown.bySource.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    No income records in selected period.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {incomeBreakdown.bySource.map((src) => (
                      <div key={src.key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">
                            {src.icon} {src.label} ({src.count})
                          </span>
                          <span className="font-bold text-emerald-500">
                            +{formatCurrency(src.amount)} ({src.percentage}%)
                          </span>
                        </div>
                        <Progress
                          value={src.percentage}
                          className="h-1.5 bg-muted"
                          indicatorClassName="bg-emerald-500"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 p-4 rounded-2xl border border-border bg-card/10">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Category-wise Expenses
                </h3>
                {expenseBreakdown.byCategory.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    No expense records in selected period.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {expenseBreakdown.byCategory.map((cat) => (
                      <div key={cat.key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">
                            {cat.icon} {cat.label} ({cat.count})
                          </span>
                          <span className="font-bold text-primary">
                            {formatCurrency(cat.amount)} ({cat.percentage}%)
                          </span>
                        </div>
                        <Progress value={cat.percentage} className="h-1.5 bg-muted" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Historical Budget Reports */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    Historical Budget Performance
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Each month uses only the budget limits and expenses recorded in that calendar month.
                  </p>
                </div>
                {activePeriod.monthKeys.length > 1 && (
                  <Select value={effectiveBudgetMonthFilter} onValueChange={(v) => setBudgetMonthFilter(v || "all")}>
                    <SelectTrigger className="w-[180px] bg-card border-input rounded-xl text-xs h-8">
                      <SelectValue placeholder="All Months" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Months in Period</SelectItem>
                      {activePeriod.monthKeys.map((mk) => (
                        <SelectItem key={mk} value={mk}>
                          {formatMonthKeyLabel(mk)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {visibleBudgetRows.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground border border-dashed rounded-2xl">
                  No historical budgets allocated for the selected month(s).
                </div>
              ) : (
                <div className="border border-border/80 rounded-2xl overflow-x-auto bg-card/10">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground font-semibold border-b border-border/80">
                        <th className="p-3">Month</th>
                        <th className="p-3">Category</th>
                        <th className="p-3 text-right">Allocated</th>
                        <th className="p-3 text-right">Actual Spent</th>
                        <th className="p-3 text-right">Remaining</th>
                        <th className="p-3 text-right">Utilization</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {visibleBudgetRows.map((row) => (
                        <tr key={row.id} className="hover:bg-accent/30">
                          <td className="p-3 text-muted-foreground font-medium">{row.monthLabel}</td>
                          <td className="p-3 font-semibold capitalize">
                            {row.categoryIcon} {row.categoryLabel}
                          </td>
                          <td className="p-3 text-right font-semibold">
                            {formatCurrency(row.allocated)}
                          </td>
                          <td className="p-3 text-right font-bold text-primary">
                            {formatCurrency(row.spent)}
                          </td>
                          <td className="p-3 text-right font-semibold text-emerald-500">
                            {formatCurrency(row.remaining)}
                          </td>
                          <td className="p-3 text-right">
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                row.isExceeded
                                  ? "border-red-500/30 text-red-500 bg-red-500/10"
                                  : "border-emerald-500/30 text-emerald-500 bg-emerald-500/10"
                              }`}
                            >
                              {row.utilizationPercent}%
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Monthly Budget Comparison BarChart for Multi-Month Periods */}
            {mounted && activePeriod.monthKeys.length > 1 && (
              <Card className="border-border bg-card/20 print:hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Monthly Budget Allocated vs Utilized</CardTitle>
                  <CardDescription className="text-xs">
                    Month-over-month budget discipline across {activePeriod.label}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[240px]">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart
                      data={monthlyComparison}
                      margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="BudgetAllocated" name="Allocated" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="BudgetUtilized" name="Utilized" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Extended Financial Archive Summary (Wallets, Subscriptions, Goals, Debts, Lending, Investments, Net Worth) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl border border-border bg-card/30 space-y-2 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Wallets & Portfolio Snapshot
                </p>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Active Wallets ({wallets.filter((w) => !w.isArchived).length})</span>
                  <span className="font-bold">
                    {formatCurrency(
                      wallets
                        .filter((w) => !w.isArchived && w.type !== "credit_card")
                        .reduce((s, w) => s + (Number(w.currentBalance) || 0), 0)
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Investment Portfolio ({assets.length})</span>
                  <span className="font-bold text-cyan-500">
                    {formatCurrency(assets.reduce((s, a) => s + (Number(a.currentValue) || 0), 0))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Latest Net Worth Snapshot</span>
                  <span className="font-bold text-emerald-500">
                    {snapshots.length > 0
                      ? formatCurrency(
                          [...snapshots].sort((a, b) => b.month.localeCompare(a.month))[0].netWorth
                        )
                      : "No snapshot saved"}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-border bg-card/30 space-y-2 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Subscriptions & Goal Contributions
                </p>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Monthly Subscription Run-Rate</span>
                  <span className="font-bold text-primary">
                    {formatCurrency(normalizeMonthlySubscriptionCost(subscriptions))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Goal Deposits in Period</span>
                  <span className="font-bold text-emerald-500">
                    {formatCurrency(
                      goalContributions
                        .filter(
                          (gc) =>
                            gc.type === "deposit" &&
                            !gc.isReversed &&
                            isWithinISTBounds(gc.date, activePeriod.start, activePeriod.endExclusive)
                        )
                        .reduce((s, gc) => s + (Number(gc.amount) || 0), 0)
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Goal Withdrawals in Period</span>
                  <span className="font-bold">
                    {formatCurrency(
                      goalContributions
                        .filter(
                          (gc) =>
                            gc.type === "withdrawal" &&
                            !gc.isReversed &&
                            isWithinISTBounds(gc.date, activePeriod.start, activePeriod.endExclusive)
                        )
                        .reduce((s, gc) => s + (Number(gc.amount) || 0), 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-border bg-card/30 space-y-2 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Debt & Lending Repayments in Period
                </p>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Debt Repayments Made</span>
                  <span className="font-bold text-primary">
                    {formatCurrency(
                      debts.reduce(
                        (sum, d) =>
                          sum +
                          (d.repayments || [])
                            .filter((r) =>
                              isWithinISTBounds(r.date, activePeriod.start, activePeriod.endExclusive)
                            )
                            .reduce((rs, r) => rs + (Number(r.amount) || 0), 0),
                        0
                      )
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Lending Collections Received</span>
                  <span className="font-bold text-emerald-500">
                    {formatCurrency(
                      lends.reduce(
                        (sum, l) =>
                          sum +
                          (l.repayments || [])
                            .filter((r) =>
                              isWithinISTBounds(r.date, activePeriod.start, activePeriod.endExclusive)
                            )
                            .reduce((rs, r) => rs + (Number(r.amount) || 0), 0),
                        0
                      )
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Detailed Transaction History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Transaction History ({unifiedTransactions.length})
                </h3>
                {loading && (
                  <span className="text-[11px] text-muted-foreground animate-pulse">
                    Loading period records...
                  </span>
                )}
              </div>

              {unifiedTransactions.length === 0 ? (
                <div className="text-center py-12 text-xs text-muted-foreground border border-dashed rounded-2xl">
                  No transactions found in {activePeriod.label}.
                </div>
              ) : (
                <div className="border border-border/80 rounded-2xl overflow-x-auto bg-card/10 print:border-zinc-300">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground font-semibold border-b border-border/80 print:bg-zinc-100 print:text-zinc-600">
                        <th className="p-3">Date (IST)</th>
                        <th className="p-3">Flow</th>
                        <th className="p-3">Category / Source</th>
                        <th className="p-3">Notes</th>
                        <th className="p-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {unifiedTransactions.map((tx) => (
                        <tr
                          key={`${tx.type}-${tx.id}`}
                          className="hover:bg-accent/30 print:hover:bg-transparent"
                        >
                          <td className="p-3 text-muted-foreground">
                            {formatSafeDate(tx.date, "yyyy-MM-dd HH:mm")}
                          </td>
                          <td className="p-3">
                            {tx.type === "income" ? (
                              <Badge className="bg-emerald-500/15 text-emerald-500 border-none text-[9px] px-1.5 py-0 select-none">
                                Inflow
                              </Badge>
                            ) : (
                              <Badge className="bg-primary/10 text-primary border-none text-[9px] px-1.5 py-0 select-none">
                                Outflow
                              </Badge>
                            )}
                          </td>
                          <td className="p-3 font-semibold capitalize">{tx.label}</td>
                          <td className="p-3 text-muted-foreground max-w-[180px] truncate">
                            {tx.notes || "-"}
                          </td>
                          <td
                            className={`p-3 text-right font-bold ${
                              tx.type === "income" ? "text-emerald-500" : "text-primary"
                            }`}
                          >
                            {tx.type === "income" ? "+" : "-"}
                            {formatCurrency(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
