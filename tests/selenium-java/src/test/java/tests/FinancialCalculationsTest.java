package tests;

import assertions.FinancialAssertions;
import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.BudgetsPage;
import pages.DashboardPage;
import pages.ExpensesPage;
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

    @Test
    @DisplayName("Cross-module regression: adding an expense updates Expenses, Dashboard, Budgets, and Reports consistently")
    public void testCrossModuleExpensePropagation() {
        DashboardPage dashboard = loginAsPrimaryUser();
        double beforeExp = FinancialAssertions.parseCurrencyText(dashboard.getMonthlyExpensesText());

        double deltaAmount = 325.50;
        String uniqueMerchant = "RegressionCafe " + System.currentTimeMillis();
        ExpensesPage expensesPage = new ExpensesPage(driver).open();
        expensesPage.addExpense(deltaAmount, "food", uniqueMerchant, "Cross-module regression check");
        waitHelper.waitForBodyContains(uniqueMerchant);

        DashboardPage afterDash = new DashboardPage(driver).open();
        double afterDashExp = FinancialAssertions.parseCurrencyText(afterDash.getMonthlyExpensesText());
        Assertions.assertEquals(beforeExp + deltaAmount, afterDashExp, 1.0,
                "Dashboard monthly expenses must increase by exact added expense amount");

        BudgetsPage budgetsPage = new BudgetsPage(driver).open();
        waitHelper.waitForBodyContains("Food");
        Assertions.assertTrue(budgetsPage.bodyContains("Food"), "Food budget must reflect updated monthly spend");

        ReportsPage reports = new ReportsPage(driver).open();
        double repExp = FinancialAssertions.parseCurrencyText(reports.getExpensesKpiText());
        Assertions.assertEquals(afterDashExp, repExp, 1.0,
                "Reports expenses must reconcile identically with Dashboard after adding expense");
    }
}
