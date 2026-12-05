package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;

public class ExpensesPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='expenses-add-btn']");
    private static final By SCAN_BTN = By.cssSelector("[data-testid='expenses-scan-btn']");
    private static final By AMOUNT_INPUT = By.cssSelector("[data-testid='expense-amount']");
    private static final By CATEGORY_TRIGGER = By.cssSelector("[data-testid='expense-category-trigger']");
    private static final By MERCHANT_INPUT = By.cssSelector("[data-testid='expense-merchant']");
    private static final By RECURRING_CHECKBOX = By.cssSelector("[data-testid='expense-recurring-checkbox']");
    private static final By NOTES_INPUT = By.cssSelector("[data-testid='expense-notes']");
    private static final By SUBMIT_BTN = By.cssSelector("[data-testid='expense-submit']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='expenses-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='expenses-export-pdf']");

    public ExpensesPage(WebDriver driver) {
        super(driver);
    }

    public ExpensesPage open() {
        navigateToPath("/expenses");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void addExpense(double amount, String category, String merchant, String notes) {
        click(ADD_BTN);
        typeText(AMOUNT_INPUT, String.valueOf(amount));
        selectBaseUiOption(CATEGORY_TRIGGER, By.cssSelector("[data-testid='expense-category-item-" + category + "']"));
        if (merchant != null && !merchant.isBlank()) {
            typeText(MERCHANT_INPUT, merchant);
        }
        if (notes != null && !notes.isBlank()) {
            typeText(NOTES_INPUT, notes);
        }
        click(SUBMIT_BTN);
        wait.waitForInvisible(SUBMIT_BTN);
    }

    public void openReceiptScanner() {
        click(SCAN_BTN);
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
