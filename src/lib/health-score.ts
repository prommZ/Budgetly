import { BillReminder, Budget, SavingsGoal, Subscription } from "@/types";
import { roundAmount } from "./money";

export interface HealthFactorResult {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  weightLabel: string;
  status: "strong" | "moderate" | "weak" | "insufficient";
  metricText: string;
  explanation: string;
  suggestion: string;
}

export interface FinancialHealthReport {
  totalScore: number;
  grade: "Excellent" | "Good" | "Fair" | "Needs Attention";
  previousScore: number | null;
  scoreDelta: number | null;
  hasInsufficientData: boolean;
  insufficientDataWarnings: string[];
  factors: HealthFactorResult[];
  disclaimer: string;
}

export interface HealthScoreInput {
  monthlyIncome: number;
  monthlyExpenses: number;
  outstandingDebt: number;
  liquidSafetyNet: number; // e.g. Gullak + Emergency goals
  essentialMonthlyBurn: number;
  budgets: Budget[];
  budgetUtilizedByCategory: Map<string, number>;
  monthlySubscriptionsCost: number;
  monthlyBillsDueAmount: number;
  goals: SavingsGoal[];
  previousScore?: number | null;
}

/**
 * Computes a deterministic, transparent 0-100 Financial Health Score across 6 documented factors:
 * 1. Savings Rate (25 pts)
 * 2. Debt-to-Income Ratio (20 pts)
 * 3. Emergency Fund Coverage (20 pts)
 * 4. Budget Discipline (15 pts)
 * 5. Recurring Obligation Load (10 pts)
 * 6. Financial Goal Progress (10 pts)
 */
export function calculateFinancialHealthScore(input: HealthScoreInput): FinancialHealthReport {
  const warnings: string[] = [];
  const factors: HealthFactorResult[] = [];

  const inc = Math.max(0, input.monthlyIncome);
  const exp = Math.max(0, input.monthlyExpenses);

  // 1. Savings Rate (25 pts) — Target >= 25% of monthly income
  if (inc <= 0) {
    warnings.push("No monthly income logged yet — Savings Rate, Debt-to-Income, and Obligation Load cannot be accurately measured.");
    factors.push({
      key: "savings_rate",
      label: "Monthly Savings Rate",
      score: 0,
      maxScore: 25,
      weightLabel: "25%",
      status: "insufficient",
      metricText: "No income logged",
      explanation: "Savings rate compares net monthly savings against monthly income.",
      suggestion: "Log this month's income to unlock your savings rate score.",
    });
  } else {
    const netSavings = inc - exp;
    const rate = (netSavings / inc) * 100;
    const clampedRate = Math.max(0, Math.min(30, rate));
    const score = roundAmount((clampedRate / 25) * 25);
    const bounded = Math.min(25, Math.max(0, Math.round(score)));
    factors.push({
      key: "savings_rate",
      label: "Monthly Savings Rate",
      score: bounded,
      maxScore: 25,
      weightLabel: "25%",
      status: rate >= 20 ? "strong" : rate >= 10 ? "moderate" : "weak",
      metricText: `${rate.toFixed(1)}% saved`,
      explanation: `Full 25 points awarded at 25%+ monthly savings rate. Your current rate is ${rate.toFixed(1)}%.`,
      suggestion:
        rate >= 20
          ? "Strong monthly surplus. Channel excess cash into investments or goals."
          : "Aim to keep discretionary spending below 80% of monthly income.",
    });
  }

  // 2. Debt-to-Income Ratio (20 pts) — Annualized income vs total outstanding debt
  if (inc <= 0 && input.outstandingDebt > 0) {
    factors.push({
      key: "debt_to_income",
      label: "Debt-to-Income Ratio",
      score: 5,
      maxScore: 20,
      weightLabel: "20%",
      status: "insufficient",
      metricText: "Income needed",
      explanation: "Debt-to-income compares total outstanding debt to annualized income.",
      suggestion: "Record monthly income to measure your debt payoff capacity accurately.",
    });
  } else if (input.outstandingDebt <= 0) {
    factors.push({
      key: "debt_to_income",
      label: "Debt-to-Income Ratio",
      score: 20,
      maxScore: 20,
      weightLabel: "20%",
      status: "strong",
      metricText: "Debt-free (0%)",
      explanation: "Zero outstanding debt balances gives full 20/20 points.",
      suggestion: "Maintain zero high-interest debt.",
    });
  } else {
    const annualIncome = inc * 12;
    const dti = annualIncome > 0 ? (input.outstandingDebt / annualIncome) * 100 : 100;
    const score = Math.min(20, Math.max(0, Math.round(20 - (dti / 60) * 20)));
    factors.push({
      key: "debt_to_income",
      label: "Debt-to-Income Ratio",
      score,
      maxScore: 20,
      weightLabel: "20%",
      status: dti <= 20 ? "strong" : dti <= 40 ? "moderate" : "weak",
      metricText: `${dti.toFixed(1)}% DTI`,
      explanation: `Outstanding debt is ${dti.toFixed(1)}% of annualized income (0% = 20 pts, >=60% = 0 pts).`,
      suggestion:
        dti <= 25
          ? "Manageable debt load. Keep scheduled repayments on time."
          : "Prioritize paying down high-interest loans to lower your DTI below 30%.",
    });
  }

  // 3. Emergency Fund Coverage (20 pts) — Target 6 months of essential burn
  const burn = input.essentialMonthlyBurn > 0 ? input.essentialMonthlyBurn : exp;
  if (burn <= 0 && input.liquidSafetyNet <= 0) {
    warnings.push("Essential expenses and emergency reserves have no baseline yet.");
    factors.push({
      key: "emergency_fund",
      label: "Emergency Fund Coverage",
      score: 0,
      maxScore: 20,
      weightLabel: "20%",
      status: "insufficient",
      metricText: "No baseline",
      explanation: "Measures how many months of essential expenses your safety reserves cover.",
      suggestion: "Track monthly expenses and build a 3–6 month reserve in Gullak or Emergency Fund.",
    });
  } else {
    const monthsCovered = burn > 0 ? input.liquidSafetyNet / burn : input.liquidSafetyNet > 0 ? 6 : 0;
    const score = Math.min(20, Math.max(0, Math.round((monthsCovered / 6) * 20)));
    factors.push({
      key: "emergency_fund",
      label: "Emergency Fund Coverage",
      score,
      maxScore: 20,
      weightLabel: "20%",
      status: monthsCovered >= 6 ? "strong" : monthsCovered >= 3 ? "moderate" : "weak",
      metricText: `${monthsCovered.toFixed(1)} months`,
      explanation: `Full 20 points at 6+ months of essential expense coverage (${monthsCovered.toFixed(1)} months covered).`,
      suggestion:
        monthsCovered >= 6
          ? "Solid 6-month emergency cushion in place."
          : "Direct monthly savings toward reaching at least 3–6 months of essential expenses.",
    });
  }

  // 4. Budget Discipline (15 pts)
  if (input.budgets.length === 0) {
    warnings.push("No monthly category budgets created for this cycle.");
    factors.push({
      key: "budget_discipline",
      label: "Budget Discipline",
      score: 6,
      maxScore: 15,
      weightLabel: "15%",
      status: "insufficient",
      metricText: "No budgets set",
      explanation: "Measures adherence to your category spending limits for the active month.",
      suggestion: "Create monthly category budgets to actively track and improve spending discipline.",
    });
  } else {
    const totalAllocated = input.budgets.reduce((s, b) => s + (Number(b.limit) || 0), 0);
    const totalSpent = input.budgets.reduce(
      (s, b) => s + (input.budgetUtilizedByCategory.get(b.category) || 0),
      0
    );
    const exceededCount = input.budgets.filter(
      (b) => (input.budgetUtilizedByCategory.get(b.category) || 0) > (Number(b.limit) || 0)
    ).length;
    const utilRatio = totalAllocated > 0 ? totalSpent / totalAllocated : 0;
    const baseScore = utilRatio <= 1 ? 15 : Math.max(0, 15 - (utilRatio - 1) * 30);
    const penalty = exceededCount * 2;
    const score = Math.min(15, Math.max(0, Math.round(baseScore - penalty)));

    factors.push({
      key: "budget_discipline",
      label: "Budget Discipline",
      score,
      maxScore: 15,
      weightLabel: "15%",
      status: exceededCount === 0 && utilRatio <= 0.9 ? "strong" : exceededCount <= 1 ? "moderate" : "weak",
      metricText: `${Math.round(utilRatio * 100)}% used`,
      explanation: `${exceededCount} of ${input.budgets.length} category budgets exceeded this month.`,
      suggestion:
        exceededCount === 0
          ? "All category budgets are currently within limit."
          : "Review exceeded categories and trim non-essential purchases.",
    });
  }

  // 5. Recurring Obligation Load (10 pts) — Subscriptions + Bills vs Income
  const recurringMonthly = Math.max(0, input.monthlySubscriptionsCost + input.monthlyBillsDueAmount);
  if (inc <= 0) {
    factors.push({
      key: "recurring_load",
      label: "Recurring Obligation Load",
      score: recurringMonthly === 0 ? 5 : 3,
      maxScore: 10,
      weightLabel: "10%",
      status: "insufficient",
      metricText: "Income needed",
      explanation: "Evaluates fixed bills, EMIs, and subscriptions as a percentage of income.",
      suggestion: "Log monthly income to measure how much is committed to fixed obligations.",
    });
  } else {
    const ratio = (recurringMonthly / inc) * 100;
    // <= 35% gets full 10 pts; >= 80% gets 0 pts
    const score =
      ratio <= 35
        ? 10
        : Math.min(10, Math.max(0, Math.round(10 - ((ratio - 35) / 45) * 10)));
    factors.push({
      key: "recurring_load",
      label: "Recurring Obligation Load",
      score,
      maxScore: 10,
      weightLabel: "10%",
      status: ratio <= 35 ? "strong" : ratio <= 55 ? "moderate" : "weak",
      metricText: `${ratio.toFixed(1)}% committed`,
      explanation: `Subscriptions and recurring bills account for ${ratio.toFixed(1)}% of monthly income.`,
      suggestion:
        ratio <= 40
          ? "Fixed recurring commitments are well within healthy limits."
          : "Audit unused subscriptions or refinance high fixed EMIs.",
    });
  }

  // 6. Financial Goal Progress (10 pts)
  const activeGoals = input.goals.filter((g) => g.status !== "paused");
  if (activeGoals.length === 0) {
    factors.push({
      key: "goal_progress",
      label: "Financial Goal Progress",
      score: 4,
      maxScore: 10,
      weightLabel: "10%",
      status: "insufficient",
      metricText: "No active goals",
      explanation: "Tracks funding momentum toward your declared savings goals.",
      suggestion: "Create at least one savings goal to build structured saving momentum.",
    });
  } else {
    const avgProgress =
      activeGoals.reduce((sum, g) => {
        const pct = g.targetAmount > 0 ? Math.min(100, (g.currentSavedAmount / g.targetAmount) * 100) : 0;
        return sum + pct;
      }, 0) / activeGoals.length;
    const score = Math.min(10, Math.max(2, Math.round((avgProgress / 100) * 10)));
    factors.push({
      key: "goal_progress",
      label: "Financial Goal Progress",
      score,
      maxScore: 10,
      weightLabel: "10%",
      status: avgProgress >= 50 ? "strong" : avgProgress >= 20 ? "moderate" : "weak",
      metricText: `${avgProgress.toFixed(0)}% avg funded`,
      explanation: `Average completion across ${activeGoals.length} active goals is ${avgProgress.toFixed(1)}%.`,
      suggestion:
        avgProgress >= 50
          ? "Strong momentum across your savings goals."
          : "Automate or schedule small weekly transfers toward your top-priority goal.",
    });
  }

  const totalScore = Math.min(
    100,
    Math.max(
      0,
      factors.reduce((sum, f) => sum + f.score, 0)
    )
  );

  const grade: FinancialHealthReport["grade"] =
    totalScore >= 80
      ? "Excellent"
      : totalScore >= 60
      ? "Good"
      : totalScore >= 40
      ? "Fair"
      : "Needs Attention";

  const previousScore =
    typeof input.previousScore === "number" && Number.isFinite(input.previousScore)
      ? input.previousScore
      : null;

  return {
    totalScore,
    grade,
    previousScore,
    scoreDelta: previousScore !== null ? totalScore - previousScore : null,
    hasInsufficientData: warnings.length > 0,
    insufficientDataWarnings: warnings,
    factors,
    disclaimer:
      "Informational financial wellness metric computed deterministically from your Budgetly records. This is not a formal credit score or creditworthiness assessment.",
  };
}

export function normalizeMonthlySubscriptionCost(subs: Subscription[]): number {
  return roundAmount(
    subs
      .filter((s) => s.status === "active")
      .reduce((sum, s) => {
        const amt = Number(s.amount) || 0;
        if (s.billingCycle === "monthly") return sum + amt;
        if (s.billingCycle === "quarterly") return sum + amt / 3;
        if (s.billingCycle === "half_yearly") return sum + amt / 6;
        if (s.billingCycle === "yearly") return sum + amt / 12;
        return sum + amt;
      }, 0)
  );
}

export function normalizeMonthlyBillCost(bills: BillReminder[]): number {
  return roundAmount(
    bills
      .filter((b) => b.frequency !== "one_time" || b.status !== "paid")
      .reduce((sum, b) => {
        const amt = Number(b.amount) || 0;
        if (b.frequency === "monthly" || b.frequency === "one_time") return sum + amt;
        if (b.frequency === "quarterly") return sum + amt / 3;
        if (b.frequency === "half_yearly") return sum + amt / 6;
        if (b.frequency === "yearly") return sum + amt / 12;
        return sum + amt;
      }, 0)
  );
}
