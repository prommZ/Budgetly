package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.ExpensesPage;
import pages.LoginPage;
import utilities.TestDataLoader;

public class SecurityAndAccessTest extends BaseTest {

    @Test
    @DisplayName("Blocks unauthenticated access to protected routes and enforces strict per-user Firestore isolation")
    public void testAuthGuardAndUserDataIsolation() {
        // 1. Direct navigation while signed out must redirect to /login without leaking private records
        LoginPage anon = new LoginPage(driver);
        anon.navigateToPath("/expenses");
        waitHelper.waitForUrlContains("/login");
        Assertions.assertTrue(anon.isOnLoginPage(), "Unauthenticated visit to /expenses must redirect to /login");
        Assertions.assertFalse(anon.bodyContains("BigBasket"), "Private expense data must never flash while signed out");

        // 2. Log in as Secondary User (qa2@budgetly.test) and verify zero leakage from Primary User (qa1@budgetly.test)
        loginAsSecondaryUser();
        ExpensesPage qa2Expenses = new ExpensesPage(driver).open();
        waitHelper.waitForBodyContains(TestDataLoader.getSecondarySecretNote());
        Assertions.assertTrue(qa2Expenses.bodyContains(TestDataLoader.getSecondarySecretNote()),
                "QA User 2 must see their own expense record");
        Assertions.assertFalse(qa2Expenses.bodyContains("BigBasket"),
                "QA User 2 must NEVER see QA User 1 expense BigBasket");
    }
}
