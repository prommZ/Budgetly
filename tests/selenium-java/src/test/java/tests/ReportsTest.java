package tests;

import assertions.FinancialAssertions;
import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.ReportsPage;

public class ReportsTest extends BaseTest {

    @Test
    @DisplayName("Reports page displays consistent KPI totals and supports period filter presets")
    public void testReportsSummaryAndPresets() {
        loginAsPrimaryUser();
        ReportsPage reportsPage = new ReportsPage(driver).open();

        double income = FinancialAssertions.parseCurrencyText(reportsPage.getIncomeKpiText());
        double expenses = FinancialAssertions.parseCurrencyText(reportsPage.getExpensesKpiText());
        double netSavings = FinancialAssertions.parseCurrencyText(reportsPage.getSavingsKpiText());
        Assertions.assertEquals(income - expenses, netSavings, 1.0, "Net savings must equal Income - Expenses");

        reportsPage.selectPreset("last-month");
        waitHelper.waitForPageReady();
        double prevIncome = FinancialAssertions.parseCurrencyText(reportsPage.getIncomeKpiText());
        Assertions.assertTrue(prevIncome >= 110000.0, "Previous month report should include seeded prior salary");

        reportsPage.selectPreset("this-month");
    }
}
