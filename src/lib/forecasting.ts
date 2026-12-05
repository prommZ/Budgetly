import {
  BillReminder,
  Expense,
  Income,
  Subscription,
} from "@/types";
import { getISTMonthKeyFromDate, getISTYearMonth, toSafeDate } from "./date-utils";
import { normalizeMonthlyBillCost, normalizeMonthlySubscriptionCost } from "./health-score";
import { roundAmount } from "./money";
import { addMonths, format } from "date-fns";

export interface ForecastScenario {
  name: "conservative" | "normal" | "optimistic";
  label: string;
  expectedMonthlyIncome: number;
  expectedMonthlyExpenses: number;
  expectedMonthlySavings: number;
  expectedMonthEndBalance: number;
  threeMonthSavings: number;
  projectedMonths: {
    month: string;
    projectedBalance: number;
    projectedSavings: number;
    income: number;
    expenses: number;
  }[];
  shortfallDetected: boolean;
  shortfallNotes: string[];
}

export interface CashflowForecastResult {
  hasSufficientHistory: boolean;
  missingDataMessage: string | null;
  monthsOfHistory: number;
  actualThisMonthIncome: number;
  actualThisMonthExpenses: number;
  actualLiquidBalance: number;
  recurringIncomeEstimate: number;
  recurringExpensesEstimate: number;
  upcomingObligationsTotal: number;
  scenarios: ForecastScenario[];
  disclaimer: string;
}

export function computeCashflowForecast(params: {
  expenses: Expense[];
  incomes: Income[];
  bills: BillReminder[];
  subscriptions: Subscription[];
  currentLiquidBalance: number;
  userAssumptions?: {
    monthlyIncomeOverride?: number | null;
    monthlyExpenseAdjustmentPct?: number;
  };
}): CashflowForecastResult {
  const currentMonthKey = getISTYearMonth().monthKey;

  const incByMonth = new Map<string, number>();
  const expByMonth = new Map<string, number>();

  for (const i of params.incomes) {
    const mk = getISTMonthKeyFromDate(i.date);
    if (!mk) continue;
    incByMonth.set(mk, (incByMonth.get(mk) || 0) + (Number(i.amount) || 0));
  }
  for (const e of params.expenses) {
    const mk = getISTMonthKeyFromDate(e.date);
    if (!mk) continue;
    expByMonth.set(mk, (expByMonth.get(mk) || 0) + (Number(e.amount) || 0));
  }

  const allMonthKeys = Array.from(
    new Set([...incByMonth.keys(), ...expByMonth.keys()])
  ).sort();
  const completedHistoryKeys = allMonthKeys.filter((mk) => mk < currentMonthKey);
  const monthsOfHistory = allMonthKeys.length;

  const actualThisMonthIncome = roundAmount(incByMonth.get(currentMonthKey) || 0);
  const actualThisMonthExpenses = roundAmount(expByMonth.get(currentMonthKey) || 0);

  // Recurring flows from user-tagged transactions + bills + subscriptions
  const recurringIncomeEstimate = roundAmount(
    params.incomes
      .filter((i) => i.isRecurring && getISTMonthKeyFromDate(i.date) === currentMonthKey)
      .reduce((s, i) => s + (Number(i.amount) || 0), 0)
  );

  const recurringTxExpenses = roundAmount(
    params.expenses
      .filter((e) => e.isRecurring && getISTMonthKeyFromDate(e.date) === currentMonthKey)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0)
  );

  const monthlySubCost = normalizeMonthlySubscriptionCost(params.subscriptions);
  const monthlyBillCost = normalizeMonthlyBillCost(params.bills);
  const upcomingObligationsTotal = roundAmount(
    params.bills
      .filter((b) => b.status !== "paid")
      .reduce((s, b) => s + (Number(b.amount) || 0), 0) +
      params.subscriptions
        .filter((s) => {
          if (s.status !== "active") return false;
          const d = toSafeDate(s.nextRenewalDate);
          return d !== null && getISTMonthKeyFromDate(d) === currentMonthKey;
        })
        .reduce((s, sub) => s + (Number(sub.amount) || 0), 0)
  );

  const recurringExpensesEstimate = roundAmount(
    recurringTxExpenses + monthlySubCost + monthlyBillCost
  );

  const hasSufficientHistory = monthsOfHistory >= 1 && (params.incomes.length > 0 || params.expenses.length > 0);
  if (!hasSufficientHistory) {
    return {
      hasSufficientHistory: false,
      missingDataMessage:
        "Insufficient historical transactions to compute reliable forecasts. Log at least one month of income or expenses (plus recurring bills or subscriptions) to generate projections.",
      monthsOfHistory,
      actualThisMonthIncome,
      actualThisMonthExpenses,
      actualLiquidBalance: roundAmount(params.currentLiquidBalance),
      recurringIncomeEstimate,
      recurringExpensesEstimate,
      upcomingObligationsTotal,
      scenarios: [],
      disclaimer:
        "Projections are informational estimates based on historical trends and known obligations, not guaranteed financial outcomes.",
    };
  }

  // Average historical monthly income & expenses
  const histBasisKeys = completedHistoryKeys.length > 0 ? completedHistoryKeys : allMonthKeys;
  const avgHistIncome =
    histBasisKeys.reduce((s, mk) => s + (incByMonth.get(mk) || 0), 0) / histBasisKeys.length;
  const avgHistExpense =
    histBasisKeys.reduce((s, mk) => s + (expByMonth.get(mk) || 0), 0) / histBasisKeys.length;

  const baseIncome =
    params.userAssumptions?.monthlyIncomeOverride && params.userAssumptions.monthlyIncomeOverride > 0
      ? params.userAssumptions.monthlyIncomeOverride
      : Math.max(avgHistIncome, actualThisMonthIncome, recurringIncomeEstimate);

  const adjFactor = 1 + (params.userAssumptions?.monthlyExpenseAdjustmentPct || 0) / 100;
  const baseExpense = Math.max(
    avgHistExpense * adjFactor,
    recurringExpensesEstimate * adjFactor
  );

  const scenarioDefs: {
    name: ForecastScenario["name"];
    label: string;
    incMult: number;
    expMult: number;
  }[] = [
    { name: "conservative", label: "Conservative", incMult: 0.9, expMult: 1.12 },
    { name: "normal", label: "Normal Baseline", incMult: 1.0, expMult: 1.0 },
    { name: "optimistic", label: "Optimistic", incMult: 1.08, expMult: 0.88 },
  ];

  const scenarios: ForecastScenario[] = scenarioDefs.map((def) => {
    const expInc = roundAmount(baseIncome * def.incMult);
    const expOut = roundAmount(baseExpense * def.expMult);
    const expSav = roundAmount(expInc - expOut);

    // Current month-end remaining balance estimate:
    // Start from currentLiquidBalance, subtract remaining unspent obligations for this month,
    // and adjust if remaining month discretionary burn is expected
    const remainingDiscretionary = Math.max(0, expOut - actualThisMonthExpenses - upcomingObligationsTotal);
    const expectedMonthEndBalance = roundAmount(
      params.currentLiquidBalance - upcomingObligationsTotal - remainingDiscretionary * 0.5
    );

    const projectedMonths = [1, 2, 3].map((offset) => {
      const mDate = addMonths(new Date(), offset);
      const runningBalance = roundAmount(expectedMonthEndBalance + expSav * offset);
      return {
        month: format(mDate, "MMM yyyy"),
        projectedBalance: runningBalance,
        projectedSavings: roundAmount(expSav * offset),
        income: expInc,
        expenses: expOut,
      };
    });

    const shortfallNotes: string[] = [];
    if (expectedMonthEndBalance < 0) {
      shortfallNotes.push(
        `Projected month-end balance dips below zero (${expectedMonthEndBalance.toLocaleString("en-IN")}) after upcoming obligations.`
      );
    }
    if (expSav < 0) {
      shortfallNotes.push(
        `Expected monthly outflow exceeds expected monthly inflow by ${Math.abs(expSav).toLocaleString("en-IN")}.`
      );
    }

    return {
      name: def.name,
      label: def.label,
      expectedMonthlyIncome: expInc,
      expectedMonthlyExpenses: expOut,
      expectedMonthlySavings: expSav,
      expectedMonthEndBalance,
      threeMonthSavings: roundAmount(expSav * 3),
      projectedMonths,
      shortfallDetected: shortfallNotes.length > 0,
      shortfallNotes,
    };
  });

  return {
    hasSufficientHistory: true,
    missingDataMessage: null,
    monthsOfHistory,
    actualThisMonthIncome,
    actualThisMonthExpenses,
    actualLiquidBalance: roundAmount(params.currentLiquidBalance),
    recurringIncomeEstimate,
    recurringExpensesEstimate,
    upcomingObligationsTotal,
    scenarios,
    disclaimer:
      "Forecasts combine actual recorded history, recurring obligations, and user-provided assumptions. These are estimates, not guaranteed financial outcomes.",
  };
}
