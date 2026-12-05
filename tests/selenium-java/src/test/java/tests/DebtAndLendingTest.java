package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.DebtsPage;
import pages.LendingPage;

public class DebtAndLendingTest extends BaseTest {

    @Test
    @DisplayName("Debts and Lending modules display seeded schedules and calculation breakdown")
    public void testDebtAndLendingPages() {
        loginAsPrimaryUser();
        DebtsPage debtsPage = new DebtsPage(driver).open();
        waitHelper.waitForBodyContains("MacBook Pro EMI");
        Assertions.assertTrue(debtsPage.bodyContains("MacBook Pro EMI"), "Seeded debt record must be visible");

        debtsPage.openAddDialog();
        Assertions.assertTrue(debtsPage.bodyContains("Interest"), "Add Debt dialog should open");

        LendingPage lendingPage = new LendingPage(driver).open();
        waitHelper.waitForBodyContains("Rohan Travel Advance");
        Assertions.assertTrue(lendingPage.bodyContains("Rohan Travel Advance"), "Seeded lend record must be visible");
    }
}
