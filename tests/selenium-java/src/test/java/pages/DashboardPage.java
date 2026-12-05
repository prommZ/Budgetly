package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class DashboardPage extends BasePage {
    private static final By ACTIVE_MONTH_BADGE = By.cssSelector("[data-testid='dashboard-active-month']");
    private static final By MONTHLY_INCOME_KPI = By.cssSelector("[data-testid='kpi-monthly-income']");
    private static final By MONTHLY_EXPENSES_KPI = By.cssSelector("[data-testid='kpi-monthly-expenses']");
    private static final By ADD_EXPENSE_BTN = By.cssSelector("[data-testid='dashboard-add-expense-btn']");
    private static final By ADD_INCOME_BTN = By.cssSelector("[data-testid='dashboard-add-income-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='dashboard-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='dashboard-export-pdf']");

    public DashboardPage(WebDriver driver) {
        super(driver);
    }

    public DashboardPage open() {
        navigateToPath("/");
        wait.waitForVisible(ACTIVE_MONTH_BADGE);
        return this;
    }

    public String getActiveMonthText() {
        return getText(ACTIVE_MONTH_BADGE);
    }

    public String getMonthlyIncomeText() {
        wait.waitForCurrencyNonZero(MONTHLY_INCOME_KPI);
        return getText(MONTHLY_INCOME_KPI);
    }

    public String getMonthlyExpensesText() {
        wait.waitForCurrencyNonZero(MONTHLY_EXPENSES_KPI);
        return getText(MONTHLY_EXPENSES_KPI);
    }

    public void openAddExpenseModal() {
        click(ADD_EXPENSE_BTN);
        wait.waitForVisible(By.cssSelector("[data-testid='expense-submit']"));
    }

    public void openAddIncomeModal() {
        click(ADD_INCOME_BTN);
        wait.waitForVisible(By.cssSelector("[data-testid='income-submit']"));
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
