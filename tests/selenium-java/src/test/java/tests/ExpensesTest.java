package tests;

import base.BaseTest;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.ExpensesPage;
import utilities.TestDataLoader;

public class ExpensesTest extends BaseTest {

    @Test
    @DisplayName("Displays seeded current-month expenses and creates a new expense entry")
    public void testExpensesListAndCreate() {
        loginAsPrimaryUser();
        ExpensesPage expensesPage = new ExpensesPage(driver).open();
        waitHelper.waitForBodyContains("BigBasket");
        Assertions.assertTrue(expensesPage.bodyContains("BigBasket"), "Seeded expense BigBasket must appear");

        JsonObject newExp = TestDataLoader.getSection("newExpense");
        String uniqueMerchant = newExp.get("merchant").getAsString() + " " + System.currentTimeMillis();
        expensesPage.addExpense(
                newExp.get("amount").getAsDouble(),
                newExp.get("category").getAsString(),
                uniqueMerchant,
                newExp.get("notes").getAsString()
        );

        waitHelper.waitForBodyContains(uniqueMerchant);
        Assertions.assertTrue(expensesPage.bodyContains(uniqueMerchant), "Newly created expense must appear in list");
    }
}
