import { SplitExpense, SplitMethod, SplitParticipant, SplitSettlement, SplitShare } from "@/types";
import {
  fromMinorUnits,
  splitByPercentagesExact,
  splitBySharesExact,
  splitEquallyExact,
  toMinorUnits,
} from "./money";

/**
 * Computes exact split shares in minor units so shares always sum to totalAmount.
 */
export function computeSplitShares(params: {
  totalAmount: number;
  method: SplitMethod;
  participants: SplitParticipant[];
  customAmounts?: Record<string, number>;
  percentages?: Record<string, number>;
  shares?: Record<string, number>;
}): { shares: SplitShare[]; valid: boolean; error?: string } {
  const { totalAmount, method, participants } = params;
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { shares: [], valid: false, error: "Total amount must be positive." };
  }
  if (participants.length === 0) {
    return { shares: [], valid: false, error: "Select at least one participant." };
  }

  if (method === "equal") {
    const amounts = splitEquallyExact(totalAmount, participants.length);
    return {
      valid: true,
      shares: participants.map((p, idx) => ({
        participantId: p.id,
        participantName: p.name,
        amount: amounts[idx],
      })),
    };
  }

  if (method === "custom") {
    const rawAmounts = participants.map((p) => Number(params.customAmounts?.[p.id] || 0));
    const sumMinor = rawAmounts.reduce((s, a) => s + toMinorUnits(a), 0);
    const totalMinor = toMinorUnits(totalAmount);
    if (Math.abs(sumMinor - totalMinor) > 1) {
      return {
        shares: [],
        valid: false,
        error: `Custom amounts (${fromMinorUnits(sumMinor)}) must equal total (${totalAmount}).`,
      };
    }
    return {
      valid: true,
      shares: participants.map((p, idx) => ({
        participantId: p.id,
        participantName: p.name,
        amount: fromMinorUnits(toMinorUnits(rawAmounts[idx])),
      })),
    };
  }

  if (method === "percentage") {
    const pcts = participants.map((p) => Number(params.percentages?.[p.id] || 0));
    const pctSum = pcts.reduce((s, v) => s + v, 0);
    if (Math.abs(pctSum - 100) > 0.05) {
      return {
        shares: [],
        valid: false,
        error: `Percentages (${pctSum.toFixed(1)}%) must sum to 100%.`,
      };
    }
    const amounts = splitByPercentagesExact(totalAmount, pcts);
    return {
      valid: true,
      shares: participants.map((p, idx) => ({
        participantId: p.id,
        participantName: p.name,
        amount: amounts[idx],
        percentage: pcts[idx],
      })),
    };
  }

  // method === "shares"
  const shareWeights = participants.map((p) => Number(params.shares?.[p.id] || 0));
  if (shareWeights.every((w) => w <= 0)) {
    return {
      shares: [],
      valid: false,
      error: "At least one participant must have positive shares.",
    };
  }
  const amounts = splitBySharesExact(totalAmount, shareWeights);
  return {
    valid: true,
    shares: participants.map((p, idx) => ({
      participantId: p.id,
      participantName: p.name,
      amount: amounts[idx],
      shares: shareWeights[idx],
    })),
  };
}

export interface SimplifiedDebtEdge {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

/**
 * Computes net participant balances and minimal simplified settlement suggestions
 * ("who owes whom") across all group expenses and completed settlements.
 * Positive balance = owed money (creditor); negative = owes money (debtor).
 */
export function computeGroupBalances(
  participants: SplitParticipant[],
  expenses: SplitExpense[],
  settlements: SplitSettlement[]
): {
  netBalances: Record<string, number>;
  simplifiedDebts: SimplifiedDebtEdge[];
} {
  const minorMap = new Map<string, number>();
  const nameMap = new Map<string, string>();

  for (const p of participants) {
    minorMap.set(p.id, 0);
    nameMap.set(p.id, p.name);
  }

  for (const exp of expenses) {
    const payerId = exp.paidByParticipantId;
    minorMap.set(payerId, (minorMap.get(payerId) || 0) + toMinorUnits(exp.totalAmount));

    // Normalize shares whether stored as SplitShare[] or legacy { participantId: amount } map
    const rawShares = (exp as unknown as { shares?: unknown }).shares;
    const normalizedShares: SplitShare[] = Array.isArray(rawShares)
      ? rawShares
      : rawShares && typeof rawShares === "object"
      ? Object.entries(rawShares as Record<string, unknown>).map(([participantId, amt]) => ({
          participantId,
          participantName: nameMap.get(participantId) || participantId,
          amount: Number(amt) || 0,
        }))
      : [];

    for (const share of normalizedShares) {
      minorMap.set(
        share.participantId,
        (minorMap.get(share.participantId) || 0) - toMinorUnits(share.amount)
      );
      if (!nameMap.has(share.participantId)) {
        nameMap.set(share.participantId, share.participantName);
      }
    }
  }

  for (const st of settlements) {
    if (st.status !== "completed") continue;
    // When `from` pays `to`, `from`'s balance increases (less debt) and `to`'s decreases (received)
    const amtMinor = toMinorUnits(st.amount);
    minorMap.set(st.fromParticipantId, (minorMap.get(st.fromParticipantId) || 0) + amtMinor);
    minorMap.set(st.toParticipantId, (minorMap.get(st.toParticipantId) || 0) - amtMinor);
  }

  const netBalances: Record<string, number> = {};
  const debtors: { id: string; name: string; minor: number }[] = [];
  const creditors: { id: string; name: string; minor: number }[] = [];

  for (const [id, minor] of minorMap.entries()) {
    netBalances[id] = fromMinorUnits(minor);
    if (minor < -1) {
      debtors.push({ id, name: nameMap.get(id) || id, minor: -minor });
    } else if (minor > 1) {
      creditors.push({ id, name: nameMap.get(id) || id, minor });
    }
  }

  debtors.sort((a, b) => b.minor - a.minor);
  creditors.sort((a, b) => b.minor - a.minor);

  const simplifiedDebts: SimplifiedDebtEdge[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const payMinor = Math.min(debtors[i].minor, creditors[j].minor);
    if (payMinor > 0) {
      simplifiedDebts.push({
        fromId: debtors[i].id,
        fromName: debtors[i].name,
        toId: creditors[j].id,
        toName: creditors[j].name,
        amount: fromMinorUnits(payMinor),
      });
    }
    debtors[i].minor -= payMinor;
    creditors[j].minor -= payMinor;
    if (debtors[i].minor <= 1) i += 1;
    if (creditors[j].minor <= 1) j += 1;
  }

  return { netBalances, simplifiedDebts };
}
