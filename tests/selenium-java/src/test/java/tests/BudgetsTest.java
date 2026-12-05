package tests;

import base.BaseTest;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.BasePage;
import pages.BudgetsPage;
import utilities.TestDataLoader;

public class BudgetsTest extends BaseTest {

    @Test
    @DisplayName("Shows current-month budgets and allows creating budget for new category")
    public void testBudgetsDisplayAndCreate() {
        loginAsPrimaryUser();
        BudgetsPage budgetsPage = new BudgetsPage(driver).open();
        waitHelper.waitForBodyContains("Food");
        Assertions.assertTrue(budgetsPage.bodyContains("Food"), "Seeded Food budget should be displayed");

        JsonObject newBudget = TestDataLoader.getSection("newBudget");
        budgetsPage.createBudget(
                newBudget.get("category").getAsString(),
                newBudget.get("limit").getAsDouble(),
                BasePage.currentISTMonthKey()
        );

        waitHelper.waitForBodyContains("Entertainment");
        Assertions.assertTrue(budgetsPage.bodyContains("Entertainment"), "Entertainment budget should appear after creation");
    }
}
