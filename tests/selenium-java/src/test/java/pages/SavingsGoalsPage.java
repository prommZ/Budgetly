package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class SavingsGoalsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='goals-add-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='goals-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='goals-export-pdf']");

    public SavingsGoalsPage(WebDriver driver) {
        super(driver);
    }

    public SavingsGoalsPage open() {
        navigateToPath("/goals");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
        wait.waitForBodyContains("Target Amount");
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
