import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import {
  Asset,
  Debt,
  Expense,
  FinancialSnapshot,
  GullakTransaction,
  Income,
  Lend,
  SavingsGoal,
  Subscription,
  Wallet,
} from "@/types";
import { compareDatesDesc, formatSafeDate, toSafeDate } from "./date-utils";
import {
  BudgetRowSummary,
  CategoryBreakdownItem,
  MonthlyComparisonPoint,
  PeriodFinancialSummary,
} from "./financial-calculations";
import { computeDebtDetails, computeLendDetails, computePortfolioSummary } from "./debt-lending-calculations";
import { normalizeMonthlySubscriptionCost } from "./health-score";
import { roundAmount, sumAmounts } from "./money";

export interface ReportExportPayload {
  userName: string;
  userEmail: string;
  periodLabel: string;
  currency?: string;
  startDate: Date;
  endDateInclusive: Date;
  summary: PeriodFinancialSummary;
  incomeBreakdown: CategoryBreakdownItem[];
  expenseBreakdown: CategoryBreakdownItem[];
  budgetRows: BudgetRowSummary[];
  monthlyComparison?: MonthlyComparisonPoint[];
  expenses: Expense[];
  incomes: Income[];
  wallets?: Wallet[];
  debts?: Debt[];
  lends?: Lend[];
  assets?: Asset[];
  subscriptions?: Subscription[];
  goals?: SavingsGoal[];
  snapshots?: FinancialSnapshot[];
  gullakBalance?: number;
}

export interface ModuleExportTable {
  title: string;
  subtitle: string;
  userName: string;
  periodLabel?: string;
  currency?: string;
  summaryMetrics: { label: string; value: string; numericAmount?: number }[];
  headers: string[];
  rows: (string | number)[][];
  filenamePrefix: string;
}

function formatIndianNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

/**
 * Draws a crisp vector Indian Rupee (₹) symbol at (x, baselineY) scaled to fontSizePt.
 */
function drawVectorRupeeGlyph(
  doc: jsPDF,
  x: number,
  baselineY: number,
  fontSizePt: number,
  color: [number, number, number]
): number {
  const h = fontSizePt * 0.352778 * 0.72;
  const w = h * 0.62;
  const topY = baselineY - h;
  const lineWidth = Math.max(0.22, h * 0.105);

  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(lineWidth);

  doc.line(x, topY + h * 0.05, x + w, topY + h * 0.05);
  doc.line(x, topY + h * 0.28, x + w * 0.92, topY + h * 0.28);
  doc.lines([[w * 0.52, 0, w * 0.62, h * 0.26, 0, h * 0.5]], x + w * 0.12, topY + h * 0.05, [1, 1], "S", false);
  doc.line(x + w * 0.12, topY + h * 0.55, x + w * 0.72, baselineY);

  return w + h * 0.16;
}

/**
 * Renders a currency amount with a crisp vector ₹ glyph in jsPDF,
 * preventing Helvetica Unicode glyph corruption.
 */
function drawPdfCurrency(
  doc: jsPDF,
  amount: number,
  x: number,
  y: number,
  options?: {
    align?: "left" | "right";
    showSign?: boolean;
    forcePrefix?: string;
    color?: [number, number, number];
  }
): void {
  const fontSize = doc.getFontSize();
  const color: [number, number, number] = options?.color ?? [24, 24, 27];
  const prefix =
    options?.forcePrefix !== undefined
      ? options.forcePrefix
      : amount < 0
      ? "-"
      : options?.showSign && amount > 0
      ? "+"
      : "";
  const numStr = formatIndianNumber(amount);
  const h = fontSize * 0.352778 * 0.72;
  const glyphWidth = h * 0.62 + h * 0.16;
  const prefixWidth = prefix ? doc.getTextWidth(prefix) : 0;
  const numWidth = doc.getTextWidth(numStr);
  const totalWidth = prefixWidth + glyphWidth + numWidth;
  const startX = options?.align === "right" ? x - totalWidth : x;

  doc.setTextColor(color[0], color[1], color[2]);
  let cursorX = startX;
  if (prefix) {
    doc.text(prefix, cursorX, y);
    cursorX += prefixWidth;
  }
  cursorX += drawVectorRupeeGlyph(doc, cursorX, y, fontSize, color);
  doc.text(numStr, cursorX, y);
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Reusable single-module CSV export (Expenses, Income, Budgets, Wallets, Debts, Lending, etc.).
 */
export function exportModuleCSV(table: ModuleExportTable): void {
  const csvRows: (string | number)[][] = [
    [table.title],
    ["Subtitle", table.subtitle],
    ["Account Holder", table.userName],
    ["Period", table.periodLabel || "All Records"],
    ["Currency", table.currency || "INR"],
    ["Generated On (IST)", formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")],
    [],
    ["SUMMARY METRICS"],
    ...table.summaryMetrics.map((m) => [m.label, m.numericAmount !== undefined ? m.numericAmount : m.value]),
    [],
    table.headers,
    ...table.rows,
  ];
  const content = "\uFEFF" + csvRows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const stamp = formatSafeDate(new Date(), "yyyyMMdd_HHmm");
  triggerBlobDownload(blob, `${table.filenamePrefix}_${stamp}.csv`);
}

/**
 * Reusable single-module PDF export with Budgetly branding, page numbers, and crisp ₹ formatting.
 */
export function exportModulePDF(table: ModuleExportTable): void {
  const doc = new jsPDF();
  const primary: [number, number, number] = [255, 91, 138];
  const dark: [number, number, number] = [24, 24, 27];
  const muted: [number, number, number] = [100, 116, 139];

  const drawHeader = (cont: boolean) => {
    doc.setFillColor(primary[0], primary[1], primary[2]);
    doc.rect(0, 0, 210, 16, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(
      cont ? `BUDGETLY — ${table.title.toUpperCase()} (CONT.)` : `BUDGETLY — ${table.title.toUpperCase()}`,
      14,
      10.5
    );
  };

  drawHeader(false);
  let y = 24;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(dark[0], dark[1], dark[2]);
  doc.text(`Account Holder: ${table.userName}`, 14, y);
  y += 5;
  doc.text(`Scope / Period: ${table.periodLabel || "Active View"} (${table.currency || "INR"})`, 14, y);
  y += 5;
  doc.text(`Generated: ${formatSafeDate(new Date(), "MMMM dd, yyyy HH:mm")} IST`, 14, y);
  y += 7;

  // Summary box
  const boxHeight = Math.max(18, 10 + Math.ceil(table.summaryMetrics.length / 2) * 7);
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(228, 228, 231);
  doc.rect(14, y, 182, boxHeight, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("MODULE SUMMARY", 18, y + 6);

  doc.setFontSize(8.5);
  table.summaryMetrics.forEach((m, idx) => {
    const colX = idx % 2 === 0 ? 18 : 110;
    const rowY = y + 13 + Math.floor(idx / 2) * 7;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text(`${m.label}:`, colX, rowY);
    doc.setFont("helvetica", "bold");
    if (m.numericAmount !== undefined) {
      drawPdfCurrency(doc, m.numericAmount, colX + 46, rowY, { color: dark });
    } else {
      doc.setTextColor(dark[0], dark[1], dark[2]);
      doc.text(String(m.value).slice(0, 26), colX + 46, rowY);
    }
  });

  y += boxHeight + 8;

  // Table columns evenly distributed across 182mm width
  const colCount = Math.max(1, table.headers.length);
  const colWidth = 182 / colCount;
  const drawTableHeader = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    table.headers.forEach((h, i) => {
      doc.text(String(h).slice(0, 22), 14 + i * colWidth, y);
    });
    y += 2;
    doc.setDrawColor(220, 220, 225);
    doc.line(14, y, 196, y);
    y += 5;
  };

  if (table.rows.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text("No records available for the selected filters.", 14, y);
  } else {
    drawTableHeader();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    for (const row of table.rows) {
      if (y + 6 > 276) {
        doc.addPage();
        drawHeader(true);
        y = 24;
        drawTableHeader();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
      }
      doc.setTextColor(dark[0], dark[1], dark[2]);
      row.forEach((cell, i) => {
        const text = String(cell ?? "").replace(/₹/g, "INR ").slice(0, Math.max(10, Math.floor(colWidth * 0.48)));
        doc.text(text, 14 + i * colWidth, y);
      });
      y += 5.5;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text(`Budgetly Financial Report • ${table.title}`, 14, 289);
    doc.text(`Page ${p} of ${totalPages}`, 196, 289, { align: "right" });
  }

  const stamp = formatSafeDate(new Date(), "yyyyMMdd_HHmm");
  doc.save(`${table.filenamePrefix}_${stamp}.pdf`);
}

function buildModuleAggregates(data: ReportExportPayload) {
  const wallets = data.wallets || [];
  const debts = data.debts || [];
  const lends = data.lends || [];
  const assets = data.assets || [];
  const subscriptions = data.subscriptions || [];
  const goals = data.goals || [];
  const activeWallets = wallets.filter((w) => !w.isArchived);

  const debtDetails = debts.map((d) => ({ debt: d, calc: computeDebtDetails(d) }));
  const totalOriginalDebt = roundAmount(debtDetails.reduce((s, x) => s + x.calc.principal, 0));
  const totalDebtRepaid = roundAmount(debtDetails.reduce((s, x) => s + x.calc.totalRepaid, 0));
  const totalDebtOutstanding = roundAmount(debtDetails.reduce((s, x) => s + x.calc.outstandingBalance, 0));

  const lendDetails = lends.map((l) => ({ lend: l, calc: computeLendDetails(l) }));
  const totalLent = roundAmount(lendDetails.reduce((s, x) => s + x.calc.principal, 0));
  const totalLendReceived = roundAmount(lendDetails.reduce((s, x) => s + x.calc.totalPaid, 0));
  const totalLendOutstanding = roundAmount(lendDetails.reduce((s, x) => s + x.calc.outstandingBalance, 0));

  const portfolio = computePortfolioSummary(assets);
  const activeSubs = subscriptions.filter((s) => s.status === "active");
  const monthlySubCost = normalizeMonthlySubscriptionCost(activeSubs);
  const annualSubCost = roundAmount(monthlySubCost * 12);

  const totalWalletLiquid = roundAmount(
    activeWallets
      .filter((w) => w.type !== "credit_card")
      .reduce((s, w) => s + (Number(w.currentBalance) || 0), 0)
  );
  const totalCreditOwed = roundAmount(
    activeWallets
      .filter((w) => w.type === "credit_card" && (Number(w.currentBalance) || 0) < 0)
      .reduce((s, w) => s + Math.abs(Number(w.currentBalance) || 0), 0)
  );

  const unlinkedGoalsBalance = roundAmount(
    goals
      .filter((g) => !g.walletId)
      .reduce((s, g) => s + Math.max(0, Number(g.currentSavedAmount) || 0), 0)
  );

  const totalAssets = roundAmount(
    totalWalletLiquid +
      (data.gullakBalance || 0) +
      unlinkedGoalsBalance +
      portfolio.totalCurrentValue +
      totalLendOutstanding
  );
  const totalLiabilities = roundAmount(totalDebtOutstanding + totalCreditOwed);
  const netWorth = roundAmount(totalAssets - totalLiabilities);

  return {
    activeWallets,
    debtDetails,
    totalOriginalDebt,
    totalDebtRepaid,
    totalDebtOutstanding,
    lendDetails,
    totalLent,
    totalLendReceived,
    totalLendOutstanding,
    portfolio,
    activeSubs,
    monthlySubCost,
    annualSubCost,
    totalWalletLiquid,
    totalCreditOwed,
    goals,
    totalAssets,
    totalLiabilities,
    netWorth,
  };
}

/**
 * Generates and downloads a structured CSV report including summary, breakdowns,
 * historical budget utilization, wealth modules, and detailed transactions.
 */
export function buildCSVContent(data: ReportExportPayload): string {
  const agg = buildModuleAggregates(data);
  const currency = data.currency || "INR";

  const rows: (string | number)[][] = [
    ["Budgetly Financial Statement"],
    ["User Name", data.userName],
    ["Email", data.userEmail],
    ["Reporting Period", data.periodLabel],
    ["Currency", currency],
    ["Generated On (IST)", formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")],
    [],
    ["EXECUTIVE FINANCIAL SUMMARY"],
    ["Metric", `Value (${currency})`],
    ["Total Income", data.summary.totalIncome],
    ["Total Expenses", data.summary.totalExpenses],
    ["Net Savings", data.summary.netSavings],
    ["Savings Rate (%)", `${data.summary.savingsRate}%`],
    ["Budget Allocated", data.summary.budgetAllocated],
    ["Budget Utilized", data.summary.budgetUtilized],
    ["Budget Utilization (%)", `${data.summary.budgetUtilizationPercent}%`],
    ["Remaining Budget", data.summary.remainingBudget],
    ["Total Assets", agg.totalAssets],
    ["Total Liabilities", agg.totalLiabilities],
    ["Net Worth", agg.netWorth],
    ["Outstanding Debt", agg.totalDebtOutstanding],
    ["Outstanding Receivables", agg.totalLendOutstanding],
    ["Investment Portfolio Valuation", agg.portfolio.totalCurrentValue],
    ["Monthly Subscription Run-Rate", agg.monthlySubCost],
    ["Annualized Subscription Cost", agg.annualSubCost],
    [],
    ["CATEGORY-WISE INCOME"],
    ["Source", `Amount (${currency})`, "Share (%)", "Transactions"],
    ...data.incomeBreakdown.map((item) => [
      item.label,
      item.amount,
      `${item.percentage}%`,
      item.count,
    ]),
    [],
    ["CATEGORY-WISE EXPENSES"],
    ["Category", `Amount (${currency})`, "Share (%)", "Transactions"],
    ...data.expenseBreakdown.map((item) => [
      item.label,
      item.amount,
      `${item.percentage}%`,
      item.count,
    ]),
    [],
    ["BUDGET ALLOCATION & UTILIZATION"],
    ["Month", "Category", `Allocated (${currency})`, `Actual Spent (${currency})`, `Remaining (${currency})`, "Utilization (%)"],
    ...data.budgetRows.map((row) => [
      row.monthLabel,
      row.categoryLabel,
      row.allocated,
      row.spent,
      row.remaining,
      `${row.utilizationPercent}%`,
    ]),
  ];

  if (agg.activeWallets.length > 0) {
    rows.push(
      [],
      ["WALLET ANALYSIS"],
      ["Wallet Name", "Type", "Currency", "Opening Balance", "Current Balance"],
      ...agg.activeWallets.map((w) => [
        w.name,
        w.type,
        w.currency || currency,
        w.startingBalance,
        w.currentBalance,
      ])
    );
  }

  if (agg.debtDetails.length > 0) {
    rows.push(
      [],
      ["DEBT SUMMARY"],
      ["Debt Name", "Lender", "Principal", "Total Payable", "Repaid", "Outstanding", "Status"],
      ...agg.debtDetails.map(({ debt, calc }) => [
        debt.debtName,
        debt.personName,
        calc.principal,
        calc.totalPayable,
        calc.totalRepaid,
        calc.outstandingBalance,
        debt.status,
      ])
    );
  }

  if (agg.lendDetails.length > 0) {
    rows.push(
      [],
      ["LENDING SUMMARY"],
      ["Title", "Borrower", "Principal", "Total Expected", "Received", "Remaining", "Status"],
      ...agg.lendDetails.map(({ lend, calc }) => [
        lend.lendName,
        lend.personName,
        calc.principal,
        calc.totalReturn,
        calc.totalPaid,
        calc.outstandingBalance,
        lend.status,
      ])
    );
  }

  if ((data.assets || []).length > 0) {
    rows.push(
      [],
      ["PORTFOLIO ANALYSIS"],
      ["Asset Name", "Category", "Invested", "Current Value", "Gain/Loss", "Risk"],
      ...(data.assets || []).map((a) => [
        a.assetName,
        a.category,
        a.investmentAmount,
        a.currentValue,
        roundAmount(a.currentValue - a.investmentAmount),
        a.riskLevel,
      ])
    );
  }

  if ((data.subscriptions || []).length > 0) {
    rows.push(
      [],
      ["SUBSCRIPTIONS"],
      ["Name", "Cycle", "Amount", "Status", "Next Renewal"],
      ...(data.subscriptions || []).map((s) => [
        s.name,
        s.billingCycle,
        s.amount,
        s.status,
        formatSafeDate(s.nextRenewalDate, "yyyy-MM-dd"),
      ])
    );
  }

  if (agg.goals.length > 0) {
    rows.push(
      [],
      ["SAVINGS GOALS"],
      ["Goal Name", "Target", "Saved", "Remaining", "Completion (%)", "Status"],
      ...agg.goals.map((g) => [
        g.name,
        g.targetAmount,
        g.currentSavedAmount,
        Math.max(0, roundAmount(g.targetAmount - g.currentSavedAmount)),
        g.targetAmount > 0 ? `${Math.round((g.currentSavedAmount / g.targetAmount) * 100)}%` : "0%",
        g.status,
      ])
    );
  }

  rows.push(
    [],
    ["DETAILED TRANSACTION HISTORY"],
    ["Date (IST)", "Ref ID", "Type", "Category / Source", "Wallet", "Payment Method", "Currency", `Amount (${currency})`, "Notes"]
  );

  const unifiedTransactions = [
    ...data.incomes.map((i) => ({
      id: i.id,
      date: i.date,
      type: "Income",
      categoryOrSource: i.source,
      wallet: i.walletName || "Unassigned",
      paymentMethod: "Direct",
      currency: i.currency || currency,
      amount: i.amount,
      notes: i.notes || "",
    })),
    ...data.expenses.map((e) => ({
      id: e.id,
      date: e.date,
      type: "Expense",
      categoryOrSource: e.category,
      wallet: e.walletName || "Unassigned",
      paymentMethod: e.paymentMethod || "-",
      currency: e.currency || currency,
      amount: -Math.abs(e.amount),
      notes: e.notes || "",
    })),
  ].sort((a, b) => compareDatesDesc(a.date, b.date));

  for (const tx of unifiedTransactions) {
    rows.push([
      formatSafeDate(tx.date, "yyyy-MM-dd HH:mm"),
      tx.id,
      tx.type,
      tx.categoryOrSource,
      tx.wallet,
      tx.paymentMethod,
      tx.currency,
      tx.amount,
      tx.notes,
    ]);
  }

  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

export function exportCSV(data: ReportExportPayload): void {
  const csvContent = "\uFEFF" + buildCSVContent(data);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(
    blob,
    `budgetly_statement_${formatSafeDate(data.startDate, "yyyyMMdd")}_${formatSafeDate(
      data.endDateInclusive,
      "yyyyMMdd"
    )}.csv`
  );
}

/**
 * Generates a multi-sheet professional Excel workbook with column widths, frozen headers,
 * and deterministic Excel formulas.
 */
export function buildExcelWorkbook(data: ReportExportPayload): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const agg = buildModuleAggregates(data);
  const currency = data.currency || "INR";

  const finalizeSheet = (
    aoa: (string | number | { f: string })[][],
    name: string,
    colWidths: number[],
    options?: { enableFilter?: boolean }
  ) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = colWidths.map((wch) => ({ wch }));
    if (aoa.length > 1 && aoa[0].length > 1) {
      ws["!freeze"] = { xSplit: 0, ySplit: 1 };
      (ws as Record<string, unknown>)["!views"] = [{ state: "frozen", ySplit: 1 }];
      if (options?.enableFilter && ws["!ref"]) {
        ws["!autofilter"] = { ref: ws["!ref"] };
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };

  // 1. Executive Summary
  finalizeSheet(
    [
      ["Budgetly Executive Financial Summary", ""],
      ["Account Holder", `${data.userName}${data.userEmail ? ` (${data.userEmail})` : ""}`],
      ["Reporting Period", data.periodLabel],
      ["Base Currency", currency],
      ["Generated On (IST)", formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")],
      [],
      ["Metric", `Amount / Value (${currency})`],
      ["Total Income", data.summary.totalIncome],
      ["Total Expenses", data.summary.totalExpenses],
      ["Net Savings", data.summary.netSavings],
      ["Savings Rate (%)", `${data.summary.savingsRate}%`],
      ["Budget Allocated", data.summary.budgetAllocated],
      ["Budget Utilized", data.summary.budgetUtilized],
      ["Remaining Budget", data.summary.remainingBudget],
      ["Total Assets", agg.totalAssets],
      ["Total Liabilities", agg.totalLiabilities],
      ["Net Worth", agg.netWorth],
      ["Outstanding Debt", agg.totalDebtOutstanding],
      ["Outstanding Lending Receivables", agg.totalLendOutstanding],
      ["Portfolio Current Value", agg.portfolio.totalCurrentValue],
      ["Monthly Subscription Run-Rate", agg.monthlySubCost],
    ],
    "Executive Summary",
    [34, 28]
  );

  // 2. Income
  const incRows: (string | number | { f: string })[][] = [
    ["Date (IST)", "Ref ID", "Source", "Wallet", "Currency", `Amount (${currency})`, "Notes"],
    ...data.incomes.map((i) => [
      formatSafeDate(i.date, "yyyy-MM-dd HH:mm"),
      i.id,
      i.source,
      i.walletName || "Unassigned",
      i.currency || currency,
      i.amount,
      i.notes || "",
    ]),
  ];
  if (data.incomes.length > 0) {
    incRows.push(["TOTAL", "", "", "", "", { f: `SUM(F2:F${data.incomes.length + 1})` }, ""]);
  }
  finalizeSheet(incRows, "Income", [18, 22, 16, 18, 10, 16, 36], { enableFilter: true });

  // 3. Expenses
  const expRows: (string | number | { f: string })[][] = [
    ["Date (IST)", "Ref ID", "Category", "Merchant", "Wallet", "Currency", `Amount (${currency})`, "Notes"],
    ...data.expenses.map((e) => [
      formatSafeDate(e.date, "yyyy-MM-dd HH:mm"),
      e.id,
      e.category,
      e.merchantName || "-",
      e.walletName || "Unassigned",
      e.currency || currency,
      e.amount,
      e.notes || "",
    ]),
  ];
  if (data.expenses.length > 0) {
    expRows.push(["TOTAL", "", "", "", "", "", { f: `SUM(G2:G${data.expenses.length + 1})` }, ""]);
  }
  finalizeSheet(expRows, "Expenses", [18, 22, 14, 18, 18, 10, 16, 34], { enableFilter: true });

  // 4. Monthly Trends
  finalizeSheet(
    [
      ["Month", `Income (${currency})`, `Expenses (${currency})`, `Net Savings (${currency})`, "Budget Allocated", "Budget Utilized"],
      ...(data.monthlyComparison || []).map((m) => [
        m.month,
        m.Income,
        m.Expenses,
        m.Savings,
        m.BudgetAllocated,
        m.BudgetUtilized,
      ]),
    ],
    "Monthly Trends",
    [16, 16, 16, 16, 18, 18]
  );

  // 5. Category Analysis
  finalizeSheet(
    [
      ["Type", "Category / Source", "Transactions", `Amount (${currency})`, "Share (%)"],
      ...data.incomeBreakdown.map((i) => ["Income", i.label, i.count, i.amount, `${i.percentage}%`]),
      ...data.expenseBreakdown.map((e) => ["Expense", e.label, e.count, e.amount, `${e.percentage}%`]),
    ],
    "Category Analysis",
    [12, 22, 14, 18, 12]
  );

  // 6. Budget Performance
  finalizeSheet(
    [
      ["Month", "Category", `Allocated (${currency})`, `Spent (${currency})`, `Remaining (${currency})`, "Utilization (%)", "Status"],
      ...data.budgetRows.map((r) => [
        r.monthLabel,
        r.categoryLabel,
        r.allocated,
        r.spent,
        r.remaining,
        `${r.utilizationPercent}%`,
        r.isExceeded ? "Exceeded" : "Within Budget",
      ]),
    ],
    "Budget Performance",
    [18, 18, 16, 16, 16, 14, 16]
  );

  // 7. Transactions (Unified)
  const unifiedTx = [
    ...data.incomes.map((i) => ({
      date: i.date,
      id: i.id,
      flow: "Income",
      cat: i.source,
      wallet: i.walletName || "Unassigned",
      amount: i.amount,
      notes: i.notes || "",
    })),
    ...data.expenses.map((e) => ({
      date: e.date,
      id: e.id,
      flow: "Expense",
      cat: e.category,
      wallet: e.walletName || "Unassigned",
      amount: -Math.abs(e.amount),
      notes: e.notes || "",
    })),
  ].sort((a, b) => compareDatesDesc(a.date, b.date));

  finalizeSheet(
    [
      ["Date (IST)", "Ref ID", "Flow", "Category / Source", "Wallet", `Signed Amount (${currency})`, "Notes"],
      ...unifiedTx.map((t) => [
        formatSafeDate(t.date, "yyyy-MM-dd HH:mm"),
        t.id,
        t.flow,
        t.cat,
        t.wallet,
        t.amount,
        t.notes,
      ]),
    ],
    "Transactions",
    [18, 22, 10, 18, 18, 18, 36],
    { enableFilter: true }
  );

  // 8. Wallets
  finalizeSheet(
    [
      ["Wallet Name", "Type", "Currency", "Opening Balance", "Current Balance", "Status"],
      ...(data.wallets || []).map((w) => [
        w.name,
        w.type,
        w.currency || currency,
        w.startingBalance,
        w.currentBalance,
        w.isArchived ? "Archived" : "Active",
      ]),
    ],
    "Wallets",
    [22, 18, 10, 18, 18, 12]
  );

  // 9. Debt Summary
  finalizeSheet(
    [
      ["Debt Name", "Person / Lender", "Interest Type", "Rate (%)", "Principal", "Total Payable", "Repaid", "Outstanding", "Status"],
      ...agg.debtDetails.map(({ debt, calc }) => [
        debt.debtName,
        debt.personName,
        debt.interestType,
        debt.interestRate,
        calc.principal,
        calc.totalPayable,
        calc.totalRepaid,
        calc.outstandingBalance,
        debt.status,
      ]),
    ],
    "Debt Summary",
    [22, 20, 14, 10, 14, 16, 14, 16, 12]
  );

  // 10. Lending Summary
  finalizeSheet(
    [
      ["Title", "Borrower", "Interest Type", "Rate (%)", "Principal Lent", "Expected Return", "Received", "Remaining", "Status"],
      ...agg.lendDetails.map(({ lend, calc }) => [
        lend.lendName,
        lend.personName,
        lend.interestType,
        lend.interestRate,
        calc.principal,
        calc.totalReturn,
        calc.totalPaid,
        calc.outstandingBalance,
        lend.status,
      ]),
    ],
    "Lending Summary",
    [22, 20, 14, 10, 16, 16, 14, 16, 12]
  );

  // 11. Portfolio
  finalizeSheet(
    [
      ["Asset Name", "Category", "Invested", "Current Value", "Profit / Loss", "Return (%)", "Risk"],
      ...(data.assets || []).map((a) => {
        const gain = roundAmount(a.currentValue - a.investmentAmount);
        const pct = a.investmentAmount > 0 ? Math.round((gain / a.investmentAmount) * 1000) / 10 : 0;
        return [a.assetName, a.category, a.investmentAmount, a.currentValue, gain, `${pct}%`, a.riskLevel];
      }),
    ],
    "Portfolio",
    [24, 18, 16, 16, 16, 12, 10]
  );

  // 12. Subscriptions
  finalizeSheet(
    [
      ["Subscription", "Billing Cycle", "Category", "Amount", "Payment Method", "Next Renewal", "Status"],
      ...(data.subscriptions || []).map((s) => [
        s.name,
        s.billingCycle,
        s.category,
        s.amount,
        s.paymentMethod,
        formatSafeDate(s.nextRenewalDate, "yyyy-MM-dd"),
        s.status,
      ]),
    ],
    "Subscriptions",
    [22, 14, 14, 14, 16, 14, 12]
  );

  // 13. Savings Goals
  finalizeSheet(
    [
      ["Goal Name", "Category", "Priority", "Target", "Saved", "Remaining", "Progress (%)", "Target Date", "Status"],
      ...agg.goals.map((g) => [
        g.name,
        g.category,
        g.priority,
        g.targetAmount,
        g.currentSavedAmount,
        Math.max(0, roundAmount(g.targetAmount - g.currentSavedAmount)),
        g.targetAmount > 0 ? `${Math.round((g.currentSavedAmount / g.targetAmount) * 100)}%` : "0%",
        formatSafeDate(g.targetDate, "yyyy-MM-dd"),
        g.status,
      ]),
    ],
    "Savings Goals",
    [22, 16, 12, 14, 14, 14, 14, 14, 12]
  );

  // 14. Net Worth
  finalizeSheet(
    [
      ["Snapshot Month", "Total Assets", "Total Liabilities", "Net Worth", "Portfolio", "Wallets Liquid", "Gullak"],
      ...(data.snapshots || [])
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((s) => [
          s.month,
          s.totalAssets,
          s.totalLiabilities,
          s.netWorth,
          s.portfolioValue,
          s.liquidWalletsBalance,
          s.gullakBalance,
        ]),
      [
        "Current Live",
        agg.totalAssets,
        agg.totalLiabilities,
        agg.netWorth,
        agg.portfolio.totalCurrentValue,
        agg.totalWalletLiquid,
        data.gullakBalance || 0,
      ],
    ],
    "Net Worth",
    [16, 16, 16, 16, 16, 16, 14]
  );

  return wb;
}

export function exportExcel(data: ReportExportPayload) {
  const wb = buildExcelWorkbook(data);
  XLSX.writeFile(
    wb,
    `budgetly_report_${formatSafeDate(data.startDate, "yyyyMMdd")}_${formatSafeDate(
      data.endDateInclusive,
      "yyyyMMdd"
    )}.xlsx`
  );
}

/**
 * Generates a multi-page bank-grade PDF Financial Statement covering Cover Page,
 * Table of Contents, Executive Summary, Cashflow & Category Analysis, Budgets,
 * Wallets, Debts, Lending, Portfolio, Subscriptions, Savings Goals, Insights,
 * and complete Transaction Details.
 */
export function buildPDFDocument(data: ReportExportPayload): jsPDF {
  const doc = new jsPDF();
  const agg = buildModuleAggregates(data);
  const currency = data.currency || "INR";
  const primaryColor: [number, number, number] = [255, 91, 138]; // Budgetly pink
  const darkText: [number, number, number] = [24, 24, 27];
  const mutedText: [number, number, number] = [100, 116, 139];
  const emeraldColor: [number, number, number] = [16, 185, 129];
  const pageBottomY = 276;

  const drawHeaderBanner = (isContinuation: boolean) => {
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(0, 0, 210, 16, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(
      isContinuation ? "BUDGETLY — FINANCIAL STATEMENT (CONTINUED)" : "BUDGETLY — OFFICIAL FINANCIAL STATEMENT",
      14,
      10.5
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(data.periodLabel, 196, 10.5, { align: "right" });
  };

  // ── PAGE 1: COVER PAGE & EXECUTIVE KPI SUMMARY ──
  doc.setFillColor(17, 17, 19);
  doc.rect(0, 0, 210, 56, "F");
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 54, 210, 3, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("BUDGETLY", 14, 24);
  doc.setFontSize(11);
  doc.setTextColor(255, 180, 205);
  doc.text("PERSONAL FINANCE OPERATING SYSTEM • COMPREHENSIVE STATEMENT", 14, 33);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(220, 220, 230);
  doc.text(`Account Holder: ${data.userName}${data.userEmail ? ` (${data.userEmail})` : ""}`, 14, 44);
  doc.text(
    `Reporting Period: ${data.periodLabel} (Asia/Kolkata)   |   Currency: ${currency}   |   Generated: ${formatSafeDate(
      new Date(),
      "MMM dd, yyyy HH:mm"
    )} IST`,
    14,
    50
  );

  let currentY = 68;
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. EXECUTIVE FINANCIAL SUMMARY", 14, currentY);
  currentY += 5;

  // Executive KPI Box
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(228, 228, 231);
  doc.rect(14, currentY, 182, 52, "FD");

  const kpiPairs: { label: string; amt?: number; text?: string; color: [number, number, number]; col: number; row: number }[] = [
    { label: "Total Income", amt: data.summary.totalIncome, color: emeraldColor, col: 0, row: 0 },
    { label: "Total Expenses", amt: data.summary.totalExpenses, color: primaryColor, col: 0, row: 1 },
    {
      label: "Net Savings",
      amt: data.summary.netSavings,
      color: data.summary.netSavings >= 0 ? emeraldColor : primaryColor,
      col: 0,
      row: 2,
    },
    { label: "Savings Rate", text: `${data.summary.savingsRate}%`, color: darkText, col: 0, row: 3 },
    { label: "Budget Allocated", amt: data.summary.budgetAllocated, color: darkText, col: 0, row: 4 },
    { label: "Budget Utilized", amt: data.summary.budgetUtilized, color: primaryColor, col: 0, row: 5 },
    { label: "Remaining Budget", amt: data.summary.remainingBudget, color: emeraldColor, col: 1, row: 0 },
    { label: "Total Assets", amt: agg.totalAssets, color: emeraldColor, col: 1, row: 1 },
    { label: "Total Liabilities", amt: agg.totalLiabilities, color: primaryColor, col: 1, row: 2 },
    { label: "Net Worth", amt: agg.netWorth, color: agg.netWorth >= 0 ? emeraldColor : primaryColor, col: 1, row: 3 },
    { label: "Outstanding Debt", amt: agg.totalDebtOutstanding, color: primaryColor, col: 1, row: 4 },
    { label: "Portfolio Value", amt: agg.portfolio.totalCurrentValue, color: darkText, col: 1, row: 5 },
  ];

  doc.setFontSize(9);
  for (const kpi of kpiPairs) {
    const labelX = kpi.col === 0 ? 18 : 108;
    const valX = kpi.col === 0 ? 64 : 156;
    const rowY = currentY + 9 + kpi.row * 7.5;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(`${kpi.label}:`, labelX, rowY);
    doc.setFont("helvetica", "bold");
    if (kpi.amt !== undefined) {
      drawPdfCurrency(doc, kpi.amt, valX, rowY, { color: kpi.color });
    } else {
      doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
      doc.text(kpi.text || "", valX, rowY);
    }
  }

  currentY += 62;

  // Table of Contents / Included Modules
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("STATEMENT CONTENTS & INCLUDED MODULES", 14, currentY);
  currentY += 6;

  const tocSections = [
    "1. Executive Financial Summary & Balance Sheet Snapshot",
    "2. Income & Source Breakdown Analysis",
    "3. Expense & Category Distribution Analysis",
    "4. Budget Allocation & Utilization Performance",
    "5. Wallets, Debt, Lending, Portfolio, Subscriptions & Savings Goals",
    "6. Factual Financial Insights & Highlights",
    `7. Detailed Transaction Ledger (${data.incomes.length + data.expenses.length} entries)`,
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
  for (const sec of tocSections) {
    doc.text(`• ${sec}`, 18, currentY);
    currentY += 5.5;
  }

  // Start Content on Page 2
  doc.addPage();
  drawHeaderBanner(false);
  currentY = 24;

  const ensureSpace = (neededMm: number) => {
    if (currentY + neededMm > pageBottomY) {
      doc.addPage();
      drawHeaderBanner(true);
      currentY = 24;
    }
  };

  const renderBreakdownSection = (
    title: string,
    items: CategoryBreakdownItem[],
    accentColor: [number, number, number]
  ) => {
    ensureSpace(22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(darkText[0], darkText[1], darkText[2]);
    doc.text(title, 14, currentY);
    currentY += 5;

    if (items.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text("No records in this reporting period.", 14, currentY);
      currentY += 8;
      return;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text("Category / Source", 14, currentY);
    doc.text("Entries", 110, currentY);
    doc.text("Share", 140, currentY);
    doc.text("Amount", 196, currentY, { align: "right" });
    currentY += 2;
    doc.setDrawColor(220, 220, 225);
    doc.line(14, currentY, 196, currentY);
    currentY += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    for (const item of items) {
      ensureSpace(7);
      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(item.label, 14, currentY);
      doc.text(String(item.count), 110, currentY);
      doc.text(`${item.percentage}%`, 140, currentY);
      drawPdfCurrency(doc, item.amount, 196, currentY, { align: "right", color: accentColor });
      currentY += 5.5;
    }
    currentY += 5;
  };

  renderBreakdownSection("2. INCOME ANALYSIS", data.incomeBreakdown, emeraldColor);
  if (data.incomes.length > 0) {
    ensureSpace(14);
    const highestInc = data.incomes.reduce((best, cur) => (cur.amount > best.amount ? cur : best), data.incomes[0]);
    const avgInc = roundAmount(data.summary.totalIncome / data.incomes.length);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(
      `Income Entries: ${data.incomes.length}  |  Avg Entry: INR ${formatIndianNumber(avgInc)}  |  Highest: ${highestInc.source} (INR ${formatIndianNumber(highestInc.amount)})`,
      14,
      currentY
    );
    currentY += 7;
  }

  renderBreakdownSection("3. EXPENSE ANALYSIS", data.expenseBreakdown, primaryColor);
  if (data.expenses.length > 0) {
    ensureSpace(14);
    const highestExp = data.expenses.reduce((best, cur) => (cur.amount > best.amount ? cur : best), data.expenses[0]);
    const periodDays = Math.max(
      1,
      Math.round((data.endDateInclusive.getTime() - data.startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const avgDailySpend = roundAmount(data.summary.totalExpenses / periodDays);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(
      `Expense Entries: ${data.expenses.length}  |  Avg Daily Spend: INR ${formatIndianNumber(avgDailySpend)}  |  Highest: ${highestExp.category} (INR ${formatIndianNumber(highestExp.amount)})`,
      14,
      currentY
    );
    currentY += 8;
  }

  // Vector Financial Charts: Expense Category Distribution + Monthly Cashflow
  if (data.expenseBreakdown.length > 0) {
    const topCats = data.expenseBreakdown.slice(0, 6);
    ensureSpace(14 + topCats.length * 7.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(darkText[0], darkText[1], darkText[2]);
    doc.text("EXPENSE CATEGORY DISTRIBUTION CHART", 14, currentY);
    currentY += 5;

    const maxCatAmt = Math.max(1, ...topCats.map((c) => c.amount));
    for (const cat of topCats) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(cat.label.slice(0, 18), 14, currentY + 3.2);
      doc.setFillColor(236, 236, 240);
      doc.rect(54, currentY, 100, 4, "F");
      const barW = Math.max(2, (cat.amount / maxCatAmt) * 100);
      doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.rect(54, currentY, barW, 4, "F");
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text(`${cat.percentage}%`, 158, currentY + 3.2);
      drawPdfCurrency(doc, cat.amount, 196, currentY + 3.2, { align: "right", color: darkText });
      currentY += 6.5;
    }
    currentY += 4;
  }

  if (data.monthlyComparison && data.monthlyComparison.length > 0) {
    const series = data.monthlyComparison.slice(-6);
    ensureSpace(50);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(darkText[0], darkText[1], darkText[2]);
    doc.text("MONTHLY INCOME VS EXPENSES CHART", 14, currentY);
    currentY += 5;

    const chartX = 18;
    const chartY = currentY;
    const chartW = 174;
    const chartH = 30;
    doc.setFillColor(250, 250, 252);
    doc.setDrawColor(228, 228, 231);
    doc.rect(chartX, chartY, chartW, chartH, "FD");

    const maxVal = Math.max(1, ...series.flatMap((m) => [m.Income, m.Expenses]));
    const slotW = chartW / series.length;
    const barW = Math.min(10, slotW * 0.28);

    series.forEach((m, idx) => {
      const centerX = chartX + slotW * (idx + 0.5);
      const incH = Math.max(1, (m.Income / maxVal) * (chartH - 6));
      const expH = Math.max(1, (m.Expenses / maxVal) * (chartH - 6));

      doc.setFillColor(emeraldColor[0], emeraldColor[1], emeraldColor[2]);
      doc.rect(centerX - barW - 1, chartY + chartH - incH, barW, incH, "F");
      doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.rect(centerX + 1, chartY + chartH - expH, barW, expH, "F");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text(m.month.slice(0, 8), centerX, chartY + chartH + 4, { align: "center" });
    });

    currentY = chartY + chartH + 10;
  }

  // 4. Budget Allocation & Utilization
  ensureSpace(22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("4. BUDGET ALLOCATION & UTILIZATION", 14, currentY);
  currentY += 5;

  if (data.budgetRows.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text("No budgets allocated for months in this reporting period.", 14, currentY);
    currentY += 8;
  } else {
    const drawBudgetHeader = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text("Month", 14, currentY);
      doc.text("Category", 52, currentY);
      doc.text("Allocated", 118, currentY, { align: "right" });
      doc.text("Spent", 148, currentY, { align: "right" });
      doc.text("Remaining", 178, currentY, { align: "right" });
      doc.text("Used", 196, currentY, { align: "right" });
      currentY += 2;
      doc.setDrawColor(220, 220, 225);
      doc.line(14, currentY, 196, currentY);
      currentY += 5;
    };
    drawBudgetHeader();

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const row of data.budgetRows) {
      if (currentY + 7 > pageBottomY) {
        doc.addPage();
        drawHeaderBanner(true);
        currentY = 24;
        drawBudgetHeader();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
      }
      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(row.monthLabel.slice(0, 18), 14, currentY);
      doc.text(row.categoryLabel, 52, currentY);
      drawPdfCurrency(doc, row.allocated, 118, currentY, { align: "right", color: darkText });
      drawPdfCurrency(doc, row.spent, 148, currentY, { align: "right", color: primaryColor });
      drawPdfCurrency(doc, row.remaining, 178, currentY, { align: "right", color: emeraldColor });
      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(`${row.utilizationPercent}%`, 196, currentY, { align: "right" });
      currentY += 5.5;
    }
    currentY += 5;
  }

  // 5. Wealth & Obligation Modules Summary
  ensureSpace(34);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("5. WALLETS, DEBTS, LENDING, PORTFOLIO, SUBSCRIPTIONS & GOALS", 14, currentY);
  currentY += 6;

  const moduleLines: { label: string; amt: number; extra: string }[] = [
    {
      label: `Active Wallets (${agg.activeWallets.length})`,
      amt: agg.totalWalletLiquid,
      extra: agg.totalCreditOwed > 0 ? `Credit owed: INR ${formatIndianNumber(agg.totalCreditOwed)}` : "Liquid cash & bank",
    },
    {
      label: `Loans & Debts (${agg.debtDetails.length})`,
      amt: agg.totalDebtOutstanding,
      extra: `Repaid: INR ${formatIndianNumber(agg.totalDebtRepaid)} of INR ${formatIndianNumber(agg.totalOriginalDebt)}`,
    },
    {
      label: `Lending Receivables (${agg.lendDetails.length})`,
      amt: agg.totalLendOutstanding,
      extra: `Recovered: INR ${formatIndianNumber(agg.totalLendReceived)} of INR ${formatIndianNumber(agg.totalLent)}`,
    },
    {
      label: `Investment Portfolio (${(data.assets || []).length} assets)`,
      amt: agg.portfolio.totalCurrentValue,
      extra: `Return: ${agg.portfolio.returnPercentage}%`,
    },
    {
      label: `Active Subscriptions (${agg.activeSubs.length})`,
      amt: agg.monthlySubCost,
      extra: `Annualized: INR ${formatIndianNumber(agg.annualSubCost)}/yr`,
    },
    {
      label: `Savings Goals (${agg.goals.length})`,
      amt: roundAmount(sumAmounts(agg.goals.map((g) => g.currentSavedAmount))),
      extra: `${agg.goals.filter((g) => g.status === "completed").length} completed`,
    },
  ];

  doc.setFontSize(8.5);
  for (const ml of moduleLines) {
    ensureSpace(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(darkText[0], darkText[1], darkText[2]);
    doc.text(ml.label, 14, currentY);
    drawPdfCurrency(doc, ml.amt, 110, currentY, { color: darkText });
    doc.setFont("helvetica", "normal");
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(ml.extra, 142, currentY);
    currentY += 6;
  }
  currentY += 4;

  // Detailed sub-tables for active Wealth & Obligation records
  const renderSubTable = (
    heading: string,
    headers: { label: string; x: number; align?: "left" | "right" }[],
    rows: { cells: { text: string; amount?: number; color?: [number, number, number] }[] }[]
  ) => {
    if (rows.length === 0) return;
    ensureSpace(18);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(darkText[0], darkText[1], darkText[2]);
    doc.text(heading, 14, currentY);
    currentY += 4.5;

    const drawHdr = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      headers.forEach((h) => doc.text(h.label, h.x, currentY, h.align ? { align: h.align } : undefined));
      currentY += 1.8;
      doc.setDrawColor(225, 225, 230);
      doc.line(14, currentY, 196, currentY);
      currentY += 4.2;
    };
    drawHdr();

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    for (const r of rows) {
      if (currentY + 6 > pageBottomY) {
        doc.addPage();
        drawHeaderBanner(true);
        currentY = 24;
        drawHdr();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.8);
      }
      r.cells.forEach((cell, idx) => {
        const hdr = headers[idx];
        if (cell.amount !== undefined) {
          drawPdfCurrency(doc, cell.amount, hdr.x, currentY, {
            align: hdr.align || "left",
            color: cell.color || darkText,
          });
        } else {
          doc.setTextColor(...(cell.color || darkText));
          doc.text(cell.text, hdr.x, currentY, hdr.align ? { align: hdr.align } : undefined);
        }
      });
      currentY += 5;
    }
    currentY += 3;
  };

  renderSubTable(
    "Wallet Balances",
    [
      { label: "Wallet", x: 14 },
      { label: "Type", x: 78 },
      { label: "Opening", x: 142, align: "right" },
      { label: "Current Balance", x: 196, align: "right" },
    ],
    agg.activeWallets.map((w) => ({
      cells: [
        { text: w.name.slice(0, 26) },
        { text: w.type },
        { text: "", amount: Number(w.startingBalance) || 0 },
        { text: "", amount: Number(w.currentBalance) || 0, color: emeraldColor },
      ],
    }))
  );

  renderSubTable(
    "Debt Obligations",
    [
      { label: "Debt", x: 14 },
      { label: "Lender", x: 70 },
      { label: "Principal", x: 132, align: "right" },
      { label: "Repaid", x: 164, align: "right" },
      { label: "Outstanding", x: 196, align: "right" },
    ],
    agg.debtDetails.map(({ debt, calc }) => ({
      cells: [
        { text: debt.debtName.slice(0, 24) },
        { text: debt.personName.slice(0, 20) },
        { text: "", amount: calc.principal },
        { text: "", amount: calc.totalRepaid, color: emeraldColor },
        { text: "", amount: calc.outstandingBalance, color: primaryColor },
      ],
    }))
  );

  renderSubTable(
    "Lending Receivables",
    [
      { label: "Title", x: 14 },
      { label: "Borrower", x: 72 },
      { label: "Lent", x: 132, align: "right" },
      { label: "Recovered", x: 164, align: "right" },
      { label: "Receivable", x: 196, align: "right" },
    ],
    agg.lendDetails.map(({ lend, calc }) => ({
      cells: [
        { text: lend.lendName.slice(0, 24) },
        { text: lend.personName.slice(0, 20) },
        { text: "", amount: calc.principal },
        { text: "", amount: calc.totalPaid, color: emeraldColor },
        { text: "", amount: calc.outstandingBalance },
      ],
    }))
  );

  renderSubTable(
    "Investment Portfolio Holdings",
    [
      { label: "Asset", x: 14 },
      { label: "Category", x: 76 },
      { label: "Invested", x: 136, align: "right" },
      { label: "Current Value", x: 172, align: "right" },
      { label: "Return", x: 196, align: "right" },
    ],
    (data.assets || []).map((a) => {
      const gain = roundAmount(a.currentValue - a.investmentAmount);
      const pct = a.investmentAmount > 0 ? Math.round((gain / a.investmentAmount) * 1000) / 10 : 0;
      return {
        cells: [
          { text: a.assetName.slice(0, 26) },
          { text: a.category.slice(0, 16) },
          { text: "", amount: a.investmentAmount },
          { text: "", amount: a.currentValue, color: emeraldColor },
          { text: `${pct >= 0 ? "+" : ""}${pct}%`, color: pct >= 0 ? emeraldColor : primaryColor },
        ],
      };
    })
  );

  renderSubTable(
    "Subscriptions & Savings Goals",
    [
      { label: "Item", x: 14 },
      { label: "Type / Cycle", x: 82 },
      { label: "Status", x: 130 },
      { label: "Amount / Saved", x: 196, align: "right" },
    ],
    [
      ...(data.subscriptions || []).map((s) => ({
        cells: [
          { text: s.name.slice(0, 28) },
          { text: `Sub (${s.billingCycle})` },
          { text: s.status },
          { text: "", amount: s.amount },
        ],
      })),
      ...agg.goals.map((g) => ({
        cells: [
          { text: g.name.slice(0, 28) },
          { text: `Goal (Target INR ${formatIndianNumber(g.targetAmount)})` },
          { text: g.status },
          { text: "", amount: g.currentSavedAmount, color: emeraldColor },
        ],
      })),
    ]
  );

  // 6. Calculated Financial Insights
  ensureSpace(26);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("6. CALCULATED FINANCIAL INSIGHTS (VERIFIED FACTS)", 14, currentY);
  currentY += 5.5;

  const insights: string[] = [];
  if (data.expenseBreakdown[0]) {
    insights.push(
      `Highest expense category: ${data.expenseBreakdown[0].label} (${data.expenseBreakdown[0].percentage}% of period spend).`
    );
  }
  const overBudgetCats = data.budgetRows.filter((r) => r.isExceeded).map((r) => r.categoryLabel);
  if (overBudgetCats.length > 0) {
    insights.push(`Categories over budget: ${overBudgetCats.join(", ")}.`);
  } else if (data.budgetRows.length > 0) {
    insights.push("All allocated category budgets remained within limit for this period.");
  }
  insights.push(
    `Period net cashflow is ${data.summary.netSavings >= 0 ? "surplus" : "deficit"} with a ${data.summary.savingsRate}% savings rate.`
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
  for (const ins of insights) {
    ensureSpace(6);
    doc.text(`• ${ins}`, 16, currentY);
    currentY += 5;
  }
  currentY += 4;

  // 7. Detailed Transaction Ledger
  ensureSpace(22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("7. DETAILED TRANSACTION LEDGER", 14, currentY);
  currentY += 5;

  const unifiedTransactions = [
    ...data.incomes.map((i) => ({
      date: i.date,
      flow: "Income",
      label: i.source,
      wallet: i.walletName || "-",
      amount: i.amount,
      notes: i.notes || "",
    })),
    ...data.expenses.map((e) => ({
      date: e.date,
      flow: "Expense",
      label: e.category,
      wallet: e.walletName || "-",
      amount: -Math.abs(e.amount),
      notes: e.notes || "",
    })),
  ].sort((a, b) => compareDatesDesc(a.date, b.date));

  if (unifiedTransactions.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text("No transactions recorded in this reporting period.", 14, currentY);
  } else {
    const drawTxTableHeader = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text("Date (IST)", 14, currentY);
      doc.text("Type", 42, currentY);
      doc.text("Category", 60, currentY);
      doc.text("Wallet", 90, currentY);
      doc.text("Notes", 118, currentY);
      doc.text("Amount", 196, currentY, { align: "right" });
      currentY += 2;
      doc.setDrawColor(220, 220, 225);
      doc.line(14, currentY, 196, currentY);
      currentY += 5;
    };

    drawTxTableHeader();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);

    for (const tx of unifiedTransactions) {
      if (currentY + 6 > pageBottomY) {
        doc.addPage();
        drawHeaderBanner(true);
        currentY = 24;
        drawTxTableHeader();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
      }

      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(formatSafeDate(tx.date, "yyyy-MM-dd"), 14, currentY);
      doc.text(tx.flow, 42, currentY);
      doc.text(String(tx.label).slice(0, 14), 60, currentY);
      doc.text(String(tx.wallet).slice(0, 13), 90, currentY);
      doc.text((tx.notes || "-").slice(0, 26), 118, currentY);
      drawPdfCurrency(doc, Math.abs(tx.amount), 196, currentY, {
        align: "right",
        forcePrefix: tx.amount >= 0 ? "+" : "-",
        color: tx.amount >= 0 ? emeraldColor : primaryColor,
      });
      currentY += 5.5;
    }
  }

  // Page Footer with Page X of Y on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(`Budgetly Financial Statement • ${data.periodLabel}`, 14, 289);
    doc.text(`Page ${p} of ${totalPages}`, 196, 289, { align: "right" });
  }

  return doc;
}

export function exportPDF(data: ReportExportPayload): void {
  const doc = buildPDFDocument(data);
  doc.save(
    `budgetly_statement_${formatSafeDate(data.startDate, "yyyyMMdd")}_${formatSafeDate(
      data.endDateInclusive,
      "yyyyMMdd"
    )}.pdf`
  );
}

export function buildGullakModuleExport(
  userName: string,
  transactions: GullakTransaction[],
  currentSavings: number,
  goalAmount: number
): ModuleExportTable {
  const active = transactions.filter((t) => !t.isDeleted);
  const totalDep = sumAmounts(active.filter((t) => t.type === "deposit").map((t) => t.amount));
  const totalWith = sumAmounts(active.filter((t) => t.type === "withdrawal").map((t) => t.amount));
  return {
    title: "Savings Gullak Statement",
    subtitle: "Deposits, withdrawals, and target progress",
    userName,
    periodLabel: "All Gullak Activity",
    summaryMetrics: [
      { label: "Current Balance", value: `${currentSavings}`, numericAmount: currentSavings },
      { label: "Goal Target", value: `${goalAmount}`, numericAmount: goalAmount },
      { label: "Total Deposits", value: `${totalDep}`, numericAmount: totalDep },
      { label: "Total Withdrawals", value: `${totalWith}`, numericAmount: totalWith },
    ],
    headers: ["Date (IST)", "Type", "Amount (INR)", "Notes"],
    rows: active.map((t) => [
      formatSafeDate(t.date, "yyyy-MM-dd HH:mm"),
      t.type,
      t.amount,
      t.notes || "-",
    ]),
    filenamePrefix: "budgetly_gullak",
  };
}

export function getSafeDateString(val: unknown): string {
  const d = toSafeDate(val);
  return d ? formatSafeDate(d, "yyyy-MM-dd") : "—";
}
