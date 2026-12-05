import { Asset, Debt, GullakTransaction, Lend } from "@/types";
import { toSafeDate } from "./date-utils";
import { roundAmount } from "./money";
import { addDays, addMonths, addWeeks, addYears, differenceInDays, isAfter, isBefore } from "date-fns";

export interface DebtCalculationDetails {
  principal: number;
  interest: number;
  totalPayable: number;
  totalRepaid: number;
  outstandingBalance: number;
  remainingInterest: number;
  remainingPrincipal: number;
  progressPercent: number;
  emiAmount: number;
  paymentsRemaining: number;
  nextPaymentDate: Date | null;
  durationInDays: number;
  isOverdue: boolean;
  isUpcoming: boolean;
}

export interface LendCalculationDetails {
  principal: number;
  interest: number;
  totalReturn: number;
  totalPaid: number;
  outstandingBalance: number;
  remainingInterest: number;
  remainingPrincipal: number;
  progressPercent: number;
  emiAmount: number;
  paymentsRemaining: number;
  nextPaymentDate: Date | null;
  durationInDays: number;
}

function advanceCycleDate(
  baseDate: Date,
  frequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly"
): Date {
  if (frequency === "daily") return addDays(baseDate, 1);
  if (frequency === "weekly") return addWeeks(baseDate, 1);
  if (frequency === "quarterly") return addMonths(baseDate, 3);
  if (frequency === "yearly") return addYears(baseDate, 1);
  return addMonths(baseDate, 1);
}

function getCyclesPerYear(
  frequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly"
): number {
  if (frequency === "daily") return 365;
  if (frequency === "weekly") return 52;
  if (frequency === "quarterly") return 4;
  if (frequency === "yearly") return 1;
  return 12;
}

export function computeDebtDetails(
  debt: Debt,
  referenceDate: Date = new Date()
): DebtCalculationDetails {
  const P = roundAmount(Number(debt.amount) || 0);
  const R = Number(debt.interestRate) || 0;
  const startDate = toSafeDate(debt.date);
  const endDate = toSafeDate(debt.dueDate);
  const repaymentsList = debt.repayments || [];

  const durationInDays =
    startDate && endDate ? Math.max(0, differenceInDays(endDate, startDate)) : 0;
  const T = Math.max(0.01, durationInDays / 365.25);

  const interest =
    debt.interestType === "none"
      ? 0
      : debt.interestType === "compound"
      ? roundAmount(P * Math.pow(1 + R / 100, T) - P)
      : roundAmount(P * (R / 100) * T);

  const totalPayable = roundAmount(P + interest);
  const totalRepaid = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
  );
  const outstandingBalance = roundAmount(Math.max(0, totalPayable - totalRepaid));

  const paidInterest = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.interestPortion) || 0), 0)
  );
  const paidPrincipal = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.principalPortion) || 0), 0)
  );

  const remainingInterest = roundAmount(Math.max(0, interest - paidInterest));
  const remainingPrincipal = roundAmount(Math.max(0, P - paidPrincipal));

  const progressPercent =
    totalPayable > 0 ? Math.min(100, Math.round((totalRepaid / totalPayable) * 100)) : 0;

  const totalCycles = Math.max(1, Math.round(T * getCyclesPerYear(debt.repaymentFrequency)));
  const emiAmount = roundAmount(totalPayable / totalCycles);
  const paymentsRemaining =
    emiAmount > 0 ? Math.max(0, Math.ceil(outstandingBalance / emiAmount)) : 0;

  let nextPaymentDate: Date | null = startDate;
  if (repaymentsList.length > 0) {
    const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
    if (lastRepayDate) nextPaymentDate = lastRepayDate;
  }
  if (nextPaymentDate) {
    nextPaymentDate = advanceCycleDate(nextPaymentDate, debt.repaymentFrequency);
  }

  return {
    principal: P,
    interest,
    totalPayable,
    totalRepaid,
    outstandingBalance,
    remainingInterest,
    remainingPrincipal,
    progressPercent,
    emiAmount,
    paymentsRemaining,
    nextPaymentDate,
    durationInDays,
    isOverdue: !!(endDate && isAfter(referenceDate, endDate) && outstandingBalance > 0),
    isUpcoming: !!(
      nextPaymentDate &&
      isBefore(referenceDate, nextPaymentDate) &&
      differenceInDays(nextPaymentDate, referenceDate) <= 3 &&
      outstandingBalance > 0
    ),
  };
}

export function computeLendDetails(lend: Lend): LendCalculationDetails {
  const P = roundAmount(Number(lend.amount) || 0);
  const R = Number(lend.interestRate) || 0;
  const startDate = toSafeDate(lend.date);
  const endDate = toSafeDate(lend.returnDate);
  const repaymentsList = lend.repayments || [];

  const durationInDays =
    startDate && endDate ? Math.max(0, differenceInDays(endDate, startDate)) : 0;
  const T = Math.max(0.01, durationInDays / 365.25);

  const interest =
    lend.interestType === "none"
      ? 0
      : lend.interestType === "compound"
      ? roundAmount(P * Math.pow(1 + R / 100, T) - P)
      : roundAmount(P * (R / 100) * T);

  const totalReturn = roundAmount(P + interest);
  const totalPaid = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
  );
  const outstandingBalance = roundAmount(Math.max(0, totalReturn - totalPaid));

  const paidInterest = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.interestPortion) || 0), 0)
  );
  const paidPrincipal = roundAmount(
    repaymentsList.reduce((sum, r) => sum + (Number(r.principalPortion) || 0), 0)
  );

  const remainingInterest = roundAmount(Math.max(0, interest - paidInterest));
  const remainingPrincipal = roundAmount(Math.max(0, P - paidPrincipal));

  const progressPercent =
    totalReturn > 0 ? Math.min(100, Math.round((totalPaid / totalReturn) * 100)) : 0;

  const totalCycles = Math.max(1, Math.round(T * getCyclesPerYear(lend.repaymentFrequency)));
  const emiAmount = roundAmount(totalReturn / totalCycles);
  const paymentsRemaining =
    emiAmount > 0 ? Math.max(0, Math.ceil(outstandingBalance / emiAmount)) : 0;

  let nextPaymentDate: Date | null = startDate;
  if (repaymentsList.length > 0) {
    const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
    if (lastRepayDate) nextPaymentDate = lastRepayDate;
  }
  if (nextPaymentDate) {
    nextPaymentDate = advanceCycleDate(nextPaymentDate, lend.repaymentFrequency);
  }

  return {
    principal: P,
    interest,
    totalReturn,
    totalPaid,
    outstandingBalance,
    remainingInterest,
    remainingPrincipal,
    progressPercent,
    emiAmount,
    paymentsRemaining,
    nextPaymentDate,
    durationInDays,
  };
}

export function computePortfolioSummary(assets: Asset[]) {
  const totalInvested = roundAmount(
    assets.reduce((sum, a) => sum + (Number(a.investmentAmount) || 0), 0)
  );
  const totalCurrentValue = roundAmount(
    assets.reduce((sum, a) => sum + (Number(a.currentValue) || 0), 0)
  );
  const totalGainLoss = roundAmount(totalCurrentValue - totalInvested);
  const returnPercentage =
    totalInvested > 0 ? Math.round((totalGainLoss / totalInvested) * 1000) / 10 : 0;
  return {
    totalInvested,
    totalCurrentValue,
    totalGainLoss,
    returnPercentage,
  };
}

export function computeGullakSummary(transactions: GullakTransaction[]) {
  const active = transactions.filter((t) => !t.isDeleted);
  const totalDeposits = roundAmount(
    active.filter((t) => t.type === "deposit").reduce((s, t) => s + (Number(t.amount) || 0), 0)
  );
  const totalWithdrawals = roundAmount(
    active.filter((t) => t.type === "withdrawal").reduce((s, t) => s + (Number(t.amount) || 0), 0)
  );
  const netBalance = roundAmount(Math.max(0, totalDeposits - totalWithdrawals));
  return {
    totalDeposits,
    totalWithdrawals,
    netBalance,
    transactionCount: active.length,
  };
}
