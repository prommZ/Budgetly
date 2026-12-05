package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.ReceiptScannerPage;

public class ReceiptScannerTest extends BaseTest {

    @Test
    @DisplayName("Expenses page opens Receipt OCR Scanner modal cleanly")
    public void testReceiptScannerModalOpens() {
        loginAsPrimaryUser();
        ReceiptScannerPage scannerPage = new ReceiptScannerPage(driver).openFromExpenses();
        Assertions.assertTrue(scannerPage.isScannerDialogVisible(),
                "Receipt OCR Scanner modal must be displayed");
    }
}
