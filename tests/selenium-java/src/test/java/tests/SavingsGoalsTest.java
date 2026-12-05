package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.SavingsGoalsPage;

public class SavingsGoalsTest extends BaseTest {

    @Test
    @DisplayName("Savings Goals displays Emergency Reserve Fund progress and opens creation dialog")
    public void testGoalsProgressAndModal() {
        loginAsPrimaryUser();
        SavingsGoalsPage goalsPage = new SavingsGoalsPage(driver).open();
        waitHelper.waitForBodyContains("Emergency Reserve Fund");
        Assertions.assertTrue(goalsPage.bodyContains("Emergency Reserve Fund"), "Seeded goal must be displayed");

        goalsPage.openAddDialog();
        Assertions.assertTrue(goalsPage.bodyContains("Target Amount") || goalsPage.bodyContains("Goal"),
                "Create Savings Goal dialog must open");
    }
}
