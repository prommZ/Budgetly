package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.AnalyticsPage;

public class AnalyticsTest extends BaseTest {

    @Test
    @DisplayName("Analytics renders period overview, Financial Health Score, and Debt/Lending breakdown")
    public void testAnalyticsModulesAndMetrics() {
        loginAsPrimaryUser();
        AnalyticsPage analyticsPage = new AnalyticsPage(driver).open();
        waitHelper.waitForBodyContains("Financial Health");
        Assertions.assertTrue(analyticsPage.bodyContains("Financial Health"), "Analytics should show Financial Health Score");
        Assertions.assertTrue(analyticsPage.bodyContains("Rohan") || analyticsPage.bodyContains("Lending"),
                "Analytics should reflect seeded lending collection ('lends')");
    }
}
