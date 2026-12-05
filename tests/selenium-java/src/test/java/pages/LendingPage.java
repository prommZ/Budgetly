package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class LendingPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='lending-add-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='lending-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='lending-export-pdf']");

    public LendingPage(WebDriver driver) {
        super(driver);
    }

    public LendingPage open() {
        navigateToPath("/lending");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
