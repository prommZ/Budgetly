import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getISTLastNMonthsBounds,
  getISTYearMonth,
  isWithinISTBounds,
  toSafeDate,
} from "@/lib/date-utils";
import { roundAmount } from "@/lib/money";
import { normalizeMonthlySubscriptionCost } from "@/lib/health-score";
import { computeDebtRemaining, computeLendRemaining } from "@/lib/net-worth";

const chatRequestSchema = z.object({
  question: z.string().trim().min(1, "Question cannot be empty").max(1000, "Question too long"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(2000),
      })
    )
    .max(10)
    .optional(),
});

// Simple per-user sliding window rate limiter (20 requests / 60s)
const rateBucket = new Map<string, number[]>();
function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (rateBucket.get(uid) || []).filter((ts) => ts > windowStart);
  if (recent.length >= 20) {
    rateBucket.set(uid, recent);
    return false;
  }
  recent.push(now);
  rateBucket.set(uid, recent);
  return true;
}

const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
const AUTH_EMULATOR_URL =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
const FIRESTORE_EMULATOR_ORIGIN = `http://${
  process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1"
}:${process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT || "8080"}`;

async function verifyFirebaseIdToken(
  idToken: string,
  apiKey: string
): Promise<{ uid: string; email?: string } | null> {
  try {
    const baseUrl = USE_EMULATORS
      ? `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:lookup`
      : "https://identitytoolkit.googleapis.com/v1/accounts:lookup";
    const res = await fetch(
      `${baseUrl}?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;
    return { uid: String(user.localId), email: user.email };
  } catch {
    return null;
  }
}

// Decode Firestore REST Value into plain JS value
function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return null;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("timestampValue" in val) return val.timestampValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

async function fetchUserSubcollection(
  projectId: string,
  uid: string,
  subcollection: string,
  idToken: string
): Promise<any[]> {
  try {
    const fsHost = USE_EMULATORS ? FIRESTORE_EMULATOR_ORIGIN : "https://firestore.googleapis.com";
    const url = `${fsHost}/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/(default)/documents/users/${encodeURIComponent(uid)}/${encodeURIComponent(
      subcollection
    )}?pageSize=300`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.documents || []).map((doc: any) => {
      const id = String(doc.name || "").split("/").pop() || "";
      const out: Record<string, any> = { id };
      for (const [k, v] of Object.entries(doc.fields || {})) {
        out[k] = decodeFirestoreValue(v);
      }
      return out;
    });
  } catch {
    return [];
  }
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!idToken) {
    return NextResponse.json({ error: "Authentication token required" }, { status: 401 });
  }

  const firebaseApiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (USE_EMULATORS ? "demo-budgetly-key" : undefined);
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (USE_EMULATORS ? "budgetly-test" : undefined);
  if (!firebaseApiKey || !projectId) {
    return NextResponse.json(
      { error: "Firebase project configuration is incomplete on server." },
      { status: 500 }
    );
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken, firebaseApiKey);
  if (!verifiedUser) {
    return NextResponse.json({ error: "Invalid or expired authentication token" }, { status: 401 });
  }

  if (!checkRateLimit(verifiedUser.uid)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a minute before sending more queries." },
      { status: 429 }
    );
  }

  let parsedBody: z.infer<typeof chatRequestSchema>;
  try {
    const body = await req.json();
    parsedBody = chatRequestSchema.parse(body);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.errors?.[0]?.message || "Invalid request payload" },
      { status: 400 }
    );
  }

  const qLower = parsedBody.question.toLowerCase();
  const uid = verifiedUser.uid;

  // Retrieve only the collections relevant to the user's question
  const needExpenses =
    /spend|spent|expense|food|rent|travel|medical|shopping|budget|save|saving|afford|month|food|category|pattern|unusual/.test(
      qLower
    ) || true; // core monthly context
  const needIncome = /income|earn|salary|save|saving|afford|rate|month|compare|net worth/.test(
    qLower
  );
  const needBudgets = /budget|limit|category|save/.test(qLower);
  const needBills = /bill|emi|due|upcoming|afford|obligation/.test(qLower);
  const needSubs = /sub|netflix|spotify|renew|annual|recurring/.test(qLower);
  const needGoals = /goal|behind|schedule|target|emergency|save/.test(qLower);
  const needWealth = /net worth|debt|loan|asset|portfolio|afford|lending|gullak|wallet/.test(qLower);

  const [
    expenses,
    incomes,
    budgets,
    bills,
    subscriptions,
    goals,
    wallets,
    debts,
    lends,
    assets,
    gullakDocs,
  ] = await Promise.all([
    needExpenses ? fetchUserSubcollection(projectId, uid, "expenses", idToken) : Promise.resolve([]),
    needIncome ? fetchUserSubcollection(projectId, uid, "income", idToken) : Promise.resolve([]),
    needBudgets ? fetchUserSubcollection(projectId, uid, "budgets", idToken) : Promise.resolve([]),
    needBills ? fetchUserSubcollection(projectId, uid, "bills", idToken) : Promise.resolve([]),
    needSubs ? fetchUserSubcollection(projectId, uid, "subscriptions", idToken) : Promise.resolve([]),
    needGoals ? fetchUserSubcollection(projectId, uid, "savings_goals", idToken) : Promise.resolve([]),
    needWealth ? fetchUserSubcollection(projectId, uid, "wallets", idToken) : Promise.resolve([]),
    needWealth ? fetchUserSubcollection(projectId, uid, "debts", idToken) : Promise.resolve([]),
    needWealth ? fetchUserSubcollection(projectId, uid, "lends", idToken) : Promise.resolve([]),
    needWealth ? fetchUserSubcollection(projectId, uid, "assets", idToken) : Promise.resolve([]),
    needWealth ? fetchUserSubcollection(projectId, uid, "gullak_config", idToken) : Promise.resolve([]),
  ]);

  // Deterministic calculations in IST
  const currentMonth = getISTYearMonth();
  const currentBounds = getISTLastNMonthsBounds(1);
  const threeMonthBounds = getISTLastNMonthsBounds(3);

  const thisMonthExpenses = expenses.filter((e) =>
    isWithinISTBounds(e.date, currentBounds.start, currentBounds.endExclusive)
  );
  const thisMonthIncomes = incomes.filter((i) =>
    isWithinISTBounds(i.date, currentBounds.start, currentBounds.endExclusive)
  );
  const lastThreeMonthsExpenses = expenses.filter((e) =>
    isWithinISTBounds(e.date, threeMonthBounds.start, threeMonthBounds.endExclusive)
  );

  const totalSpentThisMonth = roundAmount(
    thisMonthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0)
  );
  const totalIncomeThisMonth = roundAmount(
    thisMonthIncomes.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  );
  const netSavingsThisMonth = roundAmount(totalIncomeThisMonth - totalSpentThisMonth);
  const savingsRatePct =
    totalIncomeThisMonth > 0
      ? Math.round((netSavingsThisMonth / totalIncomeThisMonth) * 1000) / 10
      : 0;

  const categoryTotalsThisMonth: Record<string, number> = {};
  for (const e of thisMonthExpenses) {
    const cat = String(e.category || "other");
    categoryTotalsThisMonth[cat] = roundAmount(
      (categoryTotalsThisMonth[cat] || 0) + (Number(e.amount) || 0)
    );
  }
  const sortedCategories = Object.entries(categoryTotalsThisMonth)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const foodLast3Months = roundAmount(
    lastThreeMonthsExpenses
      .filter((e) => e.category === "food")
      .reduce((s, e) => s + (Number(e.amount) || 0), 0)
  );

  const category3MonthTotals: Record<string, number> = {};
  for (const e of lastThreeMonthsExpenses) {
    const cat = String(e.category || "other");
    category3MonthTotals[cat] = roundAmount(
      (category3MonthTotals[cat] || 0) + (Number(e.amount) || 0)
    );
  }

  const activeSubs = subscriptions.filter((s) => s.status === "active");
  const monthlySubCost = normalizeMonthlySubscriptionCost(activeSubs);
  const annualSubCost = roundAmount(monthlySubCost * 12);

  const upcomingBills = bills
    .filter((b) => b.status !== "paid")
    .map((b) => ({
      name: b.billName,
      amount: Number(b.amount) || 0,
      dueDate: toSafeDate(b.dueDate)?.toISOString().slice(0, 10) || "Unknown",
      status: b.status,
    }));

  const behindScheduleGoals = goals
    .filter((g) => {
      if (g.status !== "active" || !g.targetAmount) return false;
      const start = toSafeDate(g.startDate);
      const target = toSafeDate(g.targetDate);
      if (!start || !target) return false;
      const totalMs = Math.max(1, target.getTime() - start.getTime());
      const elapsedPct = Math.min(100, Math.max(0, ((Date.now() - start.getTime()) / totalMs) * 100));
      const actualPct = Math.min(100, ((Number(g.currentSavedAmount) || 0) / Number(g.targetAmount)) * 100);
      return elapsedPct - actualPct >= 15;
    })
    .map((g) => ({
      name: g.name,
      saved: Number(g.currentSavedAmount) || 0,
      target: Number(g.targetAmount) || 0,
    }));

  const outstandingDebt = roundAmount(
    debts.filter((d) => d.status === "pending").reduce((s, d) => s + computeDebtRemaining(d), 0)
  );
  const outstandingLend = roundAmount(
    lends.filter((l) => l.status === "pending").reduce((s, l) => s + computeLendRemaining(l), 0)
  );
  const portfolioVal = roundAmount(
    assets.reduce((s, a) => s + (Number(a.currentValue) || 0), 0)
  );
  const gullakVal = roundAmount(Number(gullakDocs[0]?.currentSavings || 0));
  const walletsLiquid = roundAmount(
    wallets
      .filter((w) => !w.isArchived && w.type !== "credit_card")
      .reduce((s, w) => s + (Number(w.currentBalance) || 0), 0)
  );
  const netWorthEstimate = roundAmount(
    walletsLiquid + gullakVal + portfolioVal + outstandingLend - outstandingDebt
  );

  const deterministicSummary = {
    activeMonth: currentMonth.label,
    totalIncomeThisMonth,
    totalSpentThisMonth,
    netSavingsThisMonth,
    savingsRatePct,
    topSpendingCategoriesThisMonth: sortedCategories,
    lastThreeMonthsCategoryTotals: category3MonthTotals,
    foodLast3Months,
    activeSubscriptionsCount: activeSubs.length,
    monthlySubscriptionCost: monthlySubCost,
    annualSubscriptionCost: annualSubCost,
    upcomingBillsCount: upcomingBills.length,
    upcomingBillsTotal: roundAmount(upcomingBills.reduce((s, b) => s + b.amount, 0)),
    upcomingBillsSample: upcomingBills.slice(0, 5),
    activeBudgetsCount: budgets.filter((b) => b.month === currentMonth.monthKey).length,
    goalsBehindSchedule: behindScheduleGoals,
    netWorthEstimate,
    walletsLiquidBalance: walletsLiquid,
    gullakBalance: gullakVal,
    portfolioValue: portfolioVal,
    outstandingDebt,
    outstandingLending: outstandingLend,
  };

  // Build helpful structured UI cards & chart data deterministically
  const cards = [
    {
      title: `${currentMonth.label} Spend`,
      value: formatInr(totalSpentThisMonth),
      subtitle: sortedCategories[0]
        ? `Top: ${sortedCategories[0].name} (${formatInr(sortedCategories[0].value)})`
        : "No expenses yet",
      tone: "neutral" as const,
    },
    {
      title: `${currentMonth.label} Savings`,
      value: formatInr(netSavingsThisMonth),
      subtitle: `${savingsRatePct}% savings rate`,
      tone: (netSavingsThisMonth >= 0 ? "positive" : "negative") as "positive" | "negative",
    },
    {
      title: "Subscriptions (Annual)",
      value: formatInr(annualSubCost),
      subtitle: `${activeSubs.length} active (${formatInr(monthlySubCost)}/mo)`,
      tone: "neutral" as const,
    },
    {
      title: "Net Worth & Debt",
      value: formatInr(netWorthEstimate),
      subtitle: `Debt: ${formatInr(outstandingDebt)}`,
      tone: (outstandingDebt > 0 ? "warning" : "positive") as "warning" | "positive",
    },
  ];

  const chartData = sortedCategories.slice(0, 6);

  // Build deterministic fallback answer in case external LLM API key is not configured
  const buildDeterministicAnswer = () => {
    const parts: string[] = [
      `Here is a deterministic summary from your Budgetly records for **${currentMonth.label}**:`,
      `• **Income**: ${formatInr(totalIncomeThisMonth)} | **Expenses**: ${formatInr(
        totalSpentThisMonth
      )} | **Net Savings**: ${formatInr(netSavingsThisMonth)} (${savingsRatePct}%)`,
    ];
    if (sortedCategories.length > 0) {
      parts.push(
        `• **Biggest Spending Category**: ${sortedCategories[0].name} (${formatInr(
          sortedCategories[0].value
        )})`
      );
    }
    if (/food/.test(qLower) && /3|three/.test(qLower)) {
      parts.push(`• **Food Spending (Last 3 Months)**: ${formatInr(foodLast3Months)}`);
    }
    if (/sub|annual/.test(qLower)) {
      parts.push(
        `• **Subscriptions**: ${activeSubs.length} active subscriptions costing ${formatInr(
          monthlySubCost
        )}/month (${formatInr(annualSubCost)}/year).`
      );
    }
    if (/bill|upcoming|emi/.test(qLower)) {
      parts.push(
        `• **Upcoming Bills/EMIs**: ${upcomingBills.length} unpaid obligations totaling ${formatInr(
          deterministicSummary.upcomingBillsTotal
        )}.`
      );
    }
    if (/net worth|debt|loan/.test(qLower)) {
      parts.push(
        `• **Net Worth**: ${formatInr(netWorthEstimate)} (Wallets ${formatInr(
          walletsLiquid
        )} + Portfolio ${formatInr(portfolioVal)} + Gullak ${formatInr(
          gullakVal
        )} + Receivables ${formatInr(outstandingLend)} − Debt ${formatInr(outstandingDebt)}).`
      );
    }
    if (/goal|behind/.test(qLower)) {
      parts.push(
        behindScheduleGoals.length > 0
          ? `• **Goals Behind Schedule**: ${behindScheduleGoals
              .map((g) => `${g.name} (${formatInr(g.saved)}/${formatInr(g.target)})`)
              .join(", ")}`
          : "• **Savings Goals**: No active goals are currently flagged as behind schedule."
      );
    }
    return parts.join("\n");
  };

  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!geminiKey && !openaiKey) {
    return NextResponse.json({
      configured: false,
      provider: "deterministic-fallback",
      configMessage:
        "External LLM API key is not configured (set GEMINI_API_KEY or OPENAI_API_KEY in .env). Showing verified deterministic metrics from your account.",
      answer: buildDeterministicAnswer(),
      cards,
      chartData,
    });
  }

  const systemInstruction = `You are Budgetly AI, a helpful personal finance assistant.
STRICT RULES:
1. Use ONLY the verified deterministic financial figures provided in the JSON summary below. NEVER invent, guess, or alter numbers.
2. You cannot execute financial transactions or modify user records.
3. Keep answers clear, concise, actionable, and formatted in markdown with Indian Rupee (₹) formatting where appropriate.
4. If data needed for the question is zero or missing in the summary, state that honestly.`;

  const userPayload = `Deterministic Financial Summary:\n${JSON.stringify(
    deterministicSummary,
    null,
    2
  )}\n\nUser Question: ${parsedBody.question}`;

  // Prefer Gemini if GEMINI_API_KEY is configured
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: userPayload }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return NextResponse.json({
            configured: true,
            provider: "gemini",
            answer: text,
            cards,
            chartData,
          });
        }
      }
    } catch (err) {
      console.error("Gemini API error:", err);
    }
  }

  // Fallback to OpenAI if OPENAI_API_KEY is configured
  if (openaiKey) {
    try {
      const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userPayload },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) {
          return NextResponse.json({
            configured: true,
            provider: "openai",
            answer: text,
            cards,
            chartData,
          });
        }
      }
    } catch (err) {
      console.error("OpenAI API error:", err);
    }
  }

  return NextResponse.json({
    configured: false,
    provider: "deterministic-fallback",
    configMessage:
      "Configured LLM request failed or timed out. Showing verified deterministic summary instead.",
    answer: buildDeterministicAnswer(),
    cards,
    chartData,
  });
}
