package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class SavingsGullakPage extends BasePage {
    private static final By SETUP_BTN = By.cssSelector("[data-testid='gullak-setup-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='gullak-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='gullak-export-pdf']");

    public SavingsGullakPage(WebDriver driver) {
        super(driver);
    }

    public SavingsGullakPage open() {
        navigateToPath("/gullak");
        wait.waitForVisible(SETUP_BTN);
        return this;
    }

    public void openSetupDialog() {
        click(SETUP_BTN);
        wait.waitForBodyContains("Goal");
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
