import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { format } from "date-fns";
import { Expense, Income } from "@/types";
import { formatCurrency } from "./utils";
import { formatSafeDate } from "./date-utils";

interface ExportData {
  userName: string;
  userEmail: string;
  startDate: Date;
  endDate: Date;
  expenses: Expense[];
  incomes: Income[];
  totalIncome: number;
  totalExpense: number;
  totalSavings: number;
  savingsRate: number;
}

// ─── Export Excel Function ───────────────────────────────
export function exportExcel(data: ExportData) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Financial Summary
  const summaryRows = [
    ["Budgetly Financial Report Summary"],
    [`Period: ${format(data.startDate, "yyyy-MM-dd")} to ${format(data.endDate, "yyyy-MM-dd")}`],
    ["Generated on:", format(new Date(), "yyyy-MM-dd HH:mm")],
    [],
    ["Metric", "Value (INR)"],
    ["Total Income", data.totalIncome],
    ["Total Expense", data.totalExpense],
    ["Net Savings", data.totalSavings],
    ["Savings Rate (%)", `${data.savingsRate}%`],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, "Summary");

  // Sheet 2: Expenses Details
  const expenseHeaders = [["Date", "Category", "Amount (INR)", "Notes"]];
  const expenseRows = data.expenses.map((e) => [
    formatSafeDate(e.date, "yyyy-MM-dd HH:mm"),
    e.category,
    e.amount,
    e.notes || "",
  ]);
  const expenseSheet = XLSX.utils.aoa_to_sheet([...expenseHeaders, ...expenseRows]);
  XLSX.utils.book_append_sheet(wb, expenseSheet, "Expenses");

  // Sheet 3: Incomes Details
  const incomeHeaders = [["Date", "Source", "Amount (INR)", "Notes"]];
  const incomeRows = data.incomes.map((i) => [
    formatSafeDate(i.date, "yyyy-MM-dd HH:mm"),
    i.source,
    i.amount,
    i.notes || "",
  ]);
  const incomeSheet = XLSX.utils.aoa_to_sheet([...incomeHeaders, ...incomeRows]);
  XLSX.utils.book_append_sheet(wb, incomeSheet, "Incomes");

  // Trigger Excel file download
  XLSX.writeFile(
    wb,
    `budgetly_report_${format(data.startDate, "yyyyMMdd")}_${format(data.endDate, "yyyyMMdd")}.xlsx`
  );
}

// ─── Export PDF Function ─────────────────────────────────
export function exportPDF(data: ExportData) {
  const doc = new jsPDF();

  // Branding Colors
  const primaryColor = [255, 91, 138]; // Budgetly pink (#ff5b8a)
  const textColor = [24, 24, 27];

  // Title Branding
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, 210, 15, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("BUDGETLY — FINANCIAL STATEMENT", 14, 10);

  // User Profile details
  doc.setTextColor(textColor[0], textColor[1], textColor[2]);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`User Profile: ${data.userName} (${data.userEmail})`, 14, 25);
  doc.text(
    `Report Period: ${format(data.startDate, "MMMM dd, yyyy")} to ${format(data.endDate, "MMMM dd, yyyy")}`,
    14,
    30
  );
  doc.text(`Generated on: ${format(new Date(), "MMMM dd, yyyy HH:mm")}`, 14, 35);

  // Summary Ledger Table
  doc.setFillColor(245, 245, 245);
  doc.rect(14, 42, 182, 35, "F");
  doc.setDrawColor(228, 228, 231);
  doc.rect(14, 42, 182, 35, "S");

  doc.setFont("helvetica", "bold");
  doc.text("FINANCIAL SUMMARY STATS", 20, 48);

  doc.setFont("helvetica", "normal");
  doc.text(`Total Income:`, 20, 56);
  doc.text(formatCurrency(data.totalIncome), 70, 56);

  doc.text(`Total Expense:`, 20, 62);
  doc.text(formatCurrency(data.totalExpense), 70, 62);

  doc.text(`Net Savings:`, 20, 68);
  doc.text(formatCurrency(data.totalSavings), 70, 68);

  doc.text(`Savings Rate (%):`, 20, 74);
  doc.text(`${data.savingsRate}%`, 70, 74);

  // List Transactions Headers
  let currentY = 90;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("TRANSACTIONS RECORD (RECENT EXPENSES)", 14, currentY);
  currentY += 6;

  // Expenses grid lines
  doc.setFontSize(9);
  doc.text("Date", 14, currentY);
  doc.text("Category", 50, currentY);
  doc.text("Notes", 90, currentY);
  doc.text("Amount (INR)", 170, currentY);
  currentY += 2;
  doc.line(14, currentY, 196, currentY);
  currentY += 5;

  doc.setFont("helvetica", "normal");
  const limitCount = Math.min(data.expenses.length, 15);
  for (let i = 0; i < limitCount; i++) {
    const exp = data.expenses[i];
    doc.text(formatSafeDate(exp.date, "yyyy-MM-dd"), 14, currentY);
    doc.text(exp.category, 50, currentY);
    doc.text((exp.notes || "").substring(0, 35), 90, currentY);
    doc.text(`-${formatCurrency(exp.amount)}`, 170, currentY);
    currentY += 6;

    // Page overflow handler
    if (currentY > 280) {
      doc.addPage();
      currentY = 20;
    }
  }

  // Save PDF output
  doc.save(
    `budgetly_statement_${format(data.startDate, "yyyyMMdd")}_${format(data.endDate, "yyyyMMdd")}.pdf`
  );
}
