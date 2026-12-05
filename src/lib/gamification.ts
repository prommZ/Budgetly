import { Budget, Expense, Income, NoSpendChallenge, SavingsGoal } from "@/types";
import { formatSafeDate, getISTDateParts, getISTMonthKeyFromDate, toSafeDate } from "./date-utils";
import { roundAmount } from "./money";
import { eachDayOfInterval } from "date-fns";

export interface ChallengeEvaluation {
  totalDays: number;
  elapsedDays: number;
  successfulNoSpendDays: number;
  streakDays: number;
  estimatedSavings: number;
  progressPercent: number;
  dayStatuses: { dayKey: string; status: "success" | "spent" | "future" }[];
}

export function evaluateNoSpendChallenge(
  challenge: NoSpendChallenge,
  expenses: Expense[]
): ChallengeEvaluation {
  const start = toSafeDate(challenge.startDate) || new Date();
  const end = toSafeDate(challenge.endDate) || new Date();
  const safeEnd = end >= start ? end : start;

  const days = eachDayOfInterval({ start, end: safeEnd });
  const nowParts = getISTDateParts(new Date());
  const todayKey = `${nowParts.year}-${String(nowParts.month).padStart(2, "0")}-${String(
    nowParts.day
  ).padStart(2, "0")}`;

  // Group non-excluded expenses in target categories by IST day
  const spendByDay = new Map<string, number>();
  for (const e of expenses) {
    if (challenge.excludedEssentialCategories.includes(e.category)) continue;
    if (
      challenge.targetCategories.length > 0 &&
      !challenge.targetCategories.includes(e.category)
    ) {
      continue;
    }
    const dk = formatSafeDate(e.date, "yyyy-MM-dd", "");
    if (!dk) continue;
    spendByDay.set(dk, (spendByDay.get(dk) || 0) + (Number(e.amount) || 0));
  }

  let successfulNoSpendDays = 0;
  let elapsedDays = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  const allowance = Number(challenge.dailyBudgetAllowance || 0);

  const dayStatuses: { dayKey: string; status: "success" | "spent" | "future" }[] = [];

  for (const day of days) {
    const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(day.getDate()).padStart(2, "0")}`;
    if (dayKey > todayKey) {
      dayStatuses.push({ dayKey, status: "future" });
      continue;
    }
    elapsedDays += 1;
    const spent = spendByDay.get(dayKey) || 0;
    if (spent <= allowance) {
      successfulNoSpendDays += 1;
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
      dayStatuses.push({ dayKey, status: "success" });
    } else {
      currentStreak = 0;
      dayStatuses.push({ dayKey, status: "spent" });
    }
  }

  const dailyBaseline = Number(challenge.estimatedDailyBaseline || 300);
  const estimatedSavings = roundAmount(successfulNoSpendDays * dailyBaseline);
  const progressPercent =
    days.length > 0 ? Math.min(100, Math.round((successfulNoSpendDays / days.length) * 100)) : 0;

  return {
    totalDays: days.length,
    elapsedDays,
    successfulNoSpendDays,
    streakDays: maxStreak,
    estimatedSavings,
    progressPercent,
    dayStatuses,
  };
}

export interface AchievementBadgeStatus {
  key: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  progressText: string;
}

export function evaluateAchievementsAndStreaks(params: {
  expenses: Expense[];
  incomes: Income[];
  budgets: Budget[];
  goals: SavingsGoal[];
  challenges: NoSpendChallenge[];
  gullakBalance: number;
}): {
  badges: AchievementBadgeStatus[];
  loggingStreakDays: number;
  positiveSavingsMonths: number;
} {
  // Compute consecutive expense-logging days ending today (or yesterday)
  const loggedDays = new Set<string>();
  params.expenses.forEach((e) => {
    const dk = formatSafeDate(e.date, "yyyy-MM-dd", "");
    if (dk) loggedDays.add(dk);
  });

  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const p = getISTDateParts(cursor);
    const dk = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    if (loggedDays.has(dk)) {
      streak += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }

  // Monthly budget discipline check (months with >=1 budget where total spent <= total limit)
  const budgetsByMonth = new Map<string, Budget[]>();
  params.budgets.forEach((b) => {
    const list = budgetsByMonth.get(b.month) || [];
    list.push(b);
    budgetsByMonth.set(b.month, list);
  });

  let underBudgetMonths = 0;
  for (const [mk, monthBudgets] of budgetsByMonth.entries()) {
    const totalLimit = monthBudgets.reduce((s, b) => s + (Number(b.limit) || 0), 0);
    const totalSpent = params.expenses
      .filter((e) => getISTMonthKeyFromDate(e.date) === mk)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    if (totalLimit > 0 && totalSpent > 0 && totalSpent <= totalLimit) {
      underBudgetMonths += 1;
    }
  }

  // Positive savings months
  const incByMonth = new Map<string, number>();
  const expByMonth = new Map<string, number>();
  params.incomes.forEach((i) => {
    const mk = getISTMonthKeyFromDate(i.date);
    if (mk) incByMonth.set(mk, (incByMonth.get(mk) || 0) + (Number(i.amount) || 0));
  });
  params.expenses.forEach((e) => {
    const mk = getISTMonthKeyFromDate(e.date);
    if (mk) expByMonth.set(mk, (expByMonth.get(mk) || 0) + (Number(e.amount) || 0));
  });

  let positiveSavingsMonths = 0;
  for (const [mk, inc] of incByMonth.entries()) {
    if (inc > (expByMonth.get(mk) || 0)) positiveSavingsMonths += 1;
  }

  const completedGoals = params.goals.filter((g) => g.status === "completed").length;

  const badges: AchievementBadgeStatus[] = [
    {
      key: "first_expense",
      title: "First Expense Recorded",
      description: "Started tracking your spending with clarity.",
      icon: "🧾",
      unlocked: params.expenses.length >= 1,
      progressText: `${Math.min(1, params.expenses.length)}/1 expense`,
    },
    {
      key: "first_goal_completed",
      title: "First Savings Goal Completed",
      description: "Reached 100% of a dedicated savings target.",
      icon: "🎯",
      unlocked: completedGoals >= 1,
      progressText: `${completedGoals}/1 completed`,
    },
    {
      key: "under_budget_month",
      title: "First Month Under Budget",
      description: "Kept monthly spending within your allocated budget.",
      icon: "🛡️",
      unlocked: underBudgetMonths >= 1,
      progressText: `${underBudgetMonths}/1 month`,
    },
    {
      key: "thirty_days_tracking",
      title: "30 Days of Expense Tracking",
      description: "Built consistent awareness across 30 logged days.",
      icon: "📅",
      unlocked: loggedDays.size >= 30,
      progressText: `${Math.min(30, loggedDays.size)}/30 days`,
    },
    {
      key: "emergency_milestone",
      title: "Emergency Fund Milestone",
      description: "Built at least ₹25,000 in safety-net reserves.",
      icon: "🏦",
      unlocked: params.gullakBalance >= 25000,
      progressText: `₹${Math.min(25000, Math.round(params.gullakBalance)).toLocaleString("en-IN")} / ₹25,000`,
    },
    {
      key: "consistent_monthly_savings",
      title: "Consistent Monthly Savings",
      description: "Achieved positive net savings in 3 or more months.",
      icon: "🌟",
      unlocked: positiveSavingsMonths >= 3,
      progressText: `${Math.min(3, positiveSavingsMonths)}/3 months`,
    },
  ];

  return {
    badges,
    loggingStreakDays: streak,
    positiveSavingsMonths,
  };
}
