package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class IncomePage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='income-add-btn']");
    private static final By AMOUNT_INPUT = By.cssSelector("[data-testid='income-amount']");
    private static final By SOURCE_TRIGGER = By.cssSelector("[data-testid='income-source-trigger']");
    private static final By NOTES_INPUT = By.cssSelector("[data-testid='income-notes']");
    private static final By SUBMIT_BTN = By.cssSelector("[data-testid='income-submit']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='income-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='income-export-pdf']");

    public IncomePage(WebDriver driver) {
        super(driver);
    }

    public IncomePage open() {
        navigateToPath("/income");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void addIncome(double amount, String source, String notes) {
        click(ADD_BTN);
        typeText(AMOUNT_INPUT, String.valueOf(amount));
        selectBaseUiOption(SOURCE_TRIGGER, By.cssSelector("[data-testid='income-source-item-" + source + "']"));
        if (notes != null && !notes.isBlank()) {
            typeText(NOTES_INPUT, notes);
        }
        click(SUBMIT_BTN);
        wait.waitForInvisible(SUBMIT_BTN);
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
