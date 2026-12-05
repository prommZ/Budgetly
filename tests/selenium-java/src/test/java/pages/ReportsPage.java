package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class ReportsPage extends BasePage {
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='report-export-pdf']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='report-export-csv']");
    private static final By EXPORT_XLSX_BTN = By.cssSelector("[data-testid='report-export-xlsx']");
    private static final By KPI_INCOME = By.cssSelector("[data-testid='report-kpi-income']");
    private static final By KPI_EXPENSES = By.cssSelector("[data-testid='report-kpi-expenses']");
    private static final By KPI_SAVINGS = By.cssSelector("[data-testid='report-kpi-savings']");
    private static final By KPI_BUDGET_ALLOCATED = By.cssSelector("[data-testid='report-kpi-budget-allocated']");

    public ReportsPage(WebDriver driver) {
        super(driver);
    }

    public ReportsPage open() {
        navigateToPath("/reports");
        wait.waitForVisible(EXPORT_PDF_BTN);
        return this;
    }

    public void selectPreset(String presetId) {
        click(By.cssSelector("[data-testid='report-preset-" + presetId + "']"));
    }

    public String getIncomeKpiText() {
        wait.waitForTextNonEmpty(KPI_INCOME);
        return getText(KPI_INCOME);
    }

    public String getExpensesKpiText() {
        wait.waitForTextNonEmpty(KPI_EXPENSES);
        return getText(KPI_EXPENSES);
    }

    public String getSavingsKpiText() {
        wait.waitForTextNonEmpty(KPI_SAVINGS);
        return getText(KPI_SAVINGS);
    }

    public String getBudgetAllocatedKpiText() {
        wait.waitForTextNonEmpty(KPI_BUDGET_ALLOCATED);
        return getText(KPI_BUDGET_ALLOCATED);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportExcel() {
        click(EXPORT_XLSX_BTN);
    }
}
