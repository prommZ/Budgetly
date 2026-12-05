package tests;

import base.BaseTest;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.BillsPage;
import utilities.TestDataLoader;

public class BillsAndEMITest extends BaseTest {

    @Test
    @DisplayName("Bills & EMI shows seeded bill and creates a new reminder")
    public void testBillsDisplayAndCreate() {
        loginAsPrimaryUser();
        BillsPage billsPage = new BillsPage(driver).open();
        waitHelper.waitForBodyContains("ACT Fibernet");
        Assertions.assertTrue(billsPage.bodyContains("ACT Fibernet"), "Seeded bill must appear");

        JsonObject newBill = TestDataLoader.getSection("newBill");
        String billTitle = newBill.get("name").getAsString() + " " + System.currentTimeMillis();
        billsPage.addBill(billTitle, newBill.get("amount").getAsDouble());

        waitHelper.waitForBodyContains(billTitle);
        Assertions.assertTrue(billsPage.bodyContains(billTitle), "Created bill reminder must appear in list");
    }
}
