package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class AnalyticsPage extends BasePage {
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='analytics-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='analytics-export-pdf']");

    public AnalyticsPage(WebDriver driver) {
        super(driver);
    }

    public AnalyticsPage open() {
        navigateToPath("/analytics");
        wait.waitForVisible(EXPORT_CSV_BTN);
        return this;
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
