package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class BudgetsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='budgets-add-btn']");
    private static final By CATEGORY_TRIGGER = By.cssSelector("[data-testid='budget-category-trigger']");
    private static final By LIMIT_INPUT = By.cssSelector("[data-testid='budget-limit']");
    private static final By MONTH_INPUT = By.cssSelector("[data-testid='budget-month']");
    private static final By SUBMIT_BTN = By.cssSelector("[data-testid='budget-submit']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='budgets-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='budgets-export-pdf']");

    public BudgetsPage(WebDriver driver) {
        super(driver);
    }

    public BudgetsPage open() {
        navigateToPath("/budgets");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void createBudget(String category, double limit, String monthKey) {
        click(ADD_BTN);
        selectBaseUiOption(CATEGORY_TRIGGER, By.cssSelector("[data-testid='budget-category-item-" + category + "']"));
        typeText(LIMIT_INPUT, String.valueOf(limit));
        if (monthKey != null && !monthKey.isBlank()) {
            typeText(MONTH_INPUT, monthKey);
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
