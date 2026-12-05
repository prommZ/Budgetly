import {
  Budget,
  Expense,
  Income,
  NotificationPreferences,
  NotificationPriority,
  NotificationType,
  SavingsGoal,
} from "@/types";
import { getISTMonthKeyFromDate, toSafeDate } from "./date-utils";
import { differenceInDays } from "date-fns";

export interface GeneratedAlertCandidate {
  dedupeKey: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  actionUrl: string;
}

/**
 * Evaluates smart, noise-filtered spending and financial wellness alerts.
 * Requires meaningful baselines before generating trend or anomaly alerts.
 */
export function evaluateSmartSpendingAlerts(params: {
  currentMonthKey: string;
  previousMonthKey: string;
  currentMonthExpenses: Expense[];
  previousMonthExpenses: Expense[];
  currentMonthIncomes: Income[];
  budgets: Budget[];
  goals: SavingsGoal[];
  monthlySavingsTarget?: number;
  prefs?: NotificationPreferences;
}): GeneratedAlertCandidate[] {
  const alerts: GeneratedAlertCandidate[] = [];
  const prefs = params.prefs || {};
  const surgeThresholdPct = prefs.spendingSurgeThresholdPercent ?? 30;
  const unusualMult = prefs.unusualMultiplier ?? 2.5;

  // 1. Category spending surge vs previous month (requires meaningful >= ₹500 baseline and >= ₹500 increase)
  if (prefs.unusualSpending !== false && params.previousMonthExpenses.length >= 3) {
    const curByCat = new Map<string, number>();
    const prevByCat = new Map<string, number>();

    for (const e of params.currentMonthExpenses) {
      curByCat.set(e.category, (curByCat.get(e.category) || 0) + (Number(e.amount) || 0));
    }
    for (const e of params.previousMonthExpenses) {
      prevByCat.set(e.category, (prevByCat.get(e.category) || 0) + (Number(e.amount) || 0));
    }

    for (const [cat, curAmt] of curByCat.entries()) {
      const prevAmt = prevByCat.get(cat) || 0;
      if (prevAmt < 500) continue; // Ignore insignificant prior-month baselines
      const diff = curAmt - prevAmt;
      if (diff < 500) continue; // Ignore tiny absolute increases
      const pctIncrease = Math.round((diff / prevAmt) * 100);
      if (pctIncrease >= surgeThresholdPct) {
        alerts.push({
          dedupeKey: `surge_${params.currentMonthKey}_${cat}`,
          type: "unusual_spending",
          priority: pctIncrease >= 60 ? "high" : "medium",
          title: `${cat.charAt(0).toUpperCase() + cat.slice(1)} Spending Up ${pctIncrease}%`,
          message: `Your ${cat} expenses reached ₹${Math.round(curAmt).toLocaleString("en-IN")} vs ₹${Math.round(
            prevAmt
          ).toLocaleString("en-IN")} last month.`,
          actionUrl: "/expenses",
        });
      }
    }
  }

  // 2. Unusual single transaction detection (requires >= 4 prior transactions in category)
  if (prefs.unusualSpending !== false) {
    const allBaseline = [...params.previousMonthExpenses, ...params.currentMonthExpenses];
    const byCatAmounts = new Map<string, number[]>();
    for (const e of allBaseline) {
      const arr = byCatAmounts.get(e.category) || [];
      arr.push(Number(e.amount) || 0);
      byCatAmounts.set(e.category, arr);
    }

    for (const exp of params.currentMonthExpenses) {
      const list = byCatAmounts.get(exp.category) || [];
      if (list.length < 5) continue;
      const mean = list.reduce((s, v) => s + v, 0) / list.length;
      if (mean >= 200 && exp.amount >= mean * unusualMult && exp.amount >= 1500) {
        alerts.push({
          dedupeKey: `unusual_tx_${exp.id}`,
          type: "unusual_spending",
          priority: "medium",
          title: `Unusual ${exp.category} Expense Recorded`,
          message: `A transaction of ₹${Math.round(exp.amount).toLocaleString(
            "en-IN"
          )} is ${unusualMult}x+ above your typical ${exp.category} spend.`,
          actionUrl: "/expenses",
        });
      }
    }
  }

  // 3. Budget thresholds (80% / 100%)
  if (prefs.budgetAlerts !== false) {
    for (const b of params.budgets) {
      if (b.month !== params.currentMonthKey || b.limit <= 0) continue;
      const spent = params.currentMonthExpenses
        .filter(
          (e) => e.category === b.category && getISTMonthKeyFromDate(e.date) === b.month
        )
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const pct = Math.round((spent / b.limit) * 100);
      if (pct >= 100) {
        alerts.push({
          dedupeKey: `budget_100_${b.month}_${b.category}`,
          type: "budget_alert",
          priority: "high",
          title: `Monthly Budget Exceeded: ${b.category}`,
          message: `${b.category} spending is at ${pct}% (₹${Math.round(spent).toLocaleString(
            "en-IN"
          )} / ₹${Math.round(b.limit).toLocaleString("en-IN")}).`,
          actionUrl: "/budgets",
        });
      } else if (pct >= 80) {
        alerts.push({
          dedupeKey: `budget_80_${b.month}_${b.category}`,
          type: "budget_alert",
          priority: "medium",
          title: `Monthly Budget ${pct}% Utilized: ${b.category}`,
          message: `You have utilized ${pct}% of your ${b.category} budget for ${b.month}.`,
          actionUrl: "/budgets",
        });
      }
    }
  }

  // 4. Monthly savings below target (only when income exists and target > 0)
  const totalInc = params.currentMonthIncomes.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const totalExp = params.currentMonthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const netSavings = totalInc - totalExp;
  if (
    params.monthlySavingsTarget &&
    params.monthlySavingsTarget > 0 &&
    totalInc > 0 &&
    netSavings < params.monthlySavingsTarget
  ) {
    alerts.push({
      dedupeKey: `savings_below_target_${params.currentMonthKey}`,
      type: "monthly_report",
      priority: "medium",
      title: "Monthly Savings Below Target",
      message: `Current net savings (₹${Math.round(netSavings).toLocaleString(
        "en-IN"
      )}) is below your monthly target of ₹${Math.round(
        params.monthlySavingsTarget
      ).toLocaleString("en-IN")}.`,
      actionUrl: "/forecast",
    });
  }

  // 5. Financial goal behind schedule
  if (prefs.goalMilestones !== false) {
    const now = new Date();
    for (const g of params.goals) {
      if (g.status !== "active" || g.targetAmount <= 0) continue;
      const start = toSafeDate(g.startDate);
      const target = toSafeDate(g.targetDate);
      if (!start || !target) continue;
      const totalDays = Math.max(1, differenceInDays(target, start));
      const elapsedDays = Math.max(0, differenceInDays(now, start));
      if (elapsedDays < 14) continue; // Wait at least 2 weeks before flagging pace
      const expectedPct = Math.min(100, (elapsedDays / totalDays) * 100);
      const actualPct = Math.min(100, (g.currentSavedAmount / g.targetAmount) * 100);
      if (expectedPct - actualPct >= 20) {
        alerts.push({
          dedupeKey: `goal_behind_${params.currentMonthKey}_${g.id}`,
          type: "goal_milestone",
          priority: "low",
          title: `Goal Behind Schedule: ${g.name}`,
          message: `"${g.name}" is ${Math.round(actualPct)}% funded while ${Math.round(
            expectedPct
          )}% of its timeline has elapsed.`,
          actionUrl: "/goals",
        });
      }
    }
  }

  return alerts;
}
