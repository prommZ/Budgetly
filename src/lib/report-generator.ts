import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { Expense, Income } from "@/types";
import { compareDatesDesc, formatSafeDate } from "./date-utils";
import {
  BudgetRowSummary,
  CategoryBreakdownItem,
  PeriodFinancialSummary,
} from "./financial-calculations";

export interface ReportExportPayload {
  userName: string;
  userEmail: string;
  periodLabel: string;
  startDate: Date;
  endDateInclusive: Date;
  summary: PeriodFinancialSummary;
  incomeBreakdown: CategoryBreakdownItem[];
  expenseBreakdown: CategoryBreakdownItem[];
  budgetRows: BudgetRowSummary[];
  expenses: Expense[];
  incomes: Income[];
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
 * Returns the horizontal width consumed by the glyph.
 */
function drawVectorRupeeGlyph(
  doc: jsPDF,
  x: number,
  baselineY: number,
  fontSizePt: number,
  color: [number, number, number]
): number {
  // Convert font size from points to mm (1 pt = 0.352778 mm); cap height ~ 0.72 * fontSize
  const h = fontSizePt * 0.352778 * 0.72;
  const w = h * 0.62;
  const topY = baselineY - h;
  const lineWidth = Math.max(0.22, h * 0.105);

  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(lineWidth);

  // Top horizontal bar
  doc.line(x, topY + h * 0.05, x + w, topY + h * 0.05);
  // Second horizontal bar
  doc.line(x, topY + h * 0.28, x + w * 0.92, topY + h * 0.28);

  // Curved loop from top bar down to waist (topY + 0.56h) and back to left
  doc.lines(
    [
      [w * 0.52, 0, w * 0.62, h * 0.26, 0, h * 0.50],
    ],
    x + w * 0.12,
    topY + h * 0.05,
    [1, 1],
    "S",
    false
  );

  // Diagonal tail leg from waist to bottom-right
  doc.line(x + w * 0.12, topY + h * 0.55, x + w * 0.72, baselineY);

  return w + h * 0.16;
}

/**
 * Renders a currency amount with a crisp vector ₹ glyph in jsPDF,
 * preventing Helvetica Unicode glyph corruption (¹ / â‚¹).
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

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates and downloads a structured CSV report including summary, breakdowns,
 * historical budget utilization, and detailed transactions.
 */
export function buildCSVContent(data: ReportExportPayload): string {
  const rows: (string | number)[][] = [
    ["Budgetly Financial Statement"],
    ["User Name", data.userName],
    ["Email", data.userEmail],
    ["Reporting Period", data.periodLabel],
    ["Generated On (IST)", formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")],
    [],
    ["FINANCIAL SUMMARY"],
    ["Metric", "Value"],
    ["Total Income (INR)", data.summary.totalIncome],
    ["Total Expenses (INR)", data.summary.totalExpenses],
    ["Net Savings (INR)", data.summary.netSavings],
    ["Savings Rate (%)", `${data.summary.savingsRate}%`],
    ["Budget Allocated (INR)", data.summary.budgetAllocated],
    ["Budget Utilized (INR)", data.summary.budgetUtilized],
    ["Budget Utilization (%)", `${data.summary.budgetUtilizationPercent}%`],
    ["Remaining Budget (INR)", data.summary.remainingBudget],
    [],
    ["CATEGORY-WISE INCOME"],
    ["Source", "Amount (INR)", "Share (%)", "Transactions"],
    ...data.incomeBreakdown.map((item) => [
      item.label,
      item.amount,
      `${item.percentage}%`,
      item.count,
    ]),
    [],
    ["CATEGORY-WISE EXPENSES"],
    ["Category", "Amount (INR)", "Share (%)", "Transactions"],
    ...data.expenseBreakdown.map((item) => [
      item.label,
      item.amount,
      `${item.percentage}%`,
      item.count,
    ]),
    [],
    ["BUDGET ALLOCATION & UTILIZATION"],
    ["Month", "Category", "Allocated (INR)", "Actual Spent (INR)", "Remaining (INR)", "Utilization (%)"],
    ...data.budgetRows.map((row) => [
      row.monthLabel,
      row.categoryLabel,
      row.allocated,
      row.spent,
      row.remaining,
      `${row.utilizationPercent}%`,
    ]),
    [],
    ["TRANSACTION HISTORY"],
    ["Date (IST)", "Type", "Category / Source", "Amount (INR)", "Notes"],
  ];

  const unifiedTransactions = [
    ...data.incomes.map((i) => ({
      date: i.date,
      type: "Income",
      categoryOrSource: i.source,
      amount: i.amount,
      notes: i.notes || "",
    })),
    ...data.expenses.map((e) => ({
      date: e.date,
      type: "Expense",
      categoryOrSource: e.category,
      amount: -Math.abs(e.amount),
      notes: e.notes || "",
    })),
  ].sort((a, b) => compareDatesDesc(a.date, b.date));

  for (const tx of unifiedTransactions) {
    rows.push([
      formatSafeDate(tx.date, "yyyy-MM-dd HH:mm"),
      tx.type,
      tx.categoryOrSource,
      tx.amount,
      tx.notes,
    ]);
  }

  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

export function exportCSV(data: ReportExportPayload): void {
  const csvContent = "\uFEFF" + buildCSVContent(data);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `budgetly_statement_${formatSafeDate(
    data.startDate,
    "yyyyMMdd"
  )}_${formatSafeDate(data.endDateInclusive, "yyyyMMdd")}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// ─── Export Excel Function (preserved) ───────────────────
export function exportExcel(data: ReportExportPayload) {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ["Budgetly Financial Report Summary"],
    ["User:", `${data.userName} (${data.userEmail})`],
    ["Period:", data.periodLabel],
    ["Generated on (IST):", formatSafeDate(new Date(), "yyyy-MM-dd HH:mm")],
    [],
    ["Metric", "Value (INR)"],
    ["Total Income", data.summary.totalIncome],
    ["Total Expenses", data.summary.totalExpenses],
    ["Net Savings", data.summary.netSavings],
    ["Savings Rate (%)", `${data.summary.savingsRate}%`],
    ["Budget Allocated", data.summary.budgetAllocated],
    ["Budget Utilized", data.summary.budgetUtilized],
    ["Remaining Budget", data.summary.remainingBudget],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), "Summary");

  const budgetHeaders = [["Month", "Category", "Allocated (INR)", "Spent (INR)", "Remaining (INR)", "Utilization (%)"]];
  const budgetRows = data.budgetRows.map((r) => [
    r.monthLabel,
    r.categoryLabel,
    r.allocated,
    r.spent,
    r.remaining,
    `${r.utilizationPercent}%`,
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([...budgetHeaders, ...budgetRows]),
    "Budgets"
  );

  const expenseHeaders = [["Date (IST)", "Category", "Amount (INR)", "Notes"]];
  const expenseRows = data.expenses.map((e) => [
    formatSafeDate(e.date, "yyyy-MM-dd HH:mm"),
    e.category,
    e.amount,
    e.notes || "",
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([...expenseHeaders, ...expenseRows]),
    "Expenses"
  );

  const incomeHeaders = [["Date (IST)", "Source", "Amount (INR)", "Notes"]];
  const incomeRows = data.incomes.map((i) => [
    formatSafeDate(i.date, "yyyy-MM-dd HH:mm"),
    i.source,
    i.amount,
    i.notes || "",
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([...incomeHeaders, ...incomeRows]),
    "Incomes"
  );

  XLSX.writeFile(
    wb,
    `budgetly_report_${formatSafeDate(data.startDate, "yyyyMMdd")}_${formatSafeDate(
      data.endDateInclusive,
      "yyyyMMdd"
    )}.xlsx`
  );
}

// ─── Export PDF Function (with crisp vector ₹ symbol) ─────
export function buildPDFDocument(data: ReportExportPayload): jsPDF {
  const doc = new jsPDF();
  const primaryColor: [number, number, number] = [255, 91, 138]; // Budgetly pink
  const darkText: [number, number, number] = [24, 24, 27];
  const mutedText: [number, number, number] = [100, 116, 139];
  const emeraldColor: [number, number, number] = [16, 185, 129];
  const pageBottomY = 278;

  const drawHeaderBanner = (isContinuation: boolean) => {
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(0, 0, 210, 16, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(
      isContinuation ? "BUDGETLY — FINANCIAL STATEMENT (CONTINUED)" : "BUDGETLY — FINANCIAL STATEMENT",
      14,
      10.5
    );
  };

  let currentY = 24;
  const ensureSpace = (neededMm: number) => {
    if (currentY + neededMm > pageBottomY) {
      doc.addPage();
      drawHeaderBanner(true);
      currentY = 24;
    }
  };

  drawHeaderBanner(false);

  // User & Period Metadata
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Account Holder: ${data.userName}${data.userEmail ? ` (${data.userEmail})` : ""}`, 14, currentY);
  currentY += 5;
  doc.text(`Reporting Period: ${data.periodLabel} (IST)`, 14, currentY);
  currentY += 5;
  doc.text(`Generated On: ${formatSafeDate(new Date(), "MMMM dd, yyyy HH:mm")} IST`, 14, currentY);
  currentY += 7;

  // Financial Summary Box
  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(228, 228, 231);
  doc.rect(14, currentY, 182, 42, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("FINANCIAL & BUDGET SUMMARY", 18, currentY + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);

  // Left Column
  doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
  doc.text("Total Income:", 18, currentY + 15);
  doc.text("Total Expenses:", 18, currentY + 22);
  doc.text("Net Savings:", 18, currentY + 29);
  doc.text("Savings Rate:", 18, currentY + 36);

  doc.setFont("helvetica", "bold");
  drawPdfCurrency(doc, data.summary.totalIncome, 62, currentY + 15, { color: emeraldColor });
  drawPdfCurrency(doc, data.summary.totalExpenses, 62, currentY + 22, { color: primaryColor });
  drawPdfCurrency(doc, data.summary.netSavings, 62, currentY + 29, {
    color: data.summary.netSavings >= 0 ? emeraldColor : primaryColor,
  });
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text(`${data.summary.savingsRate}%`, 62, currentY + 36);

  // Right Column
  doc.setFont("helvetica", "normal");
  doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
  doc.text("Budget Allocated:", 110, currentY + 15);
  doc.text("Budget Utilized:", 110, currentY + 22);
  doc.text("Remaining Budget:", 110, currentY + 29);
  doc.text("Utilization Rate:", 110, currentY + 36);

  doc.setFont("helvetica", "bold");
  drawPdfCurrency(doc, data.summary.budgetAllocated, 155, currentY + 15, { color: darkText });
  drawPdfCurrency(doc, data.summary.budgetUtilized, 155, currentY + 22, { color: primaryColor });
  drawPdfCurrency(doc, data.summary.remainingBudget, 155, currentY + 29, { color: emeraldColor });
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text(`${data.summary.budgetUtilizationPercent}%`, 155, currentY + 36);

  currentY += 50;

  // Helper to render Category Breakdown sections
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
    currentY += 4;
  };

  renderBreakdownSection("CATEGORY-WISE INCOME", data.incomeBreakdown, emeraldColor);
  renderBreakdownSection("CATEGORY-WISE EXPENSES", data.expenseBreakdown, primaryColor);

  // Budget Allocation & Utilization Table
  ensureSpace(22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("BUDGET ALLOCATION & UTILIZATION", 14, currentY);
  currentY += 5;

  if (data.budgetRows.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text("No budgets allocated for months in this reporting period.", 14, currentY);
    currentY += 8;
  } else {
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

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const row of data.budgetRows) {
      ensureSpace(7);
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
    currentY += 4;
  }

  // Transaction History Table
  ensureSpace(22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(darkText[0], darkText[1], darkText[2]);
  doc.text("DETAILED TRANSACTION HISTORY", 14, currentY);
  currentY += 5;

  const unifiedTransactions = [
    ...data.incomes.map((i) => ({
      date: i.date,
      flow: "Income",
      label: i.source,
      amount: i.amount,
      notes: i.notes || "",
    })),
    ...data.expenses.map((e) => ({
      date: e.date,
      flow: "Expense",
      label: e.category,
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
      doc.setFontSize(8.5);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text("Date (IST)", 14, currentY);
      doc.text("Type", 48, currentY);
      doc.text("Category/Source", 68, currentY);
      doc.text("Notes", 104, currentY);
      doc.text("Amount", 196, currentY, { align: "right" });
      currentY += 2;
      doc.setDrawColor(220, 220, 225);
      doc.line(14, currentY, 196, currentY);
      currentY += 5;
    };

    drawTxTableHeader();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    for (const tx of unifiedTransactions) {
      if (currentY + 6 > pageBottomY) {
        doc.addPage();
        drawHeaderBanner(true);
        currentY = 24;
        drawTxTableHeader();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
      }

      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(formatSafeDate(tx.date, "yyyy-MM-dd"), 14, currentY);
      doc.text(tx.flow, 48, currentY);
      doc.text(String(tx.label).slice(0, 18), 68, currentY);
      doc.text((tx.notes || "-").slice(0, 34), 104, currentY);
      drawPdfCurrency(doc, Math.abs(tx.amount), 196, currentY, {
        align: "right",
        forcePrefix: tx.amount >= 0 ? "+" : "-",
        color: tx.amount >= 0 ? emeraldColor : primaryColor,
      });
      currentY += 5.5;
    }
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
