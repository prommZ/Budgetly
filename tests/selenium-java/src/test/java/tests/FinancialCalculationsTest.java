package tests;

import assertions.FinancialAssertions;
import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.DashboardPage;
import pages.ReportsPage;

public class FinancialCalculationsTest extends BaseTest {

    @Test
    @DisplayName("Dashboard current-month Income/Expenses reconcile identically with Reports statement KPIs")
    public void testDashboardReconcilesWithReports() {
        DashboardPage dashboard = loginAsPrimaryUser();
        double dashIncome = FinancialAssertions.parseCurrencyText(dashboard.getMonthlyIncomeText());
        double dashExpenses = FinancialAssertions.parseCurrencyText(dashboard.getMonthlyExpensesText());

        ReportsPage reports = new ReportsPage(driver).open();
        reports.selectPreset("this-month");

        double repIncome = FinancialAssertions.parseCurrencyText(reports.getIncomeKpiText());
        double repExpenses = FinancialAssertions.parseCurrencyText(reports.getExpensesKpiText());
        double repSavings = FinancialAssertions.parseCurrencyText(reports.getSavingsKpiText());

        Assertions.assertEquals(dashIncome, repIncome, 1.0, "Dashboard Monthly Income must match Reports Total Income");
        Assertions.assertEquals(dashExpenses, repExpenses, 1.0, "Dashboard Monthly Expenses must match Reports Total Expenses");
        Assertions.assertEquals(repIncome - repExpenses, repSavings, 1.0, "Reports Net Savings must equal Income - Expenses");
    }
}
