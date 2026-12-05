"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener } from "@/lib/firebase/firestore";
import { formatCurrency, cn } from "@/lib/utils";
import {
  formatSafeDate,
  getISTLastNMonthsBounds,
  isWithinISTBounds,
  toSafeDate,
} from "@/lib/date-utils";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { computeDebtDetails, computeLendDetails } from "@/lib/debt-lending-calculations";
import { roundAmount, sumAmounts } from "@/lib/money";
import { Expense, Income, Debt, Lend, Asset } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { ChartSkeleton } from "@/components/shared/loading-skeleton";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import {
  format,
  subMonths,
  eachMonthOfInterval,
  subWeeks,
  eachWeekOfInterval,
  subYears,
  eachYearOfInterval,
  endOfWeek,
  endOfMonth,
  endOfYear,
  differenceInDays,
} from "date-fns";
import { TrendingDown, PiggyBank, Award, Lightbulb, Handshake, ArrowRightLeft } from "lucide-react";

export default function AnalyticsPage() {
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [lending, setLending] = useState<Lend[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [gullakTransactions, setGullakTransactions] = useState<any[]>([]);
  const [scopeMode, setScopeMode] = useState<"current-month" | "last-3-months" | "lifetime">("current-month");

  // Filter States
  const [timeframe, setTimeframe] = useState<"weekly" | "monthly" | "yearly">("monthly");
  const [activeCategory, setActiveCategory] = useState<
    "income" | "expense" | "savings" | "debt" | "lending" | "combined" | "net-worth" | "portfolio-growth" | "gullak-growth"
  >("combined");

  // Prevent SSR chart mismatch errors
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  // Load Real-time Data
  useEffect(() => {
    if (!user) return;

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => setExpenses(docs as Expense[])
    );

    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => setIncomes(docs as Income[])
    );

    const unsubDebts = onSnapshotListener(
      user.uid,
      "debts",
      (docs) => setDebts(docs as Debt[])
    );

    const unsubAssets = onSnapshotListener(
      user.uid,
      "assets",
      (docs) => setAssets(docs as Asset[])
    );

    const unsubGullakTx = onSnapshotListener(
      user.uid,
      "gullak_transactions",
      (docs) => setGullakTransactions(docs as any[])
    );

    const unsubLending = onSnapshotListener(
      user.uid,
      "lends",
      (docs) => {
        setLending(docs as Lend[]);
        setLoading(false);
      }
    );

    return () => {
      unsubExpenses();
      unsubIncomes();
      unsubDebts();
      unsubAssets();
      unsubGullakTx();
      unsubLending();
    };
  }, [user]);

  // Scope-aware transactions (defaults to current calendar month in IST)
  const threeMonthBounds = useMemo(
    () => getISTLastNMonthsBounds(3, currentMonth.start),
    [currentMonth.start]
  );

  const scopedExpenses = useMemo(() => {
    if (scopeMode === "current-month") {
      return expenses.filter((e) =>
        isWithinISTBounds(e.date, currentMonth.start, currentMonth.endExclusive)
      );
    }
    if (scopeMode === "last-3-months") {
      return expenses.filter((e) =>
        isWithinISTBounds(e.date, threeMonthBounds.start, threeMonthBounds.endExclusive)
      );
    }
    return expenses;
  }, [expenses, scopeMode, currentMonth, threeMonthBounds]);

  const scopedIncomes = useMemo(() => {
    if (scopeMode === "current-month") {
      return incomes.filter((i) =>
        isWithinISTBounds(i.date, currentMonth.start, currentMonth.endExclusive)
      );
    }
    if (scopeMode === "last-3-months") {
      return incomes.filter((i) =>
        isWithinISTBounds(i.date, threeMonthBounds.start, threeMonthBounds.endExclusive)
      );
    }
    return incomes;
  }, [incomes, scopeMode, currentMonth, threeMonthBounds]);

  // Calculations (integer-paise precision)
  const totalIncome = sumAmounts(scopedIncomes.map((item) => item.amount));
  const totalExpense = sumAmounts(scopedExpenses.map((item) => item.amount));
  const totalSavings = roundAmount(totalIncome - totalExpense);
  const savingsRate =
    totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 1000) / 10 : 0;

  // 1. Expense Category Distribution Chart (Pie)
  const categoryChartData = EXPENSE_CATEGORIES.map((cat) => {
    const total = sumAmounts(
      scopedExpenses.filter((e) => e.category === cat.value).map((e) => e.amount)
    );
    return {
      name: cat.label,
      value: total,
      color: cat.color,
    };
  }).filter((item) => item.value > 0);

  // 2. Dynamic aggregation logic based on timeframe & categories
  const getTrendData = () => {
    const today = new Date();
    let intervals: { start: Date; end: Date; name: string }[] = [];

    if (timeframe === "weekly") {
      const start = subWeeks(today, 7);
      const weeks = eachWeekOfInterval({ start, end: today });
      intervals = weeks.map((wStart) => {
        const wEnd = endOfWeek(wStart);
        return {
          start: wStart,
          end: wEnd,
          name: `${format(wStart, "MMM d")} - ${format(wEnd, "d")}`,
        };
      });
    } else if (timeframe === "yearly") {
      const start = subYears(today, 2);
      const years = eachYearOfInterval({ start, end: today });
      intervals = years.map((yStart) => {
        const yEnd = endOfYear(yStart);
        return {
          start: yStart,
          end: yEnd,
          name: format(yStart, "yyyy"),
        };
      });
    } else {
      // monthly
      const start = subMonths(today, 5);
      const months = eachMonthOfInterval({ start, end: today });
      intervals = months.map((mStart) => {
        const mEnd = endOfMonth(mStart);
        return {
          start: mStart,
          end: mEnd,
          name: format(mStart, "MMM yyyy"),
        };
      });
    }

    return intervals.map((interval) => {
      // Income & Expenses in this specific interval (for individual trend tabs)
      const intervalInc = incomes
        .filter((inc) => {
          const d = toSafeDate(inc.date);
          return d && d >= interval.start && d <= interval.end;
        })
        .reduce((sum, inc) => sum + inc.amount, 0);

      const intervalExp = expenses
        .filter((exp) => {
          const d = toSafeDate(exp.date);
          return d && d >= interval.start && d <= interval.end;
        })
        .reduce((sum, exp) => sum + exp.amount, 0);

      const savings = Math.max(0, intervalInc - intervalExp);

      // Debts up to interval end
      let borrowed = 0;
      let repaid = 0;
      let interest = 0;

      debts.forEach((debt) => {
        const dDate = toSafeDate(debt.date);
        if (dDate && dDate <= interval.end) {
          borrowed += debt.amount;

          const reps = debt.repayments || [];
          repaid += reps
            .filter((r) => {
              const rDate = toSafeDate(r.date);
              return rDate !== null && rDate <= interval.end;
            })
            .reduce((sum, r) => sum + r.amount, 0);

          const dDue = toSafeDate(debt.dueDate) || dDate;
          const endCalc = dDue < interval.end ? dDue : interval.end;
          const durationInDays = differenceInDays(endCalc, dDate);
          if (durationInDays > 0) {
            const T = durationInDays / 365.25;
            const R = debt.interestRate || 0;
            const intVal =
              debt.interestType === "compound"
                ? debt.amount * Math.pow(1 + R / 100, T) - debt.amount
                : debt.amount * (R / 100) * T;
            interest += intVal;
          }
        }
      });

      const outstandingDebt = Math.max(0, borrowed + interest - repaid);

      // Lending up to interval end
      let lent = 0;
      let returned = 0;
      let interestEarned = 0;

      lending.forEach((lend) => {
        const lDate = toSafeDate(lend.date);
        if (lDate && lDate <= interval.end) {
          lent += lend.amount;

          const reps = lend.repayments || [];
          returned += reps
            .filter((r) => {
              const rDate = toSafeDate(r.date);
              return rDate !== null && rDate <= interval.end;
            })
            .reduce((sum, r) => sum + r.amount, 0);

          const lDue = toSafeDate(lend.returnDate) || lDate;
          const endCalc = lDue < interval.end ? lDue : interval.end;
          const durationInDays = differenceInDays(endCalc, lDate);
          if (durationInDays > 0) {
            const T = durationInDays / 365.25;
            const R = lend.interestRate || 0;
            const intVal =
              lend.interestType === "compound"
                ? lend.amount * Math.pow(1 + R / 100, T) - lend.amount
                : lend.amount * (R / 100) * T;
            interestEarned += intVal;
          }
        }
      });

      const outstandingLending = Math.max(0, lent + interestEarned - returned);

      // Assets portfolio value up to interval end
      const intervalAssetsValue = assets
        .filter((a) => {
          const d = toSafeDate(a.purchaseDate);
          return d && d <= interval.end;
        })
        .reduce((sum, a) => sum + a.currentValue, 0);

      // Gullak savings balance up to interval end
      const intervalGullakSavings = gullakTransactions
        .filter((gt) => {
          const d = toSafeDate(gt.date);
          return d && d <= interval.end && !gt.isDeleted;
        })
        .reduce((sum, gt) => {
          return gt.type === "deposit" ? sum + gt.amount : sum - gt.amount;
        }, 0);

      // Cumulative incomes and expenses up to interval end (for historical net liquid cash trend)
      const cumulativeIncome = incomes
        .filter((inc) => {
          const d = toSafeDate(inc.date);
          return d && d <= interval.end;
        })
        .reduce((sum, inc) => sum + inc.amount, 0);

      const cumulativeExpense = expenses
        .filter((exp) => {
          const d = toSafeDate(exp.date);
          return d && d <= interval.end;
        })
        .reduce((sum, exp) => sum + exp.amount, 0);

      const cumulativeCash = Math.max(0, cumulativeIncome - cumulativeExpense);

      // Compiled Net Worth
      const netWorth = cumulativeCash + intervalAssetsValue + Math.max(0, intervalGullakSavings) + outstandingLending - outstandingDebt;

      return {
        name: interval.name,
        income: intervalInc,
        expense: intervalExp,
        savings,
        borrowed,
        repaid,
        interest,
        outstandingDebt,
        lent,
        returned,
        interestEarned,
        outstandingLending,
        portfolio: intervalAssetsValue,
        gullakSavings: Math.max(0, intervalGullakSavings),
        netWorth,
      };
    });
  };

  const trendData = getTrendData();

  // Smart Financial Insights calculations
  const topCategoryItem = [...categoryChartData].sort((a, b) => b.value - a.value)[0];
  const topCategory = topCategoryItem ? `${topCategoryItem.name} (${formatCurrency(topCategoryItem.value)})` : "No data";

  const getHighestExpenseDay = () => {
    if (scopedExpenses.length === 0) return "No data";
    const dayTotals = scopedExpenses.reduce((acc, exp) => {
      const dayStr = formatSafeDate(exp.date, "yyyy-MM-dd", "");
      if (!dayStr) return acc;
      acc[dayStr] = roundAmount((acc[dayStr] || 0) + (Number(exp.amount) || 0));
      return acc;
    }, {} as Record<string, number>);

    const highestDay = Object.keys(dayTotals).sort((a, b) => dayTotals[b] - dayTotals[a])[0];
    if (!highestDay) return "No data";
    const [yy, mm, dd] = highestDay.split("-").map(Number);
    return `${format(new Date(yy, mm - 1, dd), "MMMM d, yyyy")} (${formatCurrency(dayTotals[highestDay])})`;
  };

  const getAverageDailyExpense = () => {
    if (scopedExpenses.length === 0) return 0;
    const dates = scopedExpenses
      .map((e) => formatSafeDate(e.date, "yyyy-MM-dd", ""))
      .filter(Boolean);
    const uniqueDaysCount = new Set(dates).size || 1;
    return roundAmount(totalExpense / uniqueDaysCount);
  };

  // Debt & Lending Aggregated Statistics using centralized calculators
  const activeDebtsCount = debts.filter((d) => d.status === "pending").length;
  const totalPrincipalBorrowed = sumAmounts(debts.map((d) => d.amount));
  const totalOutstandingDebt = sumAmounts(
    debts.filter((d) => d.status === "pending").map((d) => computeDebtDetails(d).outstandingBalance)
  );

  const activeLendsCount = lending.filter((l) => l.status === "pending").length;
  const totalPrincipalLent = sumAmounts(lending.map((l) => l.amount));
  const totalOutstandingLending = sumAmounts(
    lending.filter((l) => l.status === "pending").map((l) => computeLendDetails(l).outstandingBalance)
  );

  // Compiled Financial Health Score Calculations (deterministic, never fabricated)
  const dtiRatio = totalIncome > 0 ? totalOutstandingDebt / totalIncome : 0;
  const dtiPercent = Math.round(dtiRatio * 100);

  const savingsRateScore = totalIncome > 0 ? Math.min(40, Math.max(0, (savingsRate / 100) * 40)) : 0;
  const dtiScore =
    totalIncome > 0
      ? Math.max(0, 30 * (1 - Math.min(1, totalOutstandingDebt / totalIncome)))
      : totalOutstandingDebt === 0
      ? 30
      : 0;
  const uniqueAssetCategories = new Set(assets.map((a) => a.category)).size;
  const diversityScore = Math.min(30, uniqueAssetCategories * 10);

  const financialHealthScore = Math.min(
    100,
    Math.max(0, Math.round(savingsRateScore + dtiScore + diversityScore))
  );

  let healthStatus = "Moderate";
  let healthColor = "text-amber-500 bg-amber-500/10 border-amber-500/20";
  if (financialHealthScore >= 80) {
    healthStatus = "Excellent";
    healthColor = "text-emerald-500 bg-emerald-500/10 border-emerald-500/20";
  } else if (financialHealthScore >= 60) {
    healthStatus = "Good";
    healthColor = "text-sky-500 bg-sky-500/10 border-sky-500/20";
  } else if (financialHealthScore < 40) {
    healthStatus = "Needs Attention";
    healthColor = "text-red-500 bg-red-500/10 border-red-500/20";
  }

  return (
    <>
      <PageHeader
        title="Analytics"
        description={`Visualize expense trends, income correlations, and category distributions (${
          scopeMode === "current-month"
            ? currentMonth.label
            : scopeMode === "last-3-months"
            ? threeMonthBounds.label
            : "Lifetime"
        }).`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "current-month", label: currentMonth.label },
                { id: "last-3-months", label: "Last 3 Months" },
                { id: "lifetime", label: "Lifetime" },
              ] as const
            ).map((s) => (
              <Button
                key={s.id}
                size="xs"
                variant={scopeMode === s.id ? "default" : "outline"}
                onClick={() => setScopeMode(s.id)}
                className="rounded-xl text-xs h-8 px-3"
              >
                {s.label}
              </Button>
            ))}
            <ModuleExportButtons
              testIdPrefix="analytics"
              buildTable={() => ({
                title: "Analytics Summary",
                subtitle: "Category distribution & trend analysis",
                userName: profile?.fullName || user?.email || "Budgetly User",
                periodLabel:
                  scopeMode === "current-month"
                    ? currentMonth.label
                    : scopeMode === "last-3-months"
                    ? threeMonthBounds.label
                    : "Lifetime",
                summaryMetrics: [
                  { label: "Total Income", value: `${totalIncome}`, numericAmount: totalIncome },
                  { label: "Total Expenses", value: `${totalExpense}`, numericAmount: totalExpense },
                  { label: "Net Savings", value: `${totalSavings}`, numericAmount: totalSavings },
                  { label: "Savings Rate", value: `${savingsRate}%` },
                ],
                headers: ["Period", "Income (INR)", "Expense (INR)", "Savings (INR)", "Net Worth (INR)"],
                rows: trendData.map((t) => [t.name, t.income, t.expense, t.savings, t.netWorth]),
                filenamePrefix: "budgetly_analytics",
              })}
            />
          </div>
        }
      />

      {loading || !mounted ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Insights Overview Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 select-none">
            <Card className="glass-card border-border hover:border-violet-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Top Spender</span>
                <Award className="h-4 w-4 text-violet-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground truncate mt-1">
                  {topCategory}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Highest category spend</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-primary/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Highest Single Day</span>
                <TrendingDown className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground truncate mt-1">
                  {getHighestExpenseDay()}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Peak expense day</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-sky-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Daily Avg Spends</span>
                <Lightbulb className="h-4 w-4 text-sky-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground mt-1">
                  {formatCurrency(getAverageDailyExpense())}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Daily spending rate</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-emerald-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Savings Rate</span>
                <PiggyBank className="h-4 w-4 text-emerald-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-emerald-500 mt-1">
                  {savingsRate}%
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Percentage of income saved</span>
              </CardContent>
            </Card>
          </div>

          {/* Financial Health Score & DTI Widget */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 select-none">
            <Card className="glass-card border-border p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-bold">Financial Health Score</CardTitle>
                  <CardDescription className="text-xs">Based on savings rate, leverage, and asset diversification.</CardDescription>
                </div>
                <Badge className={`text-xs px-2.5 py-1 font-semibold border ${healthColor}`}>
                  {healthStatus}
                </Badge>
              </div>

              <div className="flex items-center gap-6 mt-4">
                {/* Visual circular representation */}
                <div className="relative h-20 w-20 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-border"
                      strokeWidth="3.5"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                    <path
                      className={cn(
                        financialHealthScore >= 80
                          ? "text-emerald-500"
                          : financialHealthScore >= 60
                          ? "text-sky-500"
                          : financialHealthScore >= 40
                          ? "text-amber-500"
                          : "text-red-500"
                      )}
                      strokeWidth="3.5"
                      strokeDasharray={`${financialHealthScore}, 100`}
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                  </svg>
                  <div className="absolute text-xl font-black text-foreground">{financialHealthScore}</div>
                </div>

                <div className="space-y-1.5 text-xs text-muted-foreground flex-1">
                  <div className="flex justify-between">
                    <span>Savings Habit:</span>
                    <span className="font-semibold text-foreground">{Math.round(savingsRateScore)} / 40 pts</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Debt Leverage:</span>
                    <span className="font-semibold text-foreground">{Math.round(dtiScore)} / 30 pts</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Asset Diversification:</span>
                    <span className="font-semibold text-foreground">{Math.round(diversityScore)} / 30 pts</span>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="glass-card border-border p-5 flex flex-col justify-between">
              <div>
                <CardTitle className="text-sm font-bold">Leverage & Debt-to-Income (DTI)</CardTitle>
                <CardDescription className="text-xs">Ratio of outstanding debts to total logged income lifetime.</CardDescription>
              </div>

              <div className="space-y-3.5 mt-4">
                <div className="flex justify-between items-baseline">
                  <span className="text-2xl font-black text-foreground">{dtiPercent}%</span>
                  <Badge variant="outline" className={cn(
                    "text-[10px] font-bold border",
                    dtiPercent < 35
                      ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/20"
                      : dtiPercent < 50
                      ? "text-amber-500 bg-amber-500/10 border-amber-500/20"
                      : "text-red-500 bg-red-500/10 border-red-500/20"
                  )}>
                    {dtiPercent < 35 ? "Healthy Leverage" : dtiPercent < 50 ? "Moderate Leverage" : "High Leverage"}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <Progress
                    value={Math.min(100, dtiPercent)}
                    className="h-2 bg-background/50"
                    indicatorClassName={cn(
                      dtiPercent < 35 ? "bg-emerald-500" : dtiPercent < 50 ? "bg-amber-500" : "bg-red-500"
                    )}
                  />
                  <div className="flex justify-between text-[9px] text-muted-foreground pt-0.5">
                    <span>0% (Optimal)</span>
                    <span>35% (Warning)</span>
                    <span>50%+ (Critical)</span>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* Upgraded Financial Trend Segment */}
          <Card className="glass-card border-border">
            <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-2">
              <div>
                <CardTitle className="text-sm font-bold">Financial Trend Explorer</CardTitle>
                <CardDescription className="text-xs">
                  Analyze dynamic income, expense, savings, debt, and lending flow patterns.
                </CardDescription>
              </div>

              {/* Timeframe selector triggers */}
              <Tabs
                value={timeframe}
                onValueChange={(val) => setTimeframe(val as any)}
                className="w-full sm:w-auto"
              >
                <TabsList className="grid grid-cols-3 w-[200px] h-8 p-0.5 bg-background/50 rounded-lg">
                  <TabsTrigger value="weekly" className="text-[10px] py-1 rounded-md">Weekly</TabsTrigger>
                  <TabsTrigger value="monthly" className="text-[10px] py-1 rounded-md">Monthly</TabsTrigger>
                  <TabsTrigger value="yearly" className="text-[10px] py-1 rounded-md">Yearly</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Category tabs selector */}
              <div className="flex flex-wrap gap-2 pb-2 border-b border-border/50">
                {([
                  "combined",
                  "income",
                  "expense",
                  "savings",
                  "net-worth",
                  "portfolio-growth",
                  "gullak-growth",
                  "debt",
                  "lending",
                ] as const).map((cat) => (
                  <Button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    variant={activeCategory === cat ? "default" : "outline"}
                    className="h-8 rounded-lg text-xs font-semibold px-3 capitalize"
                  >
                    {cat.replace("-", " ")}
                  </Button>
                ))}
              </div>

              {/* Chart container area */}
              <div className="relative w-full h-[320px]">
                {trendData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
                    No transaction data found for this interval
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={320}>
                    {activeCategory === "debt" ? (
                      <BarChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="borrowed" fill="#fb923c" name="Borrowed Principal" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="interest" fill="#ef4444" name="Interest Accrued" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="repaid" fill="#10b981" name="Repaid Amount" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="outstandingDebt" fill="#a855f7" name="Outstanding Balance" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    ) : activeCategory === "lending" ? (
                      <BarChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="lent" fill="#38bdf8" name="Principal Lent" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="interestEarned" fill="#f59e0b" name="Interest Earned" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="returned" fill="#10b981" name="Returns Received" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="outstandingLending" fill="#ec4899" name="Remaining Receivable" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    ) : activeCategory === "net-worth" ? (
                      <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <defs>
                          <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#a855f7" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Area type="monotone" dataKey="netWorth" stroke="#a855f7" fillOpacity={1} fill="url(#colorNet)" name="Net Worth" strokeWidth={2} />
                      </AreaChart>
                    ) : activeCategory === "portfolio-growth" ? (
                      <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <defs>
                          <linearGradient id="colorPort" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ec4899" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#ec4899" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Area type="monotone" dataKey="portfolio" stroke="#ec4899" fillOpacity={1} fill="url(#colorPort)" name="Portfolio Value" strokeWidth={2} />
                      </AreaChart>
                    ) : activeCategory === "gullak-growth" ? (
                      <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <defs>
                          <linearGradient id="colorGull" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#eab308" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#eab308" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Area type="monotone" dataKey="gullakSavings" stroke="#eab308" fillOpacity={1} fill="url(#colorGull)" name="Gullak Balance" strokeWidth={2} />
                      </AreaChart>
                    ) : (
                      <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                        <defs>
                          <linearGradient id="colorInc" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="colorExp" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ff5b8a" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#ff5b8a" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="colorSav" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />

                        {(activeCategory === "income" || activeCategory === "combined") && (
                          <Area type="monotone" dataKey="income" stroke="#10b981" fillOpacity={1} fill="url(#colorInc)" name="Income" strokeWidth={2} />
                        )}
                        {(activeCategory === "expense" || activeCategory === "combined") && (
                          <Area type="monotone" dataKey="expense" stroke="#ff5b8a" fillOpacity={1} fill="url(#colorExp)" name="Expense" strokeWidth={2} />
                        )}
                        {(activeCategory === "savings" || activeCategory === "combined") && (
                          <Area type="monotone" dataKey="savings" stroke="#06b6d4" fillOpacity={1} fill="url(#colorSav)" name="Savings" strokeWidth={2} />
                        )}
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                )}
              </div>

              {/* Aggregated HUD statistics beneath explorer */}
              {activeCategory === "debt" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Active Debts Count</span>
                    <div className="text-base font-bold text-foreground mt-1 flex items-center gap-1.5">
                      <ArrowRightLeft className="h-4 w-4 text-orange-400" /> {activeDebtsCount} Loans
                    </div>
                  </div>
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Total Borrowed Principal</span>
                    <div className="text-base font-bold text-foreground mt-1">{formatCurrency(totalPrincipalBorrowed)}</div>
                  </div>
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Outstanding Payable Balance</span>
                    <div className="text-base font-bold text-orange-400 mt-1">{formatCurrency(totalOutstandingDebt)}</div>
                  </div>
                </div>
              )}

              {activeCategory === "lending" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Active Lends Count</span>
                    <div className="text-base font-bold text-foreground mt-1 flex items-center gap-1.5">
                      <Handshake className="h-4 w-4 text-sky-400" /> {activeLendsCount} Debited
                    </div>
                  </div>
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Total Principal Lent</span>
                    <div className="text-base font-bold text-foreground mt-1">{formatCurrency(totalPrincipalLent)}</div>
                  </div>
                  <div className="p-3.5 bg-background/30 rounded-xl border border-border">
                    <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Outstanding Receivable returns</span>
                    <div className="text-base font-bold text-sky-400 mt-1">{formatCurrency(totalOutstandingLending)}</div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Charts Row 1: Pie and Bar charts for Category Dist */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Category Pie Chart */}
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Expense Categories</CardTitle>
                <CardDescription className="text-xs">Category distribution in percentages.</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {categoryChartData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
                    No expense data to display
                  </div>
                ) : (
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {categoryChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 10 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Category Bar Chart */}
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Category Volumes</CardTitle>
                <CardDescription className="text-xs">Spend volumes compared side by side.</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {categoryChartData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
                    No expense data to display
                  </div>
                ) : (
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={categoryChartData} margin={{ left: -10, right: 10, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                          {categoryChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
