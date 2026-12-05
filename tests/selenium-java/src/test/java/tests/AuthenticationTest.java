package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.DashboardPage;
import pages.LoginPage;
import utilities.TestDataLoader;

public class AuthenticationTest extends BaseTest {

    @Test
    @DisplayName("Rejects invalid credentials and keeps user on login page")
    public void testInvalidLoginStaysOnLogin() {
        LoginPage loginPage = new LoginPage(driver).open();
        loginPage.submitInvalidCredentials("qa1@budgetly.test", "WrongPass999!");
        Assertions.assertTrue(loginPage.isOnLoginPage(), "Invalid credentials should stay on login page");
    }

    @Test
    @DisplayName("Logs in QA User 1, loads Dashboard, and logs out securely")
    public void testValidLoginAndLogout() {
        DashboardPage dashboard = loginAsPrimaryUser();
        Assertions.assertTrue(dashboard.getActiveMonthText().length() > 3, "Dashboard active month should be rendered");

        dashboard.logoutViaSidebar();
        LoginPage afterLogout = new LoginPage(driver);
        Assertions.assertTrue(afterLogout.isOnLoginPage(), "Logout should redirect to /login");

        afterLogout.navigateToPath("/expenses");
        waitHelper.waitForUrlContains("/login");
        Assertions.assertTrue(afterLogout.isOnLoginPage(), "Protected route after logout must redirect back to /login");
    }
}
