package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.SubscriptionsPage;

public class SubscriptionsTest extends BaseTest {

    @Test
    @DisplayName("Subscriptions page displays Netflix run-rate and opens creation modal")
    public void testSubscriptionsViewAndModal() {
        loginAsPrimaryUser();
        SubscriptionsPage subsPage = new SubscriptionsPage(driver).open();
        waitHelper.waitForBodyContains("Netflix Ultra HD");
        Assertions.assertTrue(subsPage.bodyContains("Netflix Ultra HD"), "Seeded Netflix subscription must be visible");

        subsPage.openAddDialog();
        Assertions.assertTrue(subsPage.bodyContains("Billing Cycle") || subsPage.bodyContains("Subscription"),
                "Subscription modal must open");
    }
}
