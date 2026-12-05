package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class SubscriptionsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='subscriptions-add-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='subscriptions-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='subscriptions-export-pdf']");

    public SubscriptionsPage(WebDriver driver) {
        super(driver);
    }

    public SubscriptionsPage open() {
        navigateToPath("/subscriptions");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
        wait.waitForBodyContains("Billing");
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
