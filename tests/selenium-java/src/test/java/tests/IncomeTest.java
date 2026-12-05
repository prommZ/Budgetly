package tests;

import base.BaseTest;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.IncomePage;
import utilities.TestDataLoader;

public class IncomeTest extends BaseTest {

    @Test
    @DisplayName("Displays seeded monthly income and records new freelance income")
    public void testIncomeListAndCreate() {
        loginAsPrimaryUser();
        IncomePage incomePage = new IncomePage(driver).open();
        waitHelper.waitForBodyContains("Primary Monthly Salary");
        Assertions.assertTrue(incomePage.bodyContains("Primary Monthly Salary"), "Seeded salary income must appear");

        JsonObject newInc = TestDataLoader.getSection("newIncome");
        String uniqueNote = newInc.get("notes").getAsString() + " " + System.currentTimeMillis();
        incomePage.addIncome(
                newInc.get("amount").getAsDouble(),
                newInc.get("source").getAsString(),
                uniqueNote
        );

        waitHelper.waitForBodyContains(uniqueNote);
        Assertions.assertTrue(incomePage.bodyContains(uniqueNote), "Newly added income must appear in list");
    }
}
