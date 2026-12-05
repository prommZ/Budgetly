import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase/firestore";
import {
  getISTMonthBounds,
  getISTMonthKeyFromDate,
  isWithinISTBounds,
  toSafeDate,
  toSafeMillis,
} from "@/lib/date-utils";
import {
  roundAmount,
  splitByPercentagesExact,
  splitBySharesExact,
  splitEquallyExact,
  sumAmounts,
} from "@/lib/money";
import {
  calculateBudgetSummary,
  calculateExpenseBreakdown,
  calculateIncomeBreakdown,
  calculatePeriodFinancialSummary,
} from "@/lib/financial-calculations";
import {
  computeDebtDetails,
  computeGullakSummary,
  computeLendDetails,
  computePortfolioSummary,
} from "@/lib/debt-lending-calculations";
import {
  buildCSVContent,
  buildExcelWorkbook,
  buildPDFDocument,
  ReportExportPayload,
} from "@/lib/report-generator";
import { calculateFinancialHealthScore } from "@/lib/health-score";
import { calculateNetWorthBreakdown } from "@/lib/net-worth";
import { computeGroupBalances, computeSplitShares } from "@/lib/split-logic";
import { buildImportPreview, autoDetectCsvMapping, parseCsvMatrix } from "@/lib/csv-import";
import { detectDuplicateReceiptExpense, parseReceiptText } from "@/lib/receipt-parser";
import { computeCashflowForecast } from "@/lib/forecasting";
import { convertCurrencyAmount } from "@/lib/currency";
import { evaluateSmartSpendingAlerts } from "@/lib/spending-alerts";
import { evaluateNoSpendChallenge } from "@/lib/gamification";
import { buildYearlyWrappedSummary } from "@/lib/wrapped";
import { Budget, Debt, Expense, Income, Lend, NoSpendChallenge } from "@/types";

function ts(iso: string): Timestamp {
  return Timestamp.fromDate(new Date(iso));
}

describe("Date Handling & Monthly Boundaries (IST)", () => {
  it("handles Timestamp, Date, ISO string, serialized Timestamp, and invalid values safely", () => {
    const t = ts("2026-12-05T10:00:00Z");
    expect(toSafeMillis(t)).toBe(t.toMillis());
    expect(toSafeMillis(new Date("2026-12-05T10:00:00Z"))).toBe(t.toMillis());
    expect(toSafeMillis("2026-12-05T10:00:00Z")).toBe(t.toMillis());
    expect(toSafeMillis({ _seconds: 1796464800, _nanoseconds: 0 })).toBe(1796464800000);
    expect(toSafeDate(null)).toBeNull();
    expect(toSafeDate("not-a-date")).toBeNull();
  });

  it("isolates December 2026 and January 2027 strictly in Asia/Kolkata", () => {
    const dec = getISTMonthBounds(2026, 12);
    const jan = getISTMonthBounds(2027, 1);

    // 2026-12-31 23:30 IST = 2026-12-31 18:00 UTC -> belongs to December 2026
    const decLate = new Date("2026-12-31T18:00:00Z");
    // 2027-01-01 00:15 IST = 2026-12-31 18:45 UTC -> belongs to January 2027
    const janEarly = new Date("2026-12-31T18:45:00Z");

    expect(isWithinISTBounds(decLate, dec.start, dec.endExclusive)).toBe(true);
    expect(isWithinISTBounds(decLate, jan.start, jan.endExclusive)).toBe(false);
    expect(isWithinISTBounds(janEarly, dec.start, dec.endExclusive)).toBe(false);
    expect(isWithinISTBounds(janEarly, jan.start, jan.endExclusive)).toBe(true);
    expect(getISTMonthKeyFromDate(janEarly)).toBe("2027-01");
  });
});

describe("Monetary Precision & Monthly Budget Renewal", () => {
  it("avoids floating point errors on sums and exact splits", () => {
    expect(sumAmounts([0.1, 0.2, 19.99])).toBe(20.29);
    const eq = splitEquallyExact(100, 3);
    expect(eq).toEqual([33.34, 33.33, 33.33]);
    expect(sumAmounts(eq)).toBe(100);

    const shares = splitBySharesExact(1000, [1, 2, 1]);
    expect(shares).toEqual([250, 500, 250]);

    const pcts = splitByPercentagesExact(3000, [50, 25, 25]);
    expect(pcts).toEqual([1500, 750, 750]);
  });

  it("starts fresh budget cycle in January without leaking December expenses", () => {
    const decExp: Expense = {
      id: "e1",
      amount: 4500,
      category: "food",
      date: ts("2026-12-15T12:00:00+05:30"),
      notes: "Groceries",
      createdAt: ts("2026-12-15T12:00:00+05:30"),
    };
    const decBudget: Budget = {
      id: "2026-12_food",
      category: "food",
      limit: 5000,
      spent: 0,
      month: "2026-12",
      createdAt: ts("2026-12-01T00:00:00+05:30"),
    };

    const janSummary = calculatePeriodFinancialSummary([], [], [decBudget], ["2027-01"]);
    expect(janSummary.budgetAllocated).toBe(0);
    expect(janSummary.totalExpenses).toBe(0);

    const decSummary = calculateBudgetSummary([decBudget], [decExp], ["2026-12"]);
    expect(decSummary.allocated).toBe(5000);
    expect(decSummary.utilized).toBe(4500);
    expect(decSummary.remaining).toBe(500);
  });
});

describe("Net Worth & Financial Health Score", () => {
  it("excludes wallet-linked goals to avoid double counting and counts credit card negative balance as liability", () => {
    const nw = calculateNetWorthBreakdown({
      wallets: [
        {
          id: "w1",
          name: "HDFC",
          type: "savings_account",
          currency: "INR",
          startingBalance: 50000,
          currentBalance: 50000,
          createdAt: ts("2026-12-01T00:00:00Z"),
        },
        {
          id: "w2",
          name: "Card",
          type: "credit_card",
          currency: "INR",
          startingBalance: 0,
          currentBalance: -10000,
          createdAt: ts("2026-12-01T00:00:00Z"),
        },
      ],
      lifetimeCashFallback: 999999,
      gullakBalance: 20000,
      goals: [
        {
          id: "g1",
          name: "Laptop",
          targetAmount: 60000,
          currentSavedAmount: 15000,
          walletId: "w1", // held in w1 -> should NOT be double counted
          startDate: ts("2026-12-01T00:00:00Z"),
          targetDate: ts("2027-06-01T00:00:00Z"),
          priority: "high",
          category: "Tech",
          status: "active",
          createdAt: ts("2026-12-01T00:00:00Z"),
        },
      ],
      assets: [],
      debts: [],
      lends: [],
    });

    expect(nw.totalAssets).toBe(70000); // 50k HDFC + 20k Gullak
    expect(nw.totalLiabilities).toBe(10000);
    expect(nw.netWorth).toBe(60000);
  });

  it("computes deterministic 6-factor Financial Health Score with insufficient data warning when income=0", () => {
    const report = calculateFinancialHealthScore({
      monthlyIncome: 0,
      monthlyExpenses: 5000,
      outstandingDebt: 0,
      liquidSafetyNet: 30000,
      essentialMonthlyBurn: 5000,
      budgets: [],
      budgetUtilizedByCategory: new Map(),
      monthlySubscriptionsCost: 500,
      monthlyBillsDueAmount: 1000,
      goals: [],
    });

    expect(report.totalScore).toBeGreaterThanOrEqual(0);
    expect(report.totalScore).toBeLessThanOrEqual(100);
    expect(report.hasInsufficientData).toBe(true);
    expect(report.factors).toHaveLength(6);
  });
});

describe("Split Expense Manager & Settlements", () => {
  it("computes equal split and simplifies who owes whom accurately", () => {
    const participants = [
      { id: "a", name: "Friend A", isSelf: true },
      { id: "b", name: "Friend B" },
      { id: "c", name: "Friend C" },
    ];
    const split = computeSplitShares({
      totalAmount: 3000,
      method: "equal",
      participants,
    });
    expect(split.valid).toBe(true);
    expect(split.shares.map((s) => s.amount)).toEqual([1000, 1000, 1000]);

    const balances = computeGroupBalances(
      participants,
      [
        {
          id: "se1",
          groupId: "g1",
          title: "Hotel",
          totalAmount: 3000,
          date: ts("2026-12-05T12:00:00+05:30"),
          category: "travel",
          paidByParticipantId: "a",
          splitMethod: "equal",
          shares: split.shares,
          userShareAmount: 1000,
          createdAt: ts("2026-12-05T12:00:00+05:30"),
        },
      ],
      []
    );
    expect(balances.netBalances.a).toBe(2000);
    expect(balances.netBalances.b).toBe(-1000);
    expect(balances.netBalances.c).toBe(-1000);
    expect(balances.simplifiedDebts).toHaveLength(2);
  });
});

describe("CSV Import, Receipt OCR Parser & Multi-Currency", () => {
  it("parses CSV statements, detects internal transfers, and flags duplicates", () => {
    const csv = [
      'Date,Description,Debit,Credit,Balance',
      '05/12/2026,"Swiggy Order #123","450.00","","19550.00"',
      '05/12/2026,"Own Account Self Transfer","5000.00","","14550.00"',
      '01/12/2026,"December Salary","","80000.00","94550.00"',
    ].join("\n");

    const { headers, rows } = parseCsvMatrix(csv);
    const mapping = autoDetectCsvMapping(headers);
    const preview = buildImportPreview({
      headers,
      rows,
      mapping,
      existingExpenses: [],
      existingIncomes: [],
    });

    expect(preview).toHaveLength(3);
    expect(preview[0].kind).toBe("expense");
    expect(preview[0].suggestedCategory).toBe("food");
    expect(preview[1].kind).toBe("transfer");
    expect(preview[1].include).toBe(false);
    expect(preview[2].kind).toBe("income");
    expect(preview[2].suggestedSource).toBe("salary");
  });

  it("extracts merchant, total, tax, date, and category from OCR receipt text", () => {
    const sample = `
      APOLLO PHARMACY
      Date: 05/12/2026
      Paracetamol 650    120.00
      Vitamin D3         350.00
      CGST               15.00
      SGST               15.00
      Grand Total        Rs. 500.00
      Paid via UPI
    `;
    const parsed = parseReceiptText(sample);
    expect(parsed.merchantName).toContain("APOLLO PHARMACY");
    expect(parsed.totalAmount).toBe(500);
    expect(parsed.taxAmount).toBe(30);
    expect(parsed.suggestedCategory).toBe("medical");
    expect(parsed.paymentMethod).toBe("UPI");

    const dup = detectDuplicateReceiptExpense(
      { amount: 500, date: new Date("2026-12-05T12:00:00Z"), merchantName: "APOLLO" },
      [
        {
          id: "e1",
          amount: 500,
          category: "medical",
          date: ts("2026-12-05T10:00:00Z"),
          notes: "Apollo Pharmacy",
          createdAt: ts("2026-12-05T10:00:00Z"),
        },
      ]
    );
    expect(dup).not.toBeNull();
  });

  it("never fabricates currency conversion rates when unavailable", () => {
    const ok = convertCurrencyAmount(100, "USD", "INR", "INR", { INR: 1, USD: 0.012 });
    expect(ok.unavailable).toBe(false);
    expect(roundAmount(ok.convertedAmount || 0)).toBe(8333.33);

    const missing = convertCurrencyAmount(100, "AED", "INR", "INR", { INR: 1 });
    expect(missing.unavailable).toBe(true);
    expect(missing.convertedAmount).toBeNull();
  });
});

describe("Forecasting, Smart Alerts, Challenges & Wrapped", () => {
  it("computes 3 scenarios when history exists and warns when history is missing", () => {
    const empty = computeCashflowForecast({
      expenses: [],
      incomes: [],
      bills: [],
      subscriptions: [],
      currentLiquidBalance: 10000,
    });
    expect(empty.hasSufficientHistory).toBe(false);

    const inc: Income = {
      id: "i1",
      amount: 60000,
      source: "salary",
      date: ts("2026-11-05T12:00:00+05:30"),
      notes: "Salary",
      createdAt: ts("2026-11-05T12:00:00+05:30"),
    };
    const exp: Expense = {
      id: "e1",
      amount: 25000,
      category: "rent",
      date: ts("2026-11-06T12:00:00+05:30"),
      notes: "Rent",
      createdAt: ts("2026-11-06T12:00:00+05:30"),
    };
    const res = computeCashflowForecast({
      expenses: [exp],
      incomes: [inc],
      bills: [],
      subscriptions: [],
      currentLiquidBalance: 40000,
    });
    expect(res.hasSufficientHistory).toBe(true);
    expect(res.scenarios).toHaveLength(3);
  });

  it("suppresses noisy spending surge alerts for tiny amounts and detects real surges", () => {
    const alerts = evaluateSmartSpendingAlerts({
      currentMonthKey: "2026-12",
      previousMonthKey: "2026-11",
      currentMonthExpenses: [
        {
          id: "c1",
          amount: 5000,
          category: "food",
          date: ts("2026-12-03T12:00:00+05:30"),
          notes: "Dining",
          createdAt: ts("2026-12-03T12:00:00+05:30"),
        },
      ],
      previousMonthExpenses: [
        {
          id: "p1",
          amount: 2000,
          category: "food",
          date: ts("2026-11-03T12:00:00+05:30"),
          notes: "Food",
          createdAt: ts("2026-11-03T12:00:00+05:30"),
        },
        {
          id: "p2",
          amount: 100,
          category: "travel",
          date: ts("2026-11-05T12:00:00+05:30"),
          notes: "Auto",
          createdAt: ts("2026-11-05T12:00:00+05:30"),
        },
        {
          id: "p3",
          amount: 500,
          category: "utilities",
          date: ts("2026-11-08T12:00:00+05:30"),
          notes: "Bill",
          createdAt: ts("2026-11-08T12:00:00+05:30"),
        },
      ],
      currentMonthIncomes: [],
      budgets: [],
      goals: [],
    });

    expect(alerts.some((a) => a.dedupeKey === "surge_2026-12_food")).toBe(true);
  });

  it("evaluates no-spend challenges excluding essential categories and builds yearly wrapped", () => {
    const ch: NoSpendChallenge = {
      id: "ch1",
      title: "No shopping",
      durationDays: 3,
      startDate: ts("2026-12-01T12:00:00+05:30"),
      endDate: ts("2026-12-03T12:00:00+05:30"),
      targetCategories: ["shopping"],
      excludedEssentialCategories: ["rent", "medical"],
      estimatedDailyBaseline: 500,
      status: "active",
      createdAt: ts("2026-12-01T12:00:00+05:30"),
    };
    const expenses: Expense[] = [
      {
        id: "e1",
        amount: 12000,
        category: "rent", // excluded essential -> must NOT break challenge
        date: ts("2026-12-02T12:00:00+05:30"),
        notes: "Rent",
        createdAt: ts("2026-12-02T12:00:00+05:30"),
      },
    ];
    const evalRes = evaluateNoSpendChallenge(ch, expenses);
    expect(evalRes.successfulNoSpendDays).toBe(3);
    expect(evalRes.estimatedSavings).toBe(1500);

    const wrapped = buildYearlyWrappedSummary({
      year: 2026,
      expenses,
      incomes: [],
      budgets: [],
      assets: [],
      goals: [],
      subscriptions: [],
      snapshots: [],
    });
    expect(wrapped.hasData).toBe(true);
    expect(wrapped.totalExpenses).toBe(12000);
  });
});

describe("Debt, Lending, Portfolio, Gullak & Report Generators", () => {
  it("computes simple, compound, and zero-interest debt & lend schedules accurately", () => {
    const simpleDebt: Debt = {
      id: "d1",
      debtName: "Home Loan Topup",
      personName: "HDFC Bank",
      debtType: "bank_loan",
      notes: "Personal loan",
      amount: 100000,
      date: ts("2026-01-01T00:00:00+05:30"),
      dueDate: ts("2027-01-01T00:00:00+05:30"),
      interestRate: 12,
      interestType: "simple",
      repaymentFrequency: "monthly",
      status: "pending",
      repayments: [
        {
          id: "rep1",
          amount: 10000,
          principalPortion: 9000,
          interestPortion: 1000,
          date: ts("2026-02-01T00:00:00+05:30"),
          notes: "Feb EMI",
        },
      ],
      createdAt: ts("2026-01-01T00:00:00+05:30"),
    };
    const dRes = computeDebtDetails(simpleDebt, new Date("2026-03-01T00:00:00+05:30"));
    expect(dRes.principal).toBe(100000);
    expect(dRes.interest).toBeGreaterThan(11900);
    expect(dRes.interest).toBeLessThan(12100);
    expect(dRes.totalPayable).toBe(roundAmount(100000 + dRes.interest));
    expect(dRes.totalRepaid).toBe(10000);
    expect(dRes.outstandingBalance).toBe(roundAmount(dRes.totalPayable - 10000));
    expect(dRes.remainingPrincipal).toBe(91000);

    const noInterestLend: Lend = {
      id: "l1",
      lendName: "Friend Help",
      personName: "Arjun",
      notes: "Friendly loan",
      amount: 15000,
      date: ts("2026-10-01T00:00:00+05:30"),
      returnDate: ts("2026-12-31T00:00:00+05:30"),
      interestRate: 10,
      interestType: "none",
      repaymentFrequency: "monthly",
      status: "pending",
      repayments: [],
      createdAt: ts("2026-10-01T00:00:00+05:30"),
    };
    const lRes = computeLendDetails(noInterestLend);
    expect(lRes.interest).toBe(0);
    expect(lRes.totalReturn).toBe(15000);
    expect(lRes.outstandingBalance).toBe(15000);

    const zeroDebt = computeDebtDetails({
      ...simpleDebt,
      amount: 0,
      interestType: "compound",
      repayments: [],
    });
    expect(zeroDebt.progressPercent).toBe(0);
    expect(zeroDebt.totalPayable).toBe(0);

    const port = computePortfolioSummary([
      {
        id: "a1",
        assetName: "Nifty 50 ETF",
        category: "etf",
        riskLevel: "medium",
        notes: "Index holding",
        investmentAmount: 50000,
        currentValue: 62500,
        purchaseDate: ts("2026-01-01T00:00:00+05:30"),
        createdAt: ts("2026-01-01T00:00:00+05:30"),
      },
    ]);
    expect(port.totalGainLoss).toBe(12500);
    expect(port.returnPercentage).toBe(25);

    const gullak = computeGullakSummary([
      {
        id: "g1",
        type: "deposit",
        amount: 5000,
        notes: "Deposit 1",
        date: ts("2026-12-01T00:00:00+05:30"),
      },
      {
        id: "g2",
        type: "withdrawal",
        amount: 1200,
        notes: "Withdrawal 1",
        date: ts("2026-12-02T00:00:00+05:30"),
      },
      {
        id: "g3",
        type: "deposit",
        amount: 9999,
        notes: "Deleted deposit",
        isDeleted: true,
        date: ts("2026-12-02T00:00:00+05:30"),
      },
    ]);
    expect(gullak.netBalance).toBe(3800);
    expect(gullak.transactionCount).toBe(2);
  });

  it("builds multi-page PDF, structured CSV, and 14-sheet Excel workbooks matching summary totals", () => {
    const incomes: Income[] = [
      {
        id: "inc1",
        amount: 120000,
        source: "salary",
        date: ts("2026-12-01T10:00:00+05:30"),
        notes: "Monthly Salary",
        createdAt: ts("2026-12-01T10:00:00+05:30"),
      },
    ];
    const expenses: Expense[] = [
      {
        id: "exp1",
        amount: 18500,
        category: "food",
        date: ts("2026-12-02T12:00:00+05:30"),
        notes: "Groceries & Dining",
        createdAt: ts("2026-12-02T12:00:00+05:30"),
      },
    ];
    const budgets: Budget[] = [
      {
        id: "2026-12_food",
        category: "food",
        limit: 20000,
        spent: 18500,
        month: "2026-12",
        year: 2026,
        monthNumber: 12,
        createdAt: ts("2026-12-01T00:00:00+05:30"),
      },
    ];
    const summary = calculatePeriodFinancialSummary(expenses, incomes, budgets, ["2026-12"]);
    const payload: ReportExportPayload = {
      userName: "QA User",
      userEmail: "qa1@budgetly.test",
      periodLabel: "December 2026",
      currency: "INR",
      startDate: new Date("2026-12-01T00:00:00+05:30"),
      endDateInclusive: new Date("2026-12-31T23:59:59+05:30"),
      summary,
      incomeBreakdown: calculateIncomeBreakdown(incomes).bySource,
      expenseBreakdown: calculateExpenseBreakdown(expenses).byCategory,
      budgetRows: calculateBudgetSummary(budgets, expenses, ["2026-12"]).rows,
      expenses,
      incomes,
      wallets: [],
      debts: [],
      lends: [],
      assets: [],
      subscriptions: [],
      goals: [],
      snapshots: [],
      gullakBalance: 3800,
    };

    const csv = buildCSVContent(payload);
    expect(csv).toContain("Total Income,120000");
    expect(csv).toContain("Total Expenses,18500");
    expect(csv).toContain("Net Savings,101500");

    const wb = buildExcelWorkbook(payload);
    expect(wb.SheetNames).toHaveLength(14);
    expect(wb.SheetNames).toContain("Executive Summary");
    expect(wb.SheetNames).toContain("Expenses");
    expect(wb.SheetNames).toContain("Budget Performance");
    expect(wb.SheetNames).toContain("Net Worth");

    const pdfDoc = buildPDFDocument(payload);
    expect(pdfDoc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });

  it("excludes deleted/transfer transactions and prevents floating-point drift on decimal INR amounts", () => {
    const expenses: Expense[] = [
      {
        id: "e1",
        amount: 0.01,
        category: "food",
        date: ts("2026-12-01T10:00:00+05:30"),
        notes: "Paise test 1",
        createdAt: ts("2026-12-01T10:00:00+05:30"),
      },
      {
        id: "e2",
        amount: 0.5,
        category: "food",
        date: ts("2026-12-02T10:00:00+05:30"),
        notes: "Paise test 2",
        createdAt: ts("2026-12-02T10:00:00+05:30"),
      },
      {
        id: "e3",
        amount: 99.99,
        category: "food",
        date: ts("2026-12-03T10:00:00+05:30"),
        notes: "Paise test 3",
        createdAt: ts("2026-12-03T10:00:00+05:30"),
      },
      {
        id: "e4",
        amount: 1000.75,
        category: "shopping",
        date: ts("2026-12-04T10:00:00+05:30"),
        notes: "Decimal shopping",
        createdAt: ts("2026-12-04T10:00:00+05:30"),
      },
      {
        id: "e_deleted",
        amount: 5000,
        category: "food",
        date: ts("2026-12-04T12:00:00+05:30"),
        notes: "Deleted item",
        createdAt: ts("2026-12-04T12:00:00+05:30"),
        isDeleted: true,
      } as Expense & { isDeleted: boolean },
      {
        id: "e_transfer",
        amount: 15000,
        category: "other",
        date: ts("2026-12-04T13:00:00+05:30"),
        notes: "Internal transfer",
        createdAt: ts("2026-12-04T13:00:00+05:30"),
        isTransfer: true,
      } as Expense & { isTransfer: boolean },
    ];

    const breakdown = calculateExpenseBreakdown(expenses);
    expect(breakdown.total).toBe(1101.25);
    expect(breakdown.byCategory.find((c) => c.key === "food")?.amount).toBe(100.5);
  });

  it("handles legacy object-mapped split shares in computeGroupBalances safely", () => {
    const res = computeGroupBalances(
      [
        { id: "self", name: "User", isSelf: true },
        { id: "p2", name: "Friend", isSelf: false },
      ],
      [
        {
          id: "legacy1",
          groupId: "g1",
          title: "WiFi",
          totalAmount: 2400,
          date: ts("2026-12-03T10:00:00+05:30"),
          category: "utilities",
          paidByParticipantId: "self",
          splitMethod: "equal",
          shares: { self: 1200, p2: 1200 } as unknown as [],
          userShareAmount: 1200,
          createdAt: ts("2026-12-03T10:00:00+05:30"),
        },
      ],
      []
    );
    expect(res.netBalances.self).toBe(1200);
    expect(res.netBalances.p2).toBe(-1200);
    expect(res.simplifiedDebts[0]?.amount).toBe(1200);
  });
});
