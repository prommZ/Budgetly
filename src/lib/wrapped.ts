import {
  Asset,
  Budget,
  Expense,
  FinancialSnapshot,
  Income,
  SavingsGoal,
  Subscription,
} from "@/types";
import {
  formatMonthKeyLabel,
  getISTMonthKeyFromDate,
  toSafeDate,
} from "./date-utils";
import { calculateBudgetSummary, calculateExpenseBreakdown } from "./financial-calculations";
import { normalizeMonthlySubscriptionCost } from "./health-score";
import { roundAmount } from "./money";

export interface YearlyWrappedSummary {
  year: number;
  hasData: boolean;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  savingsRate: number;
  highestSpendingMonth: { monthKey: string; label: string; amount: number } | null;
  lowestSpendingMonth: { monthKey: string; label: string; amount: number } | null;
  biggestCategory: { label: string; icon: string; amount: number; percentage: number } | null;
  topCategories: { key: string; label: string; icon: string; amount: number; percentage: number }[];
  largestTransactions: { id: string; label: string; amount: number; dateStr: string }[];
  investmentGain: number;
  portfolioCurrentValue: number;
  netWorthChange: number | null;
  budgetUtilizationPercent: number;
  budgetsAllocated: number;
  goalsCompletedInYear: number;
  annualSubscriptionEstimate: number;
  yoyComparison: {
    prevYear: number;
    prevIncome: number;
    prevExpenses: number;
    incomeDeltaPct: number | null;
    expenseDeltaPct: number | null;
  } | null;
  monthlySeries: { month: string; Income: number; Expenses: number; Savings: number }[];
}

export function buildYearlyWrappedSummary(params: {
  year: number;
  expenses: Expense[];
  incomes: Income[];
  budgets: Budget[];
  assets: Asset[];
  goals: SavingsGoal[];
  subscriptions: Subscription[];
  snapshots: FinancialSnapshot[];
}): YearlyWrappedSummary {
  const { year } = params;
  const yearPrefix = `${year}-`;
  const prevYear = year - 1;
  const prevPrefix = `${prevYear}-`;

  const yearExpenses = params.expenses.filter((e) =>
    (getISTMonthKeyFromDate(e.date) || "").startsWith(yearPrefix)
  );
  const yearIncomes = params.incomes.filter((i) =>
    (getISTMonthKeyFromDate(i.date) || "").startsWith(yearPrefix)
  );

  const prevExpenses = params.expenses.filter((e) =>
    (getISTMonthKeyFromDate(e.date) || "").startsWith(prevPrefix)
  );
  const prevIncomes = params.incomes.filter((i) =>
    (getISTMonthKeyFromDate(i.date) || "").startsWith(prevPrefix)
  );

  const totalIncome = roundAmount(yearIncomes.reduce((s, i) => s + (Number(i.amount) || 0), 0));
  const totalExpenses = roundAmount(yearExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const totalSavings = roundAmount(totalIncome - totalExpenses);
  const savingsRate =
    totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 1000) / 10 : 0;

  const monthKeys = Array.from({ length: 12 }, (_, idx) => `${year}-${String(idx + 1).padStart(2, "0")}`);
  const expByMonth = new Map<string, number>();
  const incByMonth = new Map<string, number>();
  yearExpenses.forEach((e) => {
    const mk = getISTMonthKeyFromDate(e.date);
    if (mk) expByMonth.set(mk, (expByMonth.get(mk) || 0) + (Number(e.amount) || 0));
  });
  yearIncomes.forEach((i) => {
    const mk = getISTMonthKeyFromDate(i.date);
    if (mk) incByMonth.set(mk, (incByMonth.get(mk) || 0) + (Number(i.amount) || 0));
  });

  const activeSpendMonths = Array.from(expByMonth.entries())
    .map(([mk, amt]) => ({ monthKey: mk, label: formatMonthKeyLabel(mk), amount: roundAmount(amt) }))
    .sort((a, b) => b.amount - a.amount);

  const highestSpendingMonth = activeSpendMonths[0] || null;
  const lowestSpendingMonth =
    activeSpendMonths.length > 0 ? activeSpendMonths[activeSpendMonths.length - 1] : null;

  const breakdown = calculateExpenseBreakdown(yearExpenses);
  const topCategories = breakdown.byCategory.slice(0, 5).map((c) => ({
    key: c.key,
    label: c.label,
    icon: c.icon,
    amount: roundAmount(c.amount),
    percentage: c.percentage,
  }));
  const biggestCategory = topCategories[0] || null;

  const largestTransactions = [...yearExpenses]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      label: e.merchantName || e.notes || e.category,
      amount: roundAmount(e.amount),
      dateStr: toSafeDate(e.date)?.toISOString().slice(0, 10) || "—",
    }));

  const portfolioInvested = params.assets.reduce(
    (s, a) => s + (Number(a.investmentAmount) || 0),
    0
  );
  const portfolioCurrentValue = params.assets.reduce(
    (s, a) => s + (Number(a.currentValue) || 0),
    0
  );
  const investmentGain = roundAmount(portfolioCurrentValue - portfolioInvested);

  const yearSnapshots = params.snapshots
    .filter((s) => s.month.startsWith(yearPrefix))
    .sort((a, b) => a.month.localeCompare(b.month));
  const netWorthChange =
    yearSnapshots.length >= 2
      ? roundAmount(
          yearSnapshots[yearSnapshots.length - 1].netWorth - yearSnapshots[0].netWorth
        )
      : null;

  const budgetSummary = calculateBudgetSummary(params.budgets, yearExpenses, monthKeys);
  const goalsCompletedInYear = params.goals.filter((g) => g.status === "completed").length;
  const annualSubscriptionEstimate = roundAmount(
    normalizeMonthlySubscriptionCost(params.subscriptions) * 12
  );

  const prevIncTotal = roundAmount(prevIncomes.reduce((s, i) => s + (Number(i.amount) || 0), 0));
  const prevExpTotal = roundAmount(prevExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const yoyComparison =
    prevIncomes.length > 0 || prevExpenses.length > 0
      ? {
          prevYear,
          prevIncome: prevIncTotal,
          prevExpenses: prevExpTotal,
          incomeDeltaPct:
            prevIncTotal > 0
              ? Math.round(((totalIncome - prevIncTotal) / prevIncTotal) * 1000) / 10
              : null,
          expenseDeltaPct:
            prevExpTotal > 0
              ? Math.round(((totalExpenses - prevExpTotal) / prevExpTotal) * 1000) / 10
              : null,
        }
      : null;

  const monthlySeries = monthKeys.map((mk) => {
    const inc = roundAmount(incByMonth.get(mk) || 0);
    const exp = roundAmount(expByMonth.get(mk) || 0);
    return {
      month: formatMonthKeyLabel(mk).split(" ")[0].slice(0, 3),
      Income: inc,
      Expenses: exp,
      Savings: roundAmount(inc - exp),
    };
  });

  return {
    year,
    hasData: yearExpenses.length > 0 || yearIncomes.length > 0,
    totalIncome,
    totalExpenses,
    totalSavings,
    savingsRate,
    highestSpendingMonth,
    lowestSpendingMonth,
    biggestCategory,
    topCategories,
    largestTransactions,
    investmentGain,
    portfolioCurrentValue,
    netWorthChange,
    budgetUtilizationPercent: budgetSummary.utilizationPercent,
    budgetsAllocated: budgetSummary.allocated,
    goalsCompletedInYear,
    annualSubscriptionEstimate,
    yoyComparison,
    monthlySeries,
  };
}
