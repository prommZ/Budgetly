package tests;

import assertions.FinancialAssertions;
import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.DashboardPage;

public class DashboardTest extends BaseTest {

    @Test
    @DisplayName("Dashboard renders active month, positive income/expense KPIs, and quick actions")
    public void testDashboardKpisAndQuickActions() {
        DashboardPage dashboard = loginAsPrimaryUser();
        String activeMonth = dashboard.getActiveMonthText();
        Assertions.assertFalse(activeMonth.isBlank(), "Active month badge must not be blank");

        double income = FinancialAssertions.parseCurrencyText(dashboard.getMonthlyIncomeText());
        double expenses = FinancialAssertions.parseCurrencyText(dashboard.getMonthlyExpensesText());
        Assertions.assertTrue(income >= 135000.0, "Seeded monthly income should be at least 135000, got " + income);
        Assertions.assertTrue(expenses >= 26500.0, "Seeded monthly expenses should be at least 26500, got " + expenses);

        dashboard.openAddExpenseModal();
        Assertions.assertTrue(dashboard.bodyContains("Save Expense"), "Quick Add Expense modal should open");
    }
}
