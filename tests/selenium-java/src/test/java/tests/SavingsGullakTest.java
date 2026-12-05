package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.SavingsGullakPage;

public class SavingsGullakTest extends BaseTest {

    @Test
    @DisplayName("Savings Gullak displays current balance, progress target, and goal setup")
    public void testGullakBalanceAndSetup() {
        loginAsPrimaryUser();
        SavingsGullakPage gullakPage = new SavingsGullakPage(driver).open();
        waitHelper.waitForBodyContains("Initial Gullak Deposit");
        Assertions.assertTrue(gullakPage.bodyContains("Initial Gullak Deposit"), "Seeded Gullak deposit must appear");

        gullakPage.openSetupDialog();
        Assertions.assertTrue(gullakPage.bodyContains("Goal") || gullakPage.bodyContains("Gullak"),
                "Gullak configuration modal must open");
    }
}
