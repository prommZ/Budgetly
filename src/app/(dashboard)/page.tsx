"use client";

import { useEffect, useState, Suspense } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, orderBy } from "@/lib/firebase/firestore";
import { formatCurrency, calculatePercentage, getGreeting } from "@/lib/utils";
import { toSafeDate, formatSafeDate, compareDatesDesc } from "@/lib/date-utils";
import { Expense, Income, Budget, Debt, Lend, Asset, GullakGoal, Transaction } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { CardSkeleton, ListSkeleton } from "@/components/shared/loading-skeleton";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { IncomeForm } from "@/components/income/income-form";
import { Button } from "@/components/ui/button";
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
  Coins,
  HeartPulse,
  Info,
  Lock,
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
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  // States
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [lends, setLends] = useState<Lend[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [gullakConfig, setGullakConfig] = useState<GullakGoal | null>(null);


  // Dialog Modals States
  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [incomeFormOpen, setIncomeFormOpen] = useState(false);

  // Load Real-time Data
  useEffect(() => {
    if (!user) return;

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => setExpenses(docs as Expense[]),
      [orderBy("date", "desc")]
    );

    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => setIncomes(docs as Income[]),
      [orderBy("date", "desc")]
    );

    const unsubBudgets = onSnapshotListener(
      user.uid,
      "budgets",
      (docs) => setBudgets(docs as Budget[]),
      [orderBy("createdAt", "desc")]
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



    // Give it a small timeout to load initial snapshots
    const timer = setTimeout(() => setLoading(false), 800);

    return () => {
      unsubExpenses();
      unsubIncomes();
      unsubBudgets();
      unsubDebts();
      unsubLends();
      unsubAssets();
      unsubGullak();
      clearTimeout(timer);
    };
  }, [user]);

  // Outstanding Debt calculations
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

  // Outstanding Lend calculations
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

  // Unified financial summaries
  const totalIncome = incomes.reduce((sum, item) => sum + item.amount, 0);
  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const totalSavings = Math.max(0, totalIncome - totalExpense);

  const outstandingDebt = debts
    .filter((d) => d.status === "pending")
    .reduce((sum, d) => sum + calculateDebtOutstanding(d), 0);

  const outstandingLend = lends
    .filter((l) => l.status === "pending")
    .reduce((sum, l) => sum + calculateLendOutstanding(l), 0);

  const portfolioValue = assets.reduce((sum, a) => sum + a.currentValue, 0);
  const gullakBalance = gullakConfig?.currentSavings || 0;

  // Net Worth = Cash (Savings) + Investments (Portfolio) + Gullak + Receivables (Lending) - Payables (Debts)
  const netWorth = totalSavings + portfolioValue + gullakBalance + outstandingLend - outstandingDebt;

  // Active budgets limit vs spent
  const totalBudgetLimit = budgets.reduce((sum, b) => sum + b.limit, 0);
  const totalBudgetSpent = budgets.reduce((sum, b) => sum + b.spent, 0);
  const budgetUsagePercent =
    totalBudgetLimit > 0 ? calculatePercentage(totalBudgetSpent, totalBudgetLimit) : 0;

  // Financial ratios & Health score
  const savingsRate = totalIncome > 0 ? (totalSavings / totalIncome) * 100 : 0;
  const debtToIncome = totalIncome > 0 ? (outstandingDebt / totalIncome) * 100 : 0;
  
  const averageMonthlyExpense = totalExpense / 12 || 1;
  const emergencyFundMonths = averageMonthlyExpense > 0 ? gullakBalance / averageMonthlyExpense : 0;

  // Savings score (max 35 pts), Debt score (max 35 pts), Emergency fund score (max 30 pts)
  const savingsScore = Math.min(35, (savingsRate / 30) * 35);
  const debtScore = Math.max(0, 35 - (debtToIncome / 50) * 35);
  const emergencyScore = Math.min(30, (emergencyFundMonths / 6) * 30);
  const healthScore = Math.min(100, Math.max(0, Math.round(savingsScore + debtScore + emergencyScore)));

  // Generate automated Smart Insights
  const getInsights = () => {
    const list: { type: "success" | "warning" | "danger" | "info"; text: string }[] = [];
    
    if (savingsRate < 20) {
      list.push({
        type: "warning",
        text: `Savings rate is low (${savingsRate.toFixed(1)}%). Aim to save at least 20% of your earnings.`,
      });
    } else {
      list.push({
        type: "success",
        text: `Excellent! Your savings rate is healthy at ${savingsRate.toFixed(1)}%.`,
      });
    }

    if (debtToIncome > 40) {
      list.push({
        type: "danger",
        text: `Critical: Debt outstanding represents ${debtToIncome.toFixed(1)}% of your income. Focus on clearing active loans.`,
      });
    }

    if (emergencyFundMonths < 3) {
      list.push({
        type: "warning",
        text: `Your Gullak emergency fund covers only ${emergencyFundMonths.toFixed(1)} months of expenses. Target 3-6 months.`,
      });
    } else {
      list.push({
        type: "success",
        text: `Nice! Emergency fund covers ${emergencyFundMonths.toFixed(1)} months of expenses.`,
      });
    }

    // High interest loan check
    const highIntDebt = debts.find((d) => d.status === "pending" && d.interestRate >= 12);
    if (highIntDebt) {
      list.push({
        type: "danger",
        text: `High-interest loan warning: "${highIntDebt.debtName}" has a rate of ${highIntDebt.interestRate}%. Pay this first.`,
      });
    }

    // Asset maturity check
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

    // Fallback if list is empty
    if (list.length === 0) {
      list.push({
        type: "info",
        text: "Financial ratios look great! Keep tracking your transactions regularly.",
      });
    }
    return list;
  };

  // Fetch upcoming payment reminders
  const getReminders = () => {
    const list: { name: string; date: Date; amount: number; type: "pay" | "receive" }[] = [];
    
    // Check debts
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

    // Check lends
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

  // Group last 6 months comparison for AreaChart
  const getMonthlyChartData = () => {
    const monthsMap: Record<string, { month: string; Income: number; Expenses: number }> = {};
    const now = new Date();
    
    // Initialize last 6 months
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = format(d, "MMM yy");
      monthsMap[key] = { month: key, Income: 0, Expenses: 0 };
    }

    incomes.forEach((inc) => {
      const d = toSafeDate(inc.date);
      if (!d) return;
      const key = format(d, "MMM yy");
      if (monthsMap[key]) {
        monthsMap[key].Income += inc.amount;
      }
    });

    expenses.forEach((exp) => {
      const d = toSafeDate(exp.date);
      if (!d) return;
      const key = format(d, "MMM yy");
      if (monthsMap[key]) {
        monthsMap[key].Expenses += exp.amount;
      }
    });

    return Object.values(monthsMap);
  };

  // Merge & sort recent transactions
  const recentTransactions: Transaction[] = [
    ...expenses.map((e) => ({
      id: e.id,
      type: "expense" as const,
      amount: e.amount,
      categoryOrSource: e.category,
      date: e.date,
      notes: e.notes,
    })),
    ...incomes.map((i) => ({
      id: i.id,
      type: "income" as const,
      amount: i.amount,
      categoryOrSource: i.source,
      date: i.date,
      notes: i.notes,
    })),
  ]
    .sort((a, b) => compareDatesDesc(a.date, b.date))
    .slice(0, 5);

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
        description="Budgetly Personal Finance Control Deck."
        action={
          <div className="flex gap-2 w-full sm:w-auto">
            <Button
              onClick={() => setExpenseFormOpen(true)}
              variant="outline"
              className="flex-1 sm:flex-initial rounded-xl border-border bg-card hover:bg-accent hover:text-accent-foreground shadow-sm"
            >
              <PlusCircle className="mr-2 h-4 w-4 text-primary" />
              Add Expense
            </Button>
            <Button
              onClick={() => setIncomeFormOpen(true)}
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
          {/* Card skeletons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <CardSkeleton key={idx} />
            ))}
          </div>
          {/* Widget skeletons */}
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
        <div className="space-y-6">
          {/* Summary Metric Cards (Budgetly V2 Command Deck) */}
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Net Worth */}
            <Card className="glass-card border-border hover:border-emerald-500/25 transition-all select-none col-span-2 sm:col-span-2 lg:col-span-2 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent">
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
                  Aggregate net liquidity & assets valuation
                </span>
              </CardContent>
            </Card>

            {/* Net Savings */}
            <Card className="glass-card border-border hover:border-violet-500/25 transition-all select-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Net Cash Savings
                </span>
                <div className="h-7 w-7 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center">
                  <PiggyBank className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-lg font-bold text-violet-500 tracking-tight">
                  {formatCurrency(totalSavings)}
                </div>
                <span className="text-[9px] text-muted-foreground mt-1.5 block">
                  Savings Rate: {savingsRate.toFixed(0)}% of income
                </span>
              </CardContent>
            </Card>

            {/* Portfolio Value */}
            <Card className="glass-card border-border hover:border-cyan-500/25 transition-all select-none" onClick={() => router.push("/portfolio")} style={{ cursor: "pointer" }}>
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
                  Total stocks, mutual funds, FDs, gold
                </span>
              </CardContent>
            </Card>

            {/* Savings Gullak Box */}
            <Card className="glass-card border-border hover:border-yellow-500/25 transition-all select-none" onClick={() => router.push("/gullak")} style={{ cursor: "pointer" }}>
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
                    "Available for emergency needs"
                  )}
                </span>
              </CardContent>
            </Card>

            {/* Active Lending */}
            <Card className="glass-card border-border hover:border-indigo-500/25 transition-all select-none" onClick={() => router.push("/lending")} style={{ cursor: "pointer" }}>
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
                  Capital lent yields returns
                </span>
              </CardContent>
            </Card>

            {/* Active Liabilities / Debts */}
            <Card className="glass-card border-border hover:border-red-500/25 transition-all select-none" onClick={() => router.push("/debts")} style={{ cursor: "pointer" }}>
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

            {/* Budget Usage */}
            <Card className="glass-card border-border hover:border-sky-500/25 transition-all select-none">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Active Budgets
                </span>
                <div className="h-7 w-7 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
                  <Target className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="text-lg font-bold text-sky-500 tracking-tight">
                  {budgetUsagePercent}% Spent
                </div>
                <Progress value={budgetUsagePercent} className="h-1 bg-sky-500/10" indicatorClassName={getBudgetStatusColor(budgetUsagePercent)} />
              </CardContent>
            </Card>
          </div>

          {/* Main Layout Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Cashflow Tracker area chart & Recent Transactions */}
            <div className="lg:col-span-2 space-y-6">
              
              {/* Cashflow Growth Trend Area Chart */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Cashflow Growth Trend</CardTitle>
                  <CardDescription className="text-xs">Monthly comparisons of income vs expenses.</CardDescription>
                </CardHeader>
                <CardContent className="h-[280px]">
                  <div className="relative w-full h-[280px]">
                    {mounted ? (
                      <ResponsiveContainer width="100%" height={280}>
                        <AreaChart data={getMonthlyChartData()} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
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
                          <Area type="monotone" dataKey="Income" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#incGrad)" />
                          <Area type="monotone" dataKey="Expenses" stroke="#ff5b8a" strokeWidth={2} fillOpacity={1} fill="url(#expGrad)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="w-full h-full bg-accent/10 rounded-lg animate-pulse" />
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Recent Transactions List */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-tight">Recent Transactions</h2>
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
                        No transactions recorded yet
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60">
                        {recentTransactions.map((tx) => (
                          <div
                            key={tx.id}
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
                                {formatSafeDate(tx.date, "hh:mm a")}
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

            {/* Right sidebar column: Financial Health, Reminders & Active Budgets */}
            <div className="space-y-6">
              
              {/* Financial Health Score Dial Widget */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Financial Health Score</CardTitle>
                    <HeartPulse className="h-4 w-4 text-primary" />
                  </div>
                  <CardDescription className="text-xs">Based on key savings and debt ratios.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Score visual dial */}
                  <div className="flex flex-col items-center justify-center py-2 relative">
                    <div className="text-3xl font-black text-primary tracking-tight">{healthScore}/100</div>
                    <span className="text-[10px] font-bold text-muted-foreground uppercase mt-1">
                      {healthScore >= 80 ? "🏆 Excellent" : healthScore >= 60 ? "👍 Good" : "⚠️ Needs Improvement"}
                    </span>
                  </div>

                  {/* Micro health parameters progress bars */}
                  <div className="space-y-2.5 pt-2 border-t border-border/50 text-[10px]">
                    <div className="space-y-1">
                      <div className="flex justify-between text-muted-foreground">
                        <span>Savings Rate (Target &gt; 20%)</span>
                        <span className="font-bold text-foreground">{savingsRate.toFixed(0)}%</span>
                      </div>
                      <Progress value={Math.min(100, (savingsRate / 30) * 100)} className="h-1 bg-background" indicatorClassName="bg-primary" />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-muted-foreground">
                        <span>Liabilities-to-Income (Target &lt; 30%)</span>
                        <span className="font-bold text-foreground">{debtToIncome.toFixed(0)}%</span>
                      </div>
                      <Progress value={Math.max(0, 100 - (debtToIncome / 50) * 100)} className="h-1 bg-background" indicatorClassName="bg-cyan-500" />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-muted-foreground">
                        <span>Emergency Fund (Target &gt; 3 Mo)</span>
                        <span className="font-bold text-foreground">{emergencyFundMonths.toFixed(1)} Months</span>
                      </div>
                      <Progress value={Math.min(100, (emergencyFundMonths / 6) * 100)} className="h-1 bg-background" indicatorClassName="bg-emerald-500" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Smart Automated Insights */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Smart Insights</CardTitle>
                  <CardDescription className="text-xs">AI-audited recommendations.</CardDescription>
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
                  <CardDescription className="text-xs">Debts due soon or lent returns collection.</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {getReminders().length === 0 ? (
                    <div className="text-center py-6 text-xs text-muted-foreground italic select-none">
                      No upcoming payments detected.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/60">
                      {getReminders().map((rem, idx) => (
                        <div key={idx} className="flex justify-between items-center p-3 text-[10px] hover:bg-accent/20">
                          <div>
                            <span className="font-bold text-foreground block">{rem.name}</span>
                            <span className="text-muted-foreground font-medium mt-0.5 block">
                              Due: {format(rem.date, "MMM dd, yyyy")}
                            </span>
                          </div>
                          <span className={`font-black ${rem.type === "pay" ? "text-primary" : "text-emerald-500"}`}>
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
