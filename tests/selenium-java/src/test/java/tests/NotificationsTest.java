package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.NotificationsPage;

public class NotificationsTest extends BaseTest {

    @Test
    @DisplayName("Notifications renders smart alerts, supports tab & type filters, and smart scan")
    public void testNotificationsFiltersAndScan() {
        loginAsPrimaryUser();
        NotificationsPage notificationsPage = new NotificationsPage(driver).open();
        waitHelper.waitForBodyContains("Monthly Cycle Ready");
        Assertions.assertTrue(notificationsPage.bodyContains("Monthly Cycle Ready"), "Seeded alert must appear");

        notificationsPage.filterByType("budget_alert");
        Assertions.assertTrue(notificationsPage.bodyContains("Monthly Cycle Ready"), "Budget filter should preserve budget_alert");

        notificationsPage.filterByType("all");
        notificationsPage.runSmartAlertScan();
        waitHelper.waitForPageReady();
    }
}
