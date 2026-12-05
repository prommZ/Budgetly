package tests;

import assertions.FinancialAssertions;
import base.BaseTest;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.ExpensesPage;
import pages.ReportsPage;
import utilities.DownloadVerifier;

import java.io.File;
import java.io.IOException;
import java.util.List;
import java.util.Set;

public class ReportDownloadTest extends BaseTest {

    @Test
    @DisplayName("Downloads and validates content integrity of Multi-Page PDF, CSV, and 14-Sheet Excel exports")
    public void testFullReportDownloadsAndModuleExports() throws IOException {
        loginAsPrimaryUser();
        ReportsPage reportsPage = new ReportsPage(driver).open();
        double expectedIncome = FinancialAssertions.parseCurrencyText(reportsPage.getIncomeKpiText());
        double expectedExpenses = FinancialAssertions.parseCurrencyText(reportsPage.getExpensesKpiText());
        double expectedSavings = FinancialAssertions.parseCurrencyText(reportsPage.getSavingsKpiText());

        // 1. PDF Statement download + Apache PDFBox inspection
        Set<String> beforePdf = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportPdf();
        File pdfFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".pdf", beforePdf);
        int pageCount = DownloadVerifier.getPdfPageCount(pdfFile);
        String pdfText = DownloadVerifier.extractPdfText(pdfFile);
        Assertions.assertTrue(pageCount >= 2, "Bank-grade PDF report should have at least 2 pages, got " + pageCount);
        FinancialAssertions.assertContainsAllIgnoreCase(
                pdfText,
                "Budgetly",
                "Executive",
                "Summary",
                "Aarav QA",
                "Expense Category Distribution",
                "Detailed Transaction Ledger",
                "Primary Monthly Salary",
                "Weekly Groceries"
        );

        // 2. CSV Statement download + Apache Commons CSV inspection
        Set<String> beforeCsv = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportCsv();
        File csvFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".csv", beforeCsv);
        List<CSVRecord> csvRecords = DownloadVerifier.parseCsv(csvFile);
        Assertions.assertTrue(csvRecords.size() > 10, "CSV export must contain header + summary + transaction rows");
        boolean foundIncomeRow = csvRecords.stream().anyMatch(r -> r.size() >= 2 && r.get(0).contains("Total Income")
                && Math.abs(Double.parseDouble(r.get(1)) - expectedIncome) < 1.0);
        boolean foundExpenseRow = csvRecords.stream().anyMatch(r -> r.size() >= 2 && r.get(0).contains("Total Expenses")
                && Math.abs(Double.parseDouble(r.get(1)) - expectedExpenses) < 1.0);
        boolean foundSavingsRow = csvRecords.stream().anyMatch(r -> r.size() >= 2 && r.get(0).contains("Net Savings")
                && Math.abs(Double.parseDouble(r.get(1)) - expectedSavings) < 1.0);
        Assertions.assertTrue(foundIncomeRow, "CSV Total Income must match displayed KPI income " + expectedIncome);
        Assertions.assertTrue(foundExpenseRow, "CSV Total Expenses must match displayed KPI expenses " + expectedExpenses);
        Assertions.assertTrue(foundSavingsRow, "CSV Net Savings must match displayed KPI savings " + expectedSavings);

        // 3. Excel 14-Sheet Workbook download + Apache POI inspection
        Set<String> beforeXlsx = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportExcel();
        File xlsxFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".xlsx", beforeXlsx);
        List<String> sheets = DownloadVerifier.getExcelSheetNames(xlsxFile);
        Assertions.assertEquals(14, sheets.size(), "Excel workbook must have all 14 sheets, found: " + sheets);
        Assertions.assertTrue(sheets.contains("Executive Summary"));
        Assertions.assertTrue(sheets.contains("Expenses"));
        Assertions.assertTrue(sheets.contains("Net Worth"));
        String execSheetText = DownloadVerifier.getExcelSheetText(xlsxFile, "Executive Summary");
        Assertions.assertTrue(execSheetText.contains("Total Income") && execSheetText.contains("135000"),
                "Excel Executive Summary must contain Total Income 135000, got: " + execSheetText);
        String expSheetText = DownloadVerifier.getExcelSheetText(xlsxFile, "Expenses");
        Assertions.assertTrue(expSheetText.contains("BigBasket") && expSheetText.contains("SUM("),
                "Excel Expenses sheet must include BigBasket and SUM formula");

        // 4. Date Range Accuracy check: Last Month preset export
        reportsPage.selectPreset("last-month");
        double prevIncome = FinancialAssertions.parseCurrencyText(reportsPage.getIncomeKpiText());
        Assertions.assertTrue(prevIncome >= 110000.0, "Last Month KPI income should reflect seeded 110000");
        Set<String> beforePrevCsv = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportCsv();
        File prevCsvFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".csv", beforePrevCsv);
        List<CSVRecord> prevCsvRecords = DownloadVerifier.parseCsv(prevCsvFile);
        boolean foundPrevIncome = prevCsvRecords.stream().anyMatch(r -> r.size() >= 2 && r.get(0).contains("Total Income")
                && Math.abs(Double.parseDouble(r.get(1)) - prevIncome) < 1.0);
        Assertions.assertTrue(foundPrevIncome, "Last-month CSV Total Income must match " + prevIncome);

        // 5. Module-specific CSV & PDF export from Expenses page
        ExpensesPage expensesPage = new ExpensesPage(driver).open();
        Set<String> beforeModCsv = DownloadVerifier.snapshotFileNames(downloadDir);
        expensesPage.exportCsv();
        File modCsv = DownloadVerifier.waitForDownloadedFile(downloadDir, ".csv", beforeModCsv);
        Assertions.assertTrue(modCsv.length() > 20, "Expenses module CSV should be non-empty");
        Set<String> beforeModPdf = DownloadVerifier.snapshotFileNames(downloadDir);
        expensesPage.exportPdf();
        File modPdf = DownloadVerifier.waitForDownloadedFile(downloadDir, ".pdf", beforeModPdf);
        Assertions.assertTrue(DownloadVerifier.getPdfPageCount(modPdf) >= 1, "Expenses module PDF must open cleanly");
    }
}
