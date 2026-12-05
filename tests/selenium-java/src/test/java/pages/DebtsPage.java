package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class DebtsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='debts-add-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='debts-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='debts-export-pdf']");

    public DebtsPage(WebDriver driver) {
        super(driver);
    }

    public DebtsPage open() {
        navigateToPath("/debts");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
        wait.waitForBodyContains("Interest");
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
