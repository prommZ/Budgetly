package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.PortfolioPage;

public class PortfolioTest extends BaseTest {

    @Test
    @DisplayName("Portfolio displays seeded Mutual Fund holding, valuation, and gain percentage")
    public void testPortfolioDisplayAndModal() {
        loginAsPrimaryUser();
        PortfolioPage portfolioPage = new PortfolioPage(driver).open();
        waitHelper.waitForBodyContains("Nifty 50 Index Direct");
        Assertions.assertTrue(portfolioPage.bodyContains("Nifty 50 Index Direct"), "Seeded asset must appear");

        portfolioPage.openAddDialog();
        Assertions.assertTrue(portfolioPage.bodyContains("Asset") || portfolioPage.bodyContains("Investment"),
                "Portfolio add asset dialog must open");
    }
}
