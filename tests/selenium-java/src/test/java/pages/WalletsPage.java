package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class WalletsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='wallets-add-btn']");
    private static final By TRANSFER_BTN = By.cssSelector("[data-testid='wallets-transfer-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='wallets-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='wallets-export-pdf']");

    public WalletsPage(WebDriver driver) {
        super(driver);
    }

    public WalletsPage open() {
        navigateToPath("/wallets");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
    }

    public void openTransferDialog() {
        click(TRANSFER_BTN);
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
