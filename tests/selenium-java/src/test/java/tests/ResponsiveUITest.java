package tests;

import base.BaseTest;
import drivers.DriverFactory;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import pages.DashboardPage;

public class ResponsiveUITest extends BaseTest {

    @Test
    @DisplayName("Layout remains overflow-free on Desktop (1440px), Tablet (768px), and Mobile (390px) viewports")
    public void testResponsiveViewports() {
        DashboardPage dashboard = loginAsPrimaryUser();

        setViewport(DriverFactory.Viewport.DESKTOP);
        waitHelper.waitForPageReady();
        Assertions.assertFalse(dashboard.hasHorizontalOverflow(), "Desktop viewport should not overflow horizontally");

        setViewport(DriverFactory.Viewport.TABLET);
        waitHelper.waitForPageReady();
        Assertions.assertFalse(dashboard.hasHorizontalOverflow(), "Tablet viewport should not overflow horizontally");

        setViewport(DriverFactory.Viewport.MOBILE);
        waitHelper.waitForPageReady();
        Assertions.assertFalse(dashboard.hasHorizontalOverflow(), "Mobile viewport should not overflow horizontally");

        dashboard.click(By.cssSelector("[data-testid='mobile-menu-trigger']"));
        Assertions.assertTrue(dashboard.isVisible(By.cssSelector("[data-testid='mobile-nav-expenses']")),
                "Mobile navigation drawer should open and reveal Expenses link");
    }
}
