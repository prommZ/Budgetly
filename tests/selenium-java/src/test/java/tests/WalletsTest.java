package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.WalletsPage;

public class WalletsTest extends BaseTest {

    @Test
    @DisplayName("Wallets displays multi-wallet balances and supports wallet/transfer modals")
    public void testWalletsAndModals() {
        loginAsPrimaryUser();
        WalletsPage walletsPage = new WalletsPage(driver).open();
        waitHelper.waitForBodyContains("HDFC Salary");
        Assertions.assertTrue(walletsPage.bodyContains("HDFC Salary"), "HDFC Salary wallet must be rendered");
        Assertions.assertTrue(walletsPage.bodyContains("Cash Wallet"), "Cash Wallet must be rendered");

        walletsPage.openTransferDialog();
        Assertions.assertTrue(walletsPage.bodyContains("Transfer"), "Wallet transfer modal should open");
    }
}
