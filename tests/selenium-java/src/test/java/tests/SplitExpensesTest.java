package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.SplitExpensesPage;

public class SplitExpensesTest extends BaseTest {

    @Test
    @DisplayName("Split Expenses renders seeded group balances and creates new shared expense")
    public void testSplitExpensesGroupAndShare() {
        loginAsPrimaryUser();
        SplitExpensesPage splitsPage = new SplitExpensesPage(driver).open();
        waitHelper.waitForBodyContains("Flat 402 Utilities");
        Assertions.assertTrue(splitsPage.bodyContains("Flat 402 Utilities"), "Seeded split group must render");
        Assertions.assertTrue(splitsPage.bodyContains("Electricity Bill"), "Seeded shared expense must render");

        String sharedTitle = "QA Dinner Split " + System.currentTimeMillis();
        splitsPage.addSharedExpense(sharedTitle, 1600.0);
        waitHelper.waitForBodyContains(sharedTitle);
        Assertions.assertTrue(splitsPage.bodyContains(sharedTitle), "Created shared expense should appear");
    }
}
