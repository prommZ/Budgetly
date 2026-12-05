package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class ReceiptScannerPage extends BasePage {
    private static final By EXPENSES_SCAN_BTN = By.cssSelector("[data-testid='expenses-scan-btn']");

    public ReceiptScannerPage(WebDriver driver) {
        super(driver);
    }

    public ReceiptScannerPage openFromExpenses() {
        navigateToPath("/expenses");
        wait.waitForVisible(EXPENSES_SCAN_BTN);
        click(EXPENSES_SCAN_BTN);
        wait.waitForBodyContains("Receipt");
        return this;
    }

    public boolean isScannerDialogVisible() {
        return bodyContains("Scan") && bodyContains("Receipt");
    }
}
