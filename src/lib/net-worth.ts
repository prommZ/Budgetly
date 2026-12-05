import { Asset, Debt, Lend, ManualNetWorthItem, SavingsGoal, Wallet } from "@/types";
import { differenceInDays } from "date-fns";
import { toSafeDate } from "./date-utils";
import { roundAmount } from "./money";

export interface NetWorthBreakdown {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  assets: {
    walletsCashAndBank: number;
    gullakBalance: number;
    goalsBalance: number;
    portfolioValue: number;
    receivablesValue: number;
    manualAssetsValue: number;
  };
  liabilities: {
    debtsOutstanding: number;
    creditCardOutstanding: number;
    manualLiabilitiesValue: number;
  };
}

export function computeDebtRemaining(d: Debt): number {
  const P = Number(d.amount) || 0;
  const R = Number(d.interestRate) || 0;
  const startDate = toSafeDate(d.date);
  const endDate = toSafeDate(d.dueDate);
  const repaymentsList = d.repayments || [];
  const totalRepaid = repaymentsList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  if (!startDate || !endDate) {
    return Math.max(0, P - totalRepaid);
  }
  const durationInDays = differenceInDays(endDate, startDate);
  const T = Math.max(0.01, durationInDays / 365.25);
  const interest =
    d.interestType === "none"
      ? 0
      : d.interestType === "compound"
      ? P * Math.pow(1 + R / 100, T) - P
      : P * (R / 100) * T;
  return Math.max(0, roundAmount(P + interest - totalRepaid));
}

export function computeLendRemaining(l: Lend): number {
  const P = Number(l.amount) || 0;
  const R = Number(l.interestRate) || 0;
  const startDate = toSafeDate(l.date);
  const endDate = toSafeDate(l.returnDate);
  const repaymentsList = l.repayments || [];
  const totalPaid = repaymentsList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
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
  return Math.max(0, roundAmount(P + interest - totalPaid));
}

/**
 * Computes exact Net Worth without double-counting:
 * - If user has active Wallets, liquid cash comes from non-credit-card wallet balances
 *   (credit card negative/outstanding balances count under Liabilities).
 * - If no Wallets are configured yet, falls back to lifetimeCashFallback.
 * - Goal contributions transferred from wallets are tracked without double-counting if linked to a wallet,
 *   or summed from unlinked savings goals.
 */
export function calculateNetWorthBreakdown(params: {
  wallets: Wallet[];
  lifetimeCashFallback: number;
  gullakBalance: number;
  goals: SavingsGoal[];
  assets: Asset[];
  debts: Debt[];
  lends: Lend[];
  manualItems?: ManualNetWorthItem[];
}): NetWorthBreakdown {
  const activeWallets = params.wallets.filter((w) => !w.isArchived);

  let walletsCashAndBank = 0;
  let creditCardOutstanding = 0;

  if (activeWallets.length > 0) {
    for (const w of activeWallets) {
      const bal = Number(w.currentBalance) || 0;
      if (w.type === "credit_card") {
        // Negative balance or owed balance on credit card represents liability
        if (bal < 0) creditCardOutstanding += Math.abs(bal);
      } else {
        if (bal >= 0) {
          walletsCashAndBank += bal;
        } else {
          creditCardOutstanding += Math.abs(bal);
        }
      }
    }
  } else {
    walletsCashAndBank = Math.max(0, params.lifetimeCashFallback);
  }

  // Only include goals that are NOT already held inside a tracked wallet to prevent double-counting
  const unlinkedGoalsBalance = params.goals
    .filter((g) => !g.walletId)
    .reduce((sum, g) => sum + Math.max(0, Number(g.currentSavedAmount) || 0), 0);

  const portfolioValue = params.assets.reduce(
    (sum, a) => sum + Math.max(0, Number(a.currentValue) || 0),
    0
  );

  const receivablesValue = params.lends
    .filter((l) => l.status === "pending")
    .reduce((sum, l) => sum + computeLendRemaining(l), 0);

  const debtsOutstanding = params.debts
    .filter((d) => d.status === "pending")
    .reduce((sum, d) => sum + computeDebtRemaining(d), 0);

  const manualAssetsValue = (params.manualItems || [])
    .filter((m) => m.kind === "asset")
    .reduce((sum, m) => sum + Math.max(0, Number(m.amount) || 0), 0);

  const manualLiabilitiesValue = (params.manualItems || [])
    .filter((m) => m.kind === "liability")
    .reduce((sum, m) => sum + Math.max(0, Number(m.amount) || 0), 0);

  const totalAssets = roundAmount(
    walletsCashAndBank +
      params.gullakBalance +
      unlinkedGoalsBalance +
      portfolioValue +
      receivablesValue +
      manualAssetsValue
  );

  const totalLiabilities = roundAmount(
    debtsOutstanding + creditCardOutstanding + manualLiabilitiesValue
  );

  return {
    totalAssets,
    totalLiabilities,
    netWorth: roundAmount(totalAssets - totalLiabilities),
    assets: {
      walletsCashAndBank: roundAmount(walletsCashAndBank),
      gullakBalance: roundAmount(params.gullakBalance),
      goalsBalance: roundAmount(unlinkedGoalsBalance),
      portfolioValue: roundAmount(portfolioValue),
      receivablesValue: roundAmount(receivablesValue),
      manualAssetsValue: roundAmount(manualAssetsValue),
    },
    liabilities: {
      debtsOutstanding: roundAmount(debtsOutstanding),
      creditCardOutstanding: roundAmount(creditCardOutstanding),
      manualLiabilitiesValue: roundAmount(manualLiabilitiesValue),
    },
  };
}
