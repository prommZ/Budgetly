"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth-store";
import {
  getCollectionAmountSum,
  onSnapshotListener,
  orderBy,
  where,
} from "@/lib/firebase/firestore";
import { formatCurrency, getGreeting } from "@/lib/utils";
import {
  compareDatesDesc,
  formatSafeDate,
  getISTLastNMonthsBounds,
  isWithinISTBounds,
  toSafeDate,
} from "@/lib/date-utils";
import {
  buildMonthlyComparisonSeries,
  calculateBudgetSummary,
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
  calculatePeriodFinancialSummary,
} from "@/lib/financial-calculations";
import {
  calculateFinancialHealthScore,
  normalizeMonthlyBillCost,
  normalizeMonthlySubscriptionCost,
} from "@/lib/health-score";
import { calculateNetWorthBreakdown } from "@/lib/net-worth";
import { DEFAULT_ESSENTIAL_CATEGORIES } from "@/lib/constants";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import {
  Asset,
  BillReminder,
  Budget,
  Debt,
  FinancialSnapshot,
  GullakGoal,
  Income,
  Lend,
  ManualNetWorthItem,
  SavingsGoal,
  Subscription,
  Transaction,
  Wallet as WalletAccount,
  Expense,
} from "@/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/page-header";
import { CardSkeleton, ListSkeleton } from "@/components/shared/loading-skeleton";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { IncomeForm } from "@/components/income/income-form";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  PiggyBank,
  AlertTriangle,
  PlusCircle,
  ArrowRight,
  Target,
  Briefcase,
  Handshake,
  Activity,
  CalendarClock,
  CalendarDays,
  Coins,
  HeartPulse,
  Info,
  Lock,
  TrendingUp,
  TrendingDown,
  Percent,
  Wallet,
} from "lucide-react";
import { format, differenceInDays, addDays, addWeeks, addMonths, addYears } from "date-fns";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

function DashboardContent() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  // 6-month window for Cashflow Growth Trend & current-month slice
  const sixMonthBounds = useMemo(
    () => getISTLastNMonthsBounds(6, currentMonth.start),
    [currentMonth.start]
  );

  // States
  const [sixMonthExpenses, setSixMonthExpenses] = useState<Expense[]>([]);
  const [sixMonthIncomes, setSixMonthIncomes] = useState<Income[]>([]);
  const [currentMonthBudgets, setCurrentMonthBudgets] = useState<Budget[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [lends, setLends] = useState<Lend[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [gullakConfig, setGullakConfig] = useState<GullakGoal | null>(null);
  const [lifetimeCash, setLifetimeCash] = useState<number | null>(null);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [bills, setBills] = useState<BillReminder[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [manualNetWorthItems, setManualNetWorthItems] = useState<ManualNetWorthItem[]>([]);
  const [snapshots, setSnapshots] = useState<FinancialSnapshot[]>([]);
  const [healthModalOpen, setHealthModalOpen] = useState(false);

  // Dialog Modals States
  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [incomeFormOpen, setIncomeFormOpen] = useState(false);

  // Load Real-time Data (6-month window for transactions/chart, current month for budgets)
  useEffect(() => {
    if (!user) return;

    let expensesLoaded = false;
    let incomesLoaded = false;
    let budgetsLoaded = false;
    const maybeClearLoading = () => {
      if (expensesLoaded && incomesLoaded && budgetsLoaded) {
        setLoading(false);
      }
    };

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        setSixMonthExpenses(docs as Expense[]);
        expensesLoaded = true;
        maybeClearLoading();
      },
      [
        where("date", ">=", sixMonthBounds.startTimestamp),
        where("date", "<", sixMonthBounds.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => {
        setSixMonthIncomes(docs as Income[]);
        incomesLoaded = true;
        maybeClearLoading();
      },
      [
        where("date", ">=", sixMonthBounds.startTimestamp),
        where("date", "<", sixMonthBounds.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    const unsubBudgets = onSnapshotListener(
      user.uid,
      "budgets",
      (docs) => {
        const currentOnly = (docs as Budget[]).filter(
          (b) => b.month === currentMonth.monthKey
        );
        setCurrentMonthBudgets(currentOnly);
        budgetsLoaded = true;
        maybeClearLoading();
      },
      [where("month", "==", currentMonth.monthKey)]
    );

    const unsubDebts = onSnapshotListener(
      user.uid,
      "debts",
      (docs) => setDebts(docs as Debt[]),
      [orderBy("createdAt", "desc")]
    );

    const unsubLends = onSnapshotListener(
      user.uid,
      "lends",
      (docs) => setLends(docs as Lend[]),
      [orderBy("createdAt", "desc")]
    );

    const unsubAssets = onSnapshotListener(
      user.uid,
      "assets",
      (docs) => setAssets(docs as Asset[]),
      [orderBy("createdAt", "desc")]
    );

    const unsubGullak = onSnapshotListener(
      user.uid,
      "gullak_config",
      (docs) => {
        if (docs && docs.length > 0) {
          setGullakConfig(docs[0] as GullakGoal);
        }
      }
    );

    const unsubWallets = onSnapshotListener(user.uid, "wallets", (d) =>
      setWallets(d as WalletAccount[])
    );
    const unsubSubs = onSnapshotListener(user.uid, "subscriptions", (d) =>
      setSubscriptions(d as Subscription[])
    );
    const unsubBills = onSnapshotListener(user.uid, "bills", (d) =>
      setBills(d as BillReminder[])
    );
    const unsubGoals = onSnapshotListener(user.uid, "savings_goals", (d) =>
      setGoals(d as SavingsGoal[])
    );
    const unsubManualNW = onSnapshotListener(user.uid, "net_worth_items", (d) =>
      setManualNetWorthItems(d as ManualNetWorthItem[])
    );
    const unsubSnapshots = onSnapshotListener(user.uid, "financial_snapshots", (d) =>
      setSnapshots(d as FinancialSnapshot[])
    );

    const timer = setTimeout(() => setLoading(false), 4000);

    return () => {
      unsubExpenses();
      unsubIncomes();
      unsubBudgets();
      unsubDebts();
      unsubLends();
      unsubAssets();
      unsubGullak();
      unsubWallets();
      unsubSubs();
      unsubBills();
      unsubGoals();
      unsubManualNW();
      unsubSnapshots();
      clearTimeout(timer);
    };
  }, [user, sixMonthBounds, currentMonth.monthKey]);

  // Aggregate lifetime liquid cash for Net Worth without downloading all historical docs
  useEffect(() => {
    if (!user) return;
    let active = true;

    async function refreshLifetimeCash() {
      if (!user) return;
      const [incSum, expSum] = await Promise.all([
        getCollectionAmountSum(user.uid, "income"),
        getCollectionAmountSum(user.uid, "expenses"),
      ]);
      if (active && incSum !== null && expSum !== null) {
        setLifetimeCash(Math.max(0, incSum - expSum));
      }
    }

    refreshLifetimeCash();
    return () => {
      active = false;
    };
  }, [user, sixMonthExpenses.length, sixMonthIncomes.length]);

  // Strict current-month IST transactions
  const currentMonthExpenses = useMemo(
    () =>
      sixMonthExpenses.filter((e) =>
        isWithinISTBounds(e.date, currentMonth.start, currentMonth.endExclusive)
      ),
    [sixMonthExpenses, currentMonth]
  );

  const currentMonthIncomes = useMemo(
    () =>
      sixMonthIncomes.filter((i) =>
        isWithinISTBounds(i.date, currentMonth.start, currentMonth.endExclusive)
      ),
    [sixMonthIncomes, currentMonth]
  );

  // Current Month Financial Summary & Breakdowns
  const monthlySummary = useMemo(
    () =>
      calculatePeriodFinancialSummary(
        currentMonthExpenses,
        currentMonthIncomes,
        currentMonthBudgets,
        [currentMonth.monthKey]
      ),
    [currentMonthExpenses, currentMonthIncomes, currentMonthBudgets, currentMonth.monthKey]
  );

  const monthlyBudgetDetail = useMemo(
    () =>
      calculateBudgetSummary(
        currentMonthBudgets,
        currentMonthExpenses,
        [currentMonth.monthKey]
      ),
    [currentMonthBudgets, currentMonthExpenses, currentMonth.monthKey]
  );

  const expenseBreakdown = useMemo(
    () => calculateExpenseBreakdown(currentMonthExpenses),
    [currentMonthExpenses]
  );

  const incomeBreakdown = useMemo(
    () => calculateIncomeBreakdown(currentMonthIncomes),
    [currentMonthIncomes]
  );

  // Outstanding Debt calculations (lifetime balance sheet)
  const calculateDebtOutstanding = (d: Debt) => {
    const P = d.amount;
    const R = d.interestRate || 0;
    const startDate = toSafeDate(d.date);
    const endDate = toSafeDate(d.dueDate);
    const repaymentsList = d.repayments || [];
    const totalRepaid = repaymentsList.reduce((sum, r) => sum + r.amount, 0);
    if (!startDate || !endDate) {
      return Math.max(0, P - totalRepaid);
    }
    const durationInDays = differenceInDays(endDate, startDate);
    const T = Math.max(0.01, durationInDays / 365.25);
    const interest =
      d.interestType === "compound"
        ? P * Math.pow(1 + R / 100, T) - P
        : P * (R / 100) * T;
    const totalPayable = P + interest;
    return Math.max(0, totalPayable - totalRepaid);
  };

  // Outstanding Lend calculations (lifetime balance sheet)
  const calculateLendOutstanding = (l: Lend) => {
    const P = l.amount;
    const R = l.interestRate || 0;
    const startDate = toSafeDate(l.date);
    const endDate = toSafeDate(l.returnDate);
    const repaymentsList = l.repayments || [];
    const totalPaid = repaymentsList.reduce((sum, r) => sum + r.amount, 0);
    if (!startDate || !endDate) {
      return Math.max(0, P - totalPaid);
    }
    const durationInDays = differenceInDays(endDate, startDate);
    const T = Math.max(0.01, durationInDays / 365.25);
    const interest =
      l.interestType === "none"
        ? 0
        : l.interestType === "compound"
        ? P * Math.pow(1 + R / 100, T) - P
        : P * (R / 100) * T;
    const totalReturn = P + interest;
    return Math.max(0, totalReturn - totalPaid);
  };

  const outstandingDebt = debts
    .filter((d) => d.status === "pending")
    .reduce((sum, d) => sum + calculateDebtOutstanding(d), 0);

  const outstandingLend = lends
    .filter((l) => l.status === "pending")
    .reduce((sum, l) => sum + calculateLendOutstanding(l), 0);

  const portfolioValue = assets.reduce((sum, a) => sum + a.currentValue, 0);
  const gullakBalance = gullakConfig?.currentSavings || 0;

  // Fallback liquid cash from 6-month window if aggregate is offline
  const sixMonthCashFallback = Math.max(
    0,
    sixMonthIncomes.reduce((s, i) => s + i.amount, 0) -
      sixMonthExpenses.reduce((s, e) => s + e.amount, 0)
  );
  const liquidCashSavings = lifetimeCash ?? sixMonthCashFallback;

  const netWorthBreakdown = useMemo(
    () =>
      calculateNetWorthBreakdown({
        wallets,
        lifetimeCashFallback: liquidCashSavings,
        gullakBalance,
        goals,
        assets,
        debts,
        lends,
        manualItems: manualNetWorthItems,
      }),
    [wallets, liquidCashSavings, gullakBalance, goals, assets, debts, lends, manualNetWorthItems]
  );

  const netWorth = netWorthBreakdown.netWorth;

  const savingsRate = monthlySummary.savingsRate;
  const debtToIncome =
    monthlySummary.totalIncome > 0
      ? (outstandingDebt / (monthlySummary.totalIncome * 12)) * 100
      : 0;

  const essentialCategories = profile?.preferences?.essentialCategories || DEFAULT_ESSENTIAL_CATEGORIES;
  const essentialMonthlyBurn = useMemo(
    () =>
      currentMonthExpenses
        .filter((e) => essentialCategories.includes(e.category))
        .reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [currentMonthExpenses, essentialCategories]
  );

  const emergencyGoalReserve = useMemo(
    () =>
      goals
        .filter((g) => g.isEmergencyFund && !g.walletId)
        .reduce((s, g) => s + (Number(g.currentSavedAmount) || 0), 0),
    [goals]
  );

  const safetyNetTotal = gullakBalance + emergencyGoalReserve;
  const monthlyBurnBasis =
    essentialMonthlyBurn > 0
      ? essentialMonthlyBurn
      : monthlySummary.totalExpenses > 0
      ? monthlySummary.totalExpenses
      : 1;
  const emergencyFundMonths =
    essentialMonthlyBurn > 0 || monthlySummary.totalExpenses > 0
      ? safetyNetTotal / monthlyBurnBasis
      : safetyNetTotal > 0
      ? 6
      : 0;

  const previousSnapshotScore = useMemo(() => {
    const prior = snapshots
      .filter((s) => s.month < currentMonth.monthKey && typeof s.healthScore === "number")
      .sort((a, b) => a.month.localeCompare(b.month));
    return prior.length > 0 ? prior[prior.length - 1].healthScore ?? null : null;
  }, [snapshots, currentMonth.monthKey]);

  const healthReport = useMemo(() => {
    const budgetMap = new Map<string, number>();
    for (const row of monthlyBudgetDetail.rows) {
      budgetMap.set(row.category, row.spent);
    }
    return calculateFinancialHealthScore({
      monthlyIncome: monthlySummary.totalIncome,
      monthlyExpenses: monthlySummary.totalExpenses,
      outstandingDebt,
      liquidSafetyNet: safetyNetTotal,
      essentialMonthlyBurn,
      budgets: currentMonthBudgets,
      budgetUtilizedByCategory: budgetMap,
      monthlySubscriptionsCost: normalizeMonthlySubscriptionCost(subscriptions),
      monthlyBillsDueAmount: normalizeMonthlyBillCost(bills),
      goals,
      previousScore: previousSnapshotScore,
    });
  }, [
    monthlySummary,
    monthlyBudgetDetail.rows,
    outstandingDebt,
    safetyNetTotal,
    essentialMonthlyBurn,
    currentMonthBudgets,
    subscriptions,
    bills,
    goals,
    previousSnapshotScore,
  ]);

  const healthScore = healthReport.totalScore;

  // Generate automated Smart Insights
  const getInsights = () => {
    const list: { type: "success" | "warning" | "danger" | "info"; text: string }[] = [];

    if (monthlySummary.totalIncome === 0 && monthlySummary.totalExpenses === 0) {
      list.push({
        type: "info",
        text: `Fresh financial cycle started for ${currentMonth.label}. Log your first income or expense to track insights.`,
      });
    } else if (monthlySummary.totalIncome === 0 && monthlySummary.totalExpenses > 0) {
      list.push({
        type: "warning",
        text: `You have spent ${formatCurrency(monthlySummary.totalExpenses)} in ${currentMonth.label} with no income logged yet.`,
      });
    } else if (savingsRate < 20) {
      list.push({
        type: "warning",
        text: `${currentMonth.label} savings rate is ${savingsRate.toFixed(1)}%. Aim to save at least 20% of your monthly income.`,
      });
    } else {
      list.push({
        type: "success",
        text: `Great job! Your ${currentMonth.label} savings rate is healthy at ${savingsRate.toFixed(1)}%.`,
      });
    }

    if (currentMonthBudgets.length === 0) {
      list.push({
        type: "info",
        text: `No budgets allocated for ${currentMonth.label} yet. Set monthly category limits in Budgets.`,
      });
    } else if (monthlySummary.budgetUtilizationPercent >= 100) {
      list.push({
        type: "danger",
        text: `Your ${currentMonth.label} budget utilization has reached ${monthlySummary.budgetUtilizationPercent}%.`,
      });
    }

    if (debtToIncome > 40) {
      list.push({
        type: "danger",
        text: `Critical: Debt outstanding represents ${debtToIncome.toFixed(1)}% of annualized income. Focus on clearing active loans.`,
      });
    }

    if (emergencyFundMonths < 3) {
      list.push({
        type: "warning",
        text: `Your Gullak emergency fund covers ${emergencyFundMonths.toFixed(1)} months of current spending. Target 3–6 months.`,
      });
    } else {
      list.push({
        type: "success",
        text: `Strong safety net: Gullak covers ${emergencyFundMonths.toFixed(1)} months of expenses.`,
      });
    }

    const highIntDebt = debts.find((d) => d.status === "pending" && d.interestRate >= 12);
    if (highIntDebt) {
      list.push({
        type: "danger",
        text: `High-interest loan warning: "${highIntDebt.debtName}" has a rate of ${highIntDebt.interestRate}%. Pay this first.`,
      });
    }

    const now = new Date();
    const maturingAsset = assets.find((a) => {
      const matDate = toSafeDate(a.maturityDate);
      if (!matDate) return false;
      const days = differenceInDays(matDate, now);
      return days >= 0 && days <= 30;
    });
    if (maturingAsset) {
      list.push({
        type: "info",
        text: `Asset "${maturingAsset.assetName}" is maturing within 30 days! Plan your reinvestment.`,
      });
    }

    return list;
  };

  // Upcoming payment reminders
  const getReminders = () => {
    const list: { name: string; date: Date; amount: number; type: "pay" | "receive" }[] = [];

    debts.forEach((d) => {
      if (d.status !== "pending") return;
      const calc = calculateDebtOutstanding(d);
      if (calc <= 0) return;

      const startDate = toSafeDate(d.date);
      if (!startDate) return;
      const repaymentsList = d.repayments || [];
      let nextPaymentDate = startDate;
      if (repaymentsList.length > 0) {
        const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
        if (lastRepayDate) nextPaymentDate = lastRepayDate;
      }
      if (d.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
      else if (d.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
      else if (d.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
      else if (d.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
      else if (d.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);

      list.push({
        name: `Pay ${d.personName} (${d.debtName})`,
        date: nextPaymentDate,
        amount: d.amount / 12,
        type: "pay",
      });
    });

    lends.forEach((l) => {
      if (l.status !== "pending") return;
      const calc = calculateLendOutstanding(l);
      if (calc <= 0) return;

      const startDate = toSafeDate(l.date);
      if (!startDate) return;
      const repaymentsList = l.repayments || [];
      let nextPaymentDate = startDate;
      if (repaymentsList.length > 0) {
        const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
        if (lastRepayDate) nextPaymentDate = lastRepayDate;
      }
      if (l.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
      else if (l.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
      else if (l.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
      else if (l.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
      else if (l.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);

      list.push({
        name: `Collect from ${l.personName} (${l.lendName})`,
        date: nextPaymentDate,
        amount: l.amount / 12,
        type: "receive",
      });
    });

    return list.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 4);
  };

  // 6-Month Cashflow Growth Trend (actual transaction data across the 6-month window)
  const monthlyChartData = useMemo(
    () =>
      buildMonthlyComparisonSeries(
        sixMonthBounds.monthKeys,
        sixMonthExpenses,
        sixMonthIncomes,
        currentMonthBudgets,
        true
      ),
    [sixMonthBounds.monthKeys, sixMonthExpenses, sixMonthIncomes, currentMonthBudgets]
  );

  // Merge & sort current month's recent transactions (never show old months here)
  const recentTransactions: Transaction[] = useMemo(
    () =>
      [
        ...currentMonthExpenses.map((e) => ({
          id: e.id,
          type: "expense" as const,
          amount: e.amount,
          categoryOrSource: e.category,
          date: e.date,
          notes: e.notes,
        })),
        ...currentMonthIncomes.map((i) => ({
          id: i.id,
          type: "income" as const,
          amount: i.amount,
          categoryOrSource: i.source,
          date: i.date,
          notes: i.notes,
        })),
      ]
        .sort((a, b) => compareDatesDesc(a.date, b.date))
        .slice(0, 5),
    [currentMonthExpenses, currentMonthIncomes]
  );

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "food":
        return "🍕";
      case "rent":
        return "🏠";
      case "travel":
        return "✈️";
      case "medical":
        return "🏥";
      case "shopping":
        return "🛍️";
      case "education":
        return "📚";
      case "utilities":
        return "⚡";
      case "entertainment":
        return "🎬";
      default:
        return "📦";
    }
  };

  const getSourceIcon = (source: string) => {
    switch (source) {
      case "salary":
        return "💼";
      case "freelancing":
        return "💻";
      case "business":
        return "🏢";
      case "scholarship":
        return "🎓";
      default:
        return "💰";
    }
  };

  const getBudgetStatusColor = (percent: number) => {
    if (percent >= 100) return "bg-red-500";
    if (percent >= 90) return "bg-orange-500";
    if (percent >= 80) return "bg-yellow-500";
    return "bg-emerald-500";
  };

  const getGreetingName = () => {
    if (profile) {
      if (profile.fullName && profile.fullName.trim() !== "") {
        return profile.fullName;
      }
      if (profile.username && profile.username.trim() !== "") {
        return profile.username;
      }
      const constructedName = `${profile.firstName || ""} ${profile.lastName || ""}`.trim();
      if (constructedName) return constructedName;
    }
    return user?.email || "there";
  };

  const isDashboardLoading = loading || authLoading;

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title={`${getGreeting()}, ${getGreetingName()}`}
        description={`Budgetly Control Deck • Active Cycle: ${currentMonth.label}`}
        action={
          <div className="flex flex-wrap gap-2 w-full sm:w-auto items-center">
            <Badge
              variant="outline"
              data-testid="dashboard-active-month"
              className="rounded-xl px-3 py-1.5 text-xs font-semibold border-primary/25 bg-primary/10 text-primary flex items-center gap-1.5"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              {currentMonth.label}
            </Badge>
            <ModuleExportButtons
              testIdPrefix="dashboard"
              buildTable={() => ({
                title: "Dashboard Executive Snapshot",
                subtitle: `Active Month (${currentMonth.label}) & Balance Sheet`,
                userName: getGreetingName(),
                periodLabel: currentMonth.label,
                summaryMetrics: [
                  { label: "Monthly Income", value: `${monthlySummary.totalIncome}`, numericAmount: monthlySummary.totalIncome },
                  { label: "Monthly Expenses", value: `${monthlySummary.totalExpenses}`, numericAmount: monthlySummary.totalExpenses },
                  { label: "Monthly Net Savings", value: `${monthlySummary.netSavings}`, numericAmount: monthlySummary.netSavings },
                  { label: "Net Worth", value: `${netWorth}`, numericAmount: netWorth },
                  { label: "Health Score", value: `${healthScore}/100 (${healthReport.grade})` },
                ],
                headers: ["Metric", "Value (INR)"],
                rows: [
                  ["Monthly Income", monthlySummary.totalIncome],
                  ["Monthly Expenses", monthlySummary.totalExpenses],
                  ["Monthly Net Savings", monthlySummary.netSavings],
                  ["Budget Allocated", monthlySummary.budgetAllocated],
                  ["Budget Utilized", monthlySummary.budgetUtilized],
                  ["Investment Portfolio", portfolioValue],
                  ["Gullak Balance", gullakBalance],
                  ["Outstanding Debt", outstandingDebt],
                  ["Active Lending", outstandingLend],
                  ["Net Worth", netWorth],
                ],
                filenamePrefix: "budgetly_dashboard",
              })}
            />
            <Button
              onClick={() => setExpenseFormOpen(true)}
              variant="outline"
              data-testid="dashboard-add-expense-btn"
              className="flex-1 sm:flex-initial rounded-xl border-border bg-card hover:bg-accent hover:text-accent-foreground shadow-sm"
            >
              <PlusCircle className="mr-2 h-4 w-4 text-primary" />
              Add Expense
            </Button>
            <Button
              onClick={() => setIncomeFormOpen(true)}
              data-testid="dashboard-add-income-btn"
              className="flex-1 sm:flex-initial rounded-xl bg-primary text-white hover:bg-primary/95 shadow-sm"
            >
              <PlusCircle className="mr-2 h-4 w-4" />
              Add Income
            </Button>
          </div>
        }
      />

      {isDashboardLoading ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <CardSkeleton key={idx} />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="h-6 w-32 bg-muted rounded animate-pulse" />
              <ListSkeleton rows={5} />
            </div>
            <div className="space-y-4">
              <div className="h-6 w-32 bg-muted rounded animate-pulse" />
              <ListSkeleton rows={3} />
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-8">
          {/* SECTION 1: CURRENT MONTH FINANCIAL CYCLE */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Monthly Overview — {currentMonth.label}
                </h2>
              </div>
              <Link
                href="/reports"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                View Past Months in Reports <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              {/* Total Monthly Income */}
              <Card
                className="glass-card border-border hover:border-emerald-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/income")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Monthly Income
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div data-testid="kpi-monthly-income" className="text-lg font-bold text-emerald-500 tracking-tight">
                    {formatCurrency(monthlySummary.totalIncome)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    {currentMonthIncomes.length} inflows in {currentMonth.label}
                  </span>
                </CardContent>
              </Card>

              {/* Total Monthly Expenses */}
              <Card
                className="glass-card border-border hover:border-primary/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/expenses")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Monthly Expenses
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <TrendingDown className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div data-testid="kpi-monthly-expenses" className="text-lg font-bold text-primary tracking-tight">
                    {formatCurrency(monthlySummary.totalExpenses)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    {currentMonthExpenses.length} outflows in {currentMonth.label}
                  </span>
                </CardContent>
              </Card>

              {/* Monthly Net Savings */}
              <Card className="glass-card border-border hover:border-violet-500/25 transition-all select-none">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Monthly Net Savings
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center">
                    <PiggyBank className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className={`text-lg font-bold tracking-tight ${
                      monthlySummary.netSavings >= 0 ? "text-violet-500" : "text-destructive"
                    }`}
                  >
                    {formatCurrency(monthlySummary.netSavings)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    Income minus Expenses
                  </span>
                </CardContent>
              </Card>

              {/* Monthly Savings Rate */}
              <Card className="glass-card border-border hover:border-cyan-500/25 transition-all select-none">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Savings Rate
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
                    <Percent className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-cyan-500 tracking-tight">
                    {monthlySummary.savingsRate.toFixed(1)}%
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    {monthlySummary.totalIncome > 0
                      ? "Share of monthly income saved"
                      : "No income logged this month"}
                  </span>
                </CardContent>
              </Card>

              {/* Current Month Budget */}
              <Card
                className="glass-card border-border hover:border-sky-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/budgets")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Month Budget
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
                    <Wallet className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-sky-500 tracking-tight">
                    {formatCurrency(monthlySummary.budgetAllocated)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    {currentMonthBudgets.length > 0
                      ? `${currentMonthBudgets.length} active category limits`
                      : `No budget allocated`}
                  </span>
                </CardContent>
              </Card>

              {/* Monthly Budget Utilization */}
              <Card
                className="glass-card border-border hover:border-sky-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/budgets")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Budget Utilization
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
                    <Target className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="text-lg font-bold text-sky-500 tracking-tight">
                    {currentMonthBudgets.length > 0
                      ? `${monthlySummary.budgetUtilizationPercent}% Used`
                      : "0% Used"}
                  </div>
                  <Progress
                    value={Math.min(100, monthlySummary.budgetUtilizationPercent)}
                    className="h-1 bg-sky-500/10"
                    indicatorClassName={getBudgetStatusColor(monthlySummary.budgetUtilizationPercent)}
                  />
                  <span className="text-[9px] text-muted-foreground block">
                    {currentMonthBudgets.length > 0
                      ? `${formatCurrency(monthlyBudgetDetail.utilized)} of ${formatCurrency(
                          monthlyBudgetDetail.allocated
                        )}`
                      : "Start fresh in Budgets"}
                  </span>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* SECTION 2: LIFETIME & BALANCE SHEET METRICS */}
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Lifetime Balance Sheet & Net Worth
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              {/* Net Worth */}
              <Card className="glass-card border-border hover:border-emerald-500/25 transition-all select-none col-span-2 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Net Worth (Assets - Liabilities)
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Activity className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black text-emerald-500 tracking-tight">
                    {formatCurrency(netWorth)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    Lifetime cash + portfolio + Gullak + receivables - debts
                  </span>
                </CardContent>
              </Card>

              {/* Portfolio Value */}
              <Card
                className="glass-card border-border hover:border-cyan-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/portfolio")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Investment Assets
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
                    <Briefcase className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-cyan-500 tracking-tight">
                    {formatCurrency(portfolioValue)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    Total stocks, funds, FDs, gold
                  </span>
                </CardContent>
              </Card>

              {/* Savings Gullak Box */}
              <Card
                className="glass-card border-border hover:border-yellow-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/gullak")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Gullak Balance
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-yellow-500/10 text-yellow-500 flex items-center justify-center">
                    <Coins className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-yellow-500 tracking-tight">
                    {formatCurrency(gullakBalance)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block flex items-center gap-1">
                    {(() => {
                      const lockedUntilDate = toSafeDate(gullakConfig?.lockedUntil);
                      return lockedUntilDate && differenceInDays(lockedUntilDate, new Date()) > 0;
                    })() ? (
                      <>
                        <Lock className="h-3 w-3 text-red-500 shrink-0" />
                        Locked Pot
                      </>
                    ) : (
                      "Available emergency savings"
                    )}
                  </span>
                </CardContent>
              </Card>

              {/* Active Lending */}
              <Card
                className="glass-card border-border hover:border-indigo-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/lending")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Active Lending
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                    <Handshake className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-indigo-500 tracking-tight">
                    {formatCurrency(outstandingLend)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    Outstanding lent receivables
                  </span>
                </CardContent>
              </Card>

              {/* Active Liabilities / Debts */}
              <Card
                className="glass-card border-border hover:border-red-500/25 transition-all select-none cursor-pointer"
                onClick={() => router.push("/debts")}
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Active Debts
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-lg font-bold text-primary tracking-tight">
                    {formatCurrency(outstandingDebt)}
                  </div>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">
                    Outstanding liabilities payable
                  </span>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Main Layout Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 columns: Cashflow Trend, Category Breakdowns & Recent Transactions */}
            <div className="lg:col-span-2 space-y-6">
              {/* Cashflow Growth Trend Area Chart */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Monthly Cashflow Growth Trend</CardTitle>
                  <CardDescription className="text-xs">
                    6-month comparison of actual income vs expenses ({sixMonthBounds.label}).
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[280px]">
                  <div className="relative w-full h-[280px]">
                    {mounted ? (
                      <ResponsiveContainer width="100%" height={280}>
                        <AreaChart
                          data={monthlyChartData}
                          margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ff5b8a" stopOpacity={0.2} />
                              <stop offset="95%" stopColor="#ff5b8a" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                          <XAxis dataKey="month" tick={{ fontSize: 9 }} />
                          <YAxis tick={{ fontSize: 9 }} />
                          <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Area
                            type="monotone"
                            dataKey="Income"
                            stroke="#10b981"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#incGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="Expenses"
                            stroke="#ff5b8a"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#expGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="w-full h-full bg-accent/10 rounded-lg animate-pulse" />
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Category-wise Expenses & Category-wise Income for Current Month */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Category-wise Expenses */}
                <Card className="glass-card border-border">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-sm">Category-wise Expenses</CardTitle>
                      <CardDescription className="text-xs">{currentMonth.label}</CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-primary text-xs"
                      onClick={() => router.push("/expenses")}
                    >
                      Details
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {expenseBreakdown.byCategory.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-6 text-center">
                        No expenses recorded for {currentMonth.label} yet.
                      </p>
                    ) : (
                      expenseBreakdown.byCategory.slice(0, 5).map((item) => (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-medium">
                              <span>{item.icon}</span>
                              {item.label}
                            </span>
                            <span className="font-bold text-foreground">
                              {formatCurrency(item.amount)}{" "}
                              <span className="text-[10px] font-normal text-muted-foreground">
                                ({item.percentage}%)
                              </span>
                            </span>
                          </div>
                          <Progress value={item.percentage} className="h-1.5 bg-muted" />
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Category-wise Income */}
                <Card className="glass-card border-border">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-sm">Category-wise Income</CardTitle>
                      <CardDescription className="text-xs">{currentMonth.label}</CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-emerald-500 text-xs"
                      onClick={() => router.push("/income")}
                    >
                      Details
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {incomeBreakdown.bySource.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-6 text-center">
                        No income recorded for {currentMonth.label} yet.
                      </p>
                    ) : (
                      incomeBreakdown.bySource.map((item) => (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-medium">
                              <span>{item.icon}</span>
                              {item.label}
                            </span>
                            <span className="font-bold text-emerald-500">
                              +{formatCurrency(item.amount)}{" "}
                              <span className="text-[10px] font-normal text-muted-foreground">
                                ({item.percentage}%)
                              </span>
                            </span>
                          </div>
                          <Progress
                            value={item.percentage}
                            className="h-1.5 bg-muted"
                            indicatorClassName="bg-emerald-500"
                          />
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Recent Transactions List (Current Month Only) */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-tight">
                    Recent Transactions ({currentMonth.label})
                  </h2>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-lg text-primary hover:text-primary/95 text-xs font-semibold"
                    onClick={() => router.push("/expenses")}
                  >
                    View All <ArrowRight className="ml-1 h-3 w-3" />
                  </Button>
                </div>

                <Card className="glass-card border-border">
                  <CardContent className="p-0">
                    {recentTransactions.length === 0 ? (
                      <div className="text-center py-12 text-sm text-muted-foreground select-none">
                        No transactions recorded for {currentMonth.label} yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60">
                        {recentTransactions.map((tx) => (
                          <div
                            key={`${tx.type}-${tx.id}`}
                            className="flex items-center justify-between p-3.5 transition-all hover:bg-accent/40"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center select-none text-base shadow-sm">
                                {tx.type === "expense"
                                  ? getCategoryIcon(tx.categoryOrSource)
                                  : getSourceIcon(tx.categoryOrSource)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold capitalize text-foreground truncate">
                                  {tx.categoryOrSource}
                                </p>
                                <p className="text-[10px] text-muted-foreground truncate leading-relaxed">
                                  {tx.notes || formatSafeDate(tx.date, "MMM dd, yyyy")}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span
                                className={`text-xs font-bold tracking-tight select-none ${
                                  tx.type === "income" ? "text-emerald-500" : "text-primary"
                                }`}
                              >
                                {tx.type === "income" ? "+" : "-"}
                                {formatCurrency(tx.amount)}
                              </span>
                              <span className="text-[9px] text-muted-foreground select-none">
                                {formatSafeDate(tx.date, "MMM dd, hh:mm a")}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Right sidebar column: Financial Health, Insights & Upcoming Reminders */}
            <div className="space-y-6">
              {/* Financial Health Score Dial Widget */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Financial Health Score</CardTitle>
                    <HeartPulse className="h-4 w-4 text-primary" />
                  </div>
                  <CardDescription className="text-xs">
                    6-factor deterministic wellness metric for {currentMonth.label}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-col items-center justify-center py-2 relative">
                    <div className="text-3xl font-black text-primary tracking-tight">
                      {healthScore}/100
                    </div>
                    <span className="text-[10px] font-bold text-muted-foreground uppercase mt-1">
                      {healthReport.grade}
                      {healthReport.scoreDelta !== null && (
                        <span className="ml-1.5 text-foreground">
                          ({healthReport.scoreDelta >= 0 ? "+" : ""}
                          {healthReport.scoreDelta} vs prev)
                        </span>
                      )}
                    </span>
                  </div>

                  {healthReport.hasInsufficientData && (
                    <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-500">
                      Limited data for {currentMonth.label}; add income & budgets for higher accuracy.
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-border/50 text-[10px]">
                    {healthReport.factors.slice(0, 4).map((f) => (
                      <div key={f.key} className="space-y-1">
                        <div className="flex justify-between text-muted-foreground">
                          <span>{f.label} ({f.weightLabel})</span>
                          <span className="font-bold text-foreground">
                            {f.score}/{f.maxScore}
                          </span>
                        </div>
                        <Progress
                          value={(f.score / f.maxScore) * 100}
                          className="h-1 bg-background"
                          indicatorClassName={
                            f.status === "strong"
                              ? "bg-emerald-500"
                              : f.status === "moderate"
                              ? "bg-amber-500"
                              : "bg-primary"
                          }
                        />
                      </div>
                    ))}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setHealthModalOpen(true)}
                    className="w-full rounded-xl text-xs h-8"
                  >
                    View 6-Factor Breakdown & Tips
                  </Button>
                  <p className="text-[9px] text-muted-foreground leading-tight">
                    Informational wellness score only — not a formal credit score.
                  </p>
                </CardContent>
              </Card>

              {/* Smart Automated Insights */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Smart Insights</CardTitle>
                  <CardDescription className="text-xs">
                    Recommendations for {currentMonth.label}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1 no-scrollbar">
                  {getInsights().map((insight, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl border text-[10px] font-medium leading-relaxed flex items-start gap-2 ${
                        insight.type === "success"
                          ? "bg-emerald-500/5 text-emerald-400 border-emerald-500/10"
                          : insight.type === "warning"
                          ? "bg-yellow-500/5 text-yellow-400 border-yellow-500/10"
                          : insight.type === "danger"
                          ? "bg-red-500/5 text-red-400 border-red-500/10"
                          : "bg-primary/5 text-primary border-primary/10"
                      }`}
                    >
                      <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{insight.text}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Upcoming Payment Reminders ledger */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Upcoming Payments</CardTitle>
                    <CalendarClock className="h-4 w-4 text-primary" />
                  </div>
                  <CardDescription className="text-xs">
                    Debts due soon or lent returns collection.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {getReminders().length === 0 ? (
                    <div className="text-center py-6 text-xs text-muted-foreground italic select-none">
                      No upcoming payments detected.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/60">
                      {getReminders().map((rem, idx) => (
                        <div
                          key={idx}
                          className="flex justify-between items-center p-3 text-[10px] hover:bg-accent/20"
                        >
                          <div>
                            <span className="font-bold text-foreground block">{rem.name}</span>
                            <span className="text-muted-foreground font-medium mt-0.5 block">
                              Due: {format(rem.date, "MMM dd, yyyy")}
                            </span>
                          </div>
                          <span
                            className={`font-black ${
                              rem.type === "pay" ? "text-primary" : "text-emerald-500"
                            }`}
                          >
                            {formatCurrency(rem.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* Metric Add Dialog Forms */}
      <ExpenseForm open={expenseFormOpen} onOpenChange={setExpenseFormOpen} />
      <IncomeForm open={incomeFormOpen} onOpenChange={setIncomeFormOpen} />

      {/* Transparent Financial Health Score Breakdown Modal */}
      <Dialog open={healthModalOpen} onOpenChange={setHealthModalOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[85vh] overflow-y-auto premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 text-primary" />
              Financial Health Score — {healthReport.totalScore}/100 ({healthReport.grade})
            </DialogTitle>
            <DialogDescription className="text-xs">
              {healthReport.disclaimer}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {healthReport.insufficientDataWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-500 space-y-1">
                {healthReport.insufficientDataWarnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            )}
            {healthReport.factors.map((f) => (
              <div key={f.key} className="p-3 rounded-xl border border-border bg-card/50 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>
                    {f.label} <span className="text-muted-foreground font-normal">({f.weightLabel})</span>
                  </span>
                  <span className="text-primary">
                    {f.score} / {f.maxScore} • {f.metricText}
                  </span>
                </div>
                <Progress value={(f.score / f.maxScore) * 100} className="h-1.5" />
                <p className="text-[11px] text-muted-foreground">{f.explanation}</p>
                <p className="text-[11px] text-emerald-500 font-medium">Tip: {f.suggestion}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <DashboardContent />
    </Suspense>
  );
}
