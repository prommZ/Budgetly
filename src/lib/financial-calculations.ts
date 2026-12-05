import { Budget, Expense, ExpenseCategory, Income } from "@/types";
import { EXPENSE_CATEGORIES, INCOME_SOURCES } from "@/lib/constants";
import { formatMonthKeyLabel, getISTMonthKeyFromDate } from "@/lib/date-utils";
import { addAmounts, roundAmount, subtractAmounts, sumAmounts } from "@/lib/money";

function isEligibleExpense(e: Expense): boolean {
  const rec = e as unknown as { isDeleted?: boolean; isTransfer?: boolean };
  return !rec.isDeleted && !rec.isTransfer;
}

function isEligibleIncome(i: Income): boolean {
  const rec = i as unknown as { isDeleted?: boolean; isTransfer?: boolean };
  return !rec.isDeleted && !rec.isTransfer;
}

export interface CategoryBreakdownItem {
  key: string;
  label: string;
  icon: string;
  color: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface PeriodFinancialSummary {
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number; // percentage (can be negative if expenses > income, 0 when income === 0)
  budgetAllocated: number;
  budgetUtilized: number;
  remainingBudget: number;
  budgetUtilizationPercent: number;
}

export interface BudgetRowSummary {
  id: string;
  month: string;
  monthLabel: string;
  category: ExpenseCategory;
  categoryLabel: string;
  categoryIcon: string;
  allocated: number;
  spent: number;
  remaining: number;
  utilizationPercent: number;
  isExceeded: boolean;
}

export interface MonthlyComparisonPoint {
  monthKey: string;
  month: string;
  Income: number;
  Expenses: number;
  Savings: number;
  BudgetAllocated: number;
  BudgetUtilized: number;
}

/**
 * Safely computes percentage without NaN or Infinity.
 */
export function safePercent(numerator: number, denominator: number, decimals: number = 1): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const factor = Math.pow(10, decimals);
  return Math.round(((numerator / denominator) * 100) * factor) / factor;
}

/**
 * Groups expenses by category with totals, counts, and percentage share.
 */
export function calculateExpenseBreakdown(expenses: Expense[]): {
  total: number;
  byCategory: CategoryBreakdownItem[];
} {
  const eligible = expenses.filter(isEligibleExpense);
  const total = sumAmounts(eligible.map((e) => Number(e.amount) || 0));
  const byCategory: CategoryBreakdownItem[] = EXPENSE_CATEGORIES.map((cat) => {
    const matching = eligible.filter((e) => e.category === cat.value);
    const amount = sumAmounts(matching.map((e) => Number(e.amount) || 0));
    return {
      key: cat.value,
      label: cat.label,
      icon: cat.icon,
      color: cat.color,
      amount,
      percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
      count: matching.length,
    };
  })
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return { total, byCategory };
}

/**
 * Groups incomes by source with totals, counts, and percentage share.
 */
export function calculateIncomeBreakdown(incomes: Income[]): {
  total: number;
  bySource: CategoryBreakdownItem[];
} {
  const eligible = incomes.filter(isEligibleIncome);
  const total = sumAmounts(eligible.map((i) => Number(i.amount) || 0));
  const bySource: CategoryBreakdownItem[] = INCOME_SOURCES.map((src) => {
    const matching = eligible.filter((i) => i.source === src.value);
    const amount = sumAmounts(matching.map((i) => Number(i.amount) || 0));
    return {
      key: src.value,
      label: src.label,
      icon: src.icon,
      color: src.color,
      amount,
      percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
      count: matching.length,
    };
  })
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return { total, bySource };
}

/**
 * Computes actual spending per (month, category) from expenses only in the corresponding IST month.
 */
export function buildMonthlyCategorySpendMap(expenses: Expense[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const exp of expenses) {
    if (!isEligibleExpense(exp)) continue;
    const monthKey = getISTMonthKeyFromDate(exp.date);
    if (!monthKey) continue;
    const key = `${monthKey}__${exp.category}`;
    map.set(key, addAmounts(map.get(key) || 0, Number(exp.amount) || 0));
  }
  return map;
}

/**
 * Builds accurate per-budget and overall budget utilization metrics using actual expenses
 * belonging strictly to each budget's corresponding month and category.
 */
export function calculateBudgetSummary(
  budgets: Budget[],
  expenses: Expense[],
  allowedMonthKeys?: string[]
): {
  rows: BudgetRowSummary[];
  allocated: number;
  utilized: number;
  remaining: number;
  utilizationPercent: number;
} {
  const allowedSet = allowedMonthKeys ? new Set(allowedMonthKeys) : null;
  const spendMap = buildMonthlyCategorySpendMap(expenses);

  const filteredBudgets = allowedSet
    ? budgets.filter((b) => allowedSet.has(b.month))
    : budgets;

  const rows: BudgetRowSummary[] = filteredBudgets.map((b) => {
    const catMeta = EXPENSE_CATEGORIES.find((c) => c.value === b.category);
    const spent = roundAmount(spendMap.get(`${b.month}__${b.category}`) || 0);
    const allocated = roundAmount(Number(b.limit) || 0);
    const remaining = Math.max(0, subtractAmounts(allocated, spent));
    const utilizationPercent = allocated > 0 ? Math.round((spent / allocated) * 100) : 0;

    return {
      id: b.id,
      month: b.month,
      monthLabel: formatMonthKeyLabel(b.month),
      category: b.category,
      categoryLabel: catMeta?.label || b.category,
      categoryIcon: catMeta?.icon || "📦",
      allocated,
      spent,
      remaining,
      utilizationPercent,
      isExceeded: spent > allocated,
    };
  });

  const allocated = sumAmounts(rows.map((r) => r.allocated));
  const utilized = sumAmounts(rows.map((r) => r.spent));
  const remaining = Math.max(0, subtractAmounts(allocated, utilized));
  const utilizationPercent = allocated > 0 ? Math.round((utilized / allocated) * 100) : 0;

  return {
    rows,
    allocated,
    utilized,
    remaining,
    utilizationPercent,
  };
}

/**
 * Computes complete financial summary for a period (single month or multi-month report).
 */
export function calculatePeriodFinancialSummary(
  expenses: Expense[],
  incomes: Income[],
  budgets: Budget[],
  monthKeys?: string[]
): PeriodFinancialSummary {
  const eligibleExpenses = expenses.filter(isEligibleExpense);
  const eligibleIncomes = incomes.filter(isEligibleIncome);
  const totalIncome = sumAmounts(eligibleIncomes.map((i) => Number(i.amount) || 0));
  const totalExpenses = sumAmounts(eligibleExpenses.map((e) => Number(e.amount) || 0));
  const netSavings = subtractAmounts(totalIncome, totalExpenses);
  const savingsRate = totalIncome > 0 ? safePercent(netSavings, totalIncome, 1) : 0;

  const budgetSummary = calculateBudgetSummary(budgets, eligibleExpenses, monthKeys);

  return {
    totalIncome,
    totalExpenses,
    netSavings,
    savingsRate,
    budgetAllocated: budgetSummary.allocated,
    budgetUtilized: budgetSummary.utilized,
    remainingBudget: budgetSummary.remaining,
    budgetUtilizationPercent: budgetSummary.utilizationPercent,
  };
}

/**
 * Builds monthly comparison series across the given chronological monthKeys ("YYYY-MM").
 */
export function buildMonthlyComparisonSeries(
  monthKeys: string[],
  expenses: Expense[],
  incomes: Income[],
  budgets: Budget[],
  shortMonthLabel: boolean = false
): MonthlyComparisonPoint[] {
  const incomeByMonth = new Map<string, number>();
  const expenseByMonth = new Map<string, number>();

  for (const inc of incomes) {
    if (!isEligibleIncome(inc)) continue;
    const mk = getISTMonthKeyFromDate(inc.date);
    if (!mk) continue;
    incomeByMonth.set(mk, addAmounts(incomeByMonth.get(mk) || 0, Number(inc.amount) || 0));
  }

  for (const exp of expenses) {
    if (!isEligibleExpense(exp)) continue;
    const mk = getISTMonthKeyFromDate(exp.date);
    if (!mk) continue;
    expenseByMonth.set(mk, addAmounts(expenseByMonth.get(mk) || 0, Number(exp.amount) || 0));
  }

  const budgetSummary = calculateBudgetSummary(budgets, expenses, monthKeys);
  const budgetAllocByMonth = new Map<string, number>();
  const budgetUtilByMonth = new Map<string, number>();
  for (const row of budgetSummary.rows) {
    budgetAllocByMonth.set(row.month, addAmounts(budgetAllocByMonth.get(row.month) || 0, row.allocated));
    budgetUtilByMonth.set(row.month, addAmounts(budgetUtilByMonth.get(row.month) || 0, row.spent));
  }

  return monthKeys.map((mk) => {
    const inc = incomeByMonth.get(mk) || 0;
    const exp = expenseByMonth.get(mk) || 0;
    const fullLabel = formatMonthKeyLabel(mk);
    const labelParts = fullLabel.split(" ");
    const displayLabel =
      shortMonthLabel && labelParts.length === 2
        ? `${labelParts[0].slice(0, 3)} ${labelParts[1].slice(2)}`
        : fullLabel;

    return {
      monthKey: mk,
      month: displayLabel,
      Income: inc,
      Expenses: exp,
      Savings: subtractAmounts(inc, exp),
      BudgetAllocated: budgetAllocByMonth.get(mk) || 0,
      BudgetUtilized: budgetUtilByMonth.get(mk) || 0,
    };
  });
}
