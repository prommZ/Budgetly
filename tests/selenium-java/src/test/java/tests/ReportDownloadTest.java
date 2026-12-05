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

        // 1. PDF Statement download + Apache PDFBox inspection
        Set<String> beforePdf = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportPdf();
        File pdfFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".pdf", beforePdf);
        int pageCount = DownloadVerifier.getPdfPageCount(pdfFile);
        String pdfText = DownloadVerifier.extractPdfText(pdfFile);
        Assertions.assertTrue(pageCount >= 2, "Bank-grade PDF report should have at least 2 pages, got " + pageCount);
        FinancialAssertions.assertContainsAllIgnoreCase(pdfText, "Budgetly", "Executive", "Summary");

        // 2. CSV Statement download + Apache Commons CSV inspection
        Set<String> beforeCsv = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportCsv();
        File csvFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".csv", beforeCsv);
        List<CSVRecord> csvRecords = DownloadVerifier.parseCsv(csvFile);
        Assertions.assertTrue(csvRecords.size() > 10, "CSV export must contain header + summary + transaction rows");
        boolean foundIncomeRow = csvRecords.stream().anyMatch(r -> r.size() >= 2 && r.get(0).contains("Total Income")
                && Math.abs(Double.parseDouble(r.get(1)) - expectedIncome) < 1.0);
        Assertions.assertTrue(foundIncomeRow, "CSV Total Income must match displayed KPI income " + expectedIncome);

        // 3. Excel 14-Sheet Workbook download + Apache POI inspection
        Set<String> beforeXlsx = DownloadVerifier.snapshotFileNames(downloadDir);
        reportsPage.exportExcel();
        File xlsxFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".xlsx", beforeXlsx);
        List<String> sheets = DownloadVerifier.getExcelSheetNames(xlsxFile);
        Assertions.assertEquals(14, sheets.size(), "Excel workbook must have all 14 sheets, found: " + sheets);
        Assertions.assertTrue(sheets.contains("Executive Summary"));
        Assertions.assertTrue(sheets.contains("Expenses"));
        Assertions.assertTrue(sheets.contains("Net Worth"));

        // 4. Module-specific CSV export from Expenses page
        ExpensesPage expensesPage = new ExpensesPage(driver).open();
        Set<String> beforeModCsv = DownloadVerifier.snapshotFileNames(downloadDir);
        expensesPage.exportCsv();
        File modCsv = DownloadVerifier.waitForDownloadedFile(downloadDir, ".csv", beforeModCsv);
        Assertions.assertTrue(modCsv.length() > 20, "Expenses module CSV should be non-empty");
    }
}
