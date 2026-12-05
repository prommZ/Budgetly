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
    private static final By STATEMENT_HEADING = By.xpath("//*[contains(text(),'Financial Statement') and contains(text(),'—')]");

    public ReportsPage(WebDriver driver) {
        super(driver);
    }

    public ReportsPage open() {
        navigateToPath("/reports");
        wait.waitForVisible(EXPORT_PDF_BTN);
        wait.waitForTextNonEmpty(KPI_INCOME);
        return this;
    }

    public void selectPreset(String presetId) {
        String prevHeading = "";
        var headings = driver.findElements(STATEMENT_HEADING);
        if (!headings.isEmpty()) {
            prevHeading = headings.get(0).getText();
        }
        click(By.cssSelector("[data-testid='report-preset-" + presetId + "']"));
        if (!"this-month".equals(presetId) && !prevHeading.isBlank()) {
            final String oldLabel = prevHeading;
            new org.openqa.selenium.support.ui.WebDriverWait(driver, java.time.Duration.ofSeconds(10))
                    .until(d -> {
                        var els = d.findElements(STATEMENT_HEADING);
                        if (els.isEmpty()) return false;
                        String cur = els.get(0).getText();
                        return cur != null && !cur.equals(oldLabel);
                    });
        }
        wait.waitForTextNonEmpty(KPI_INCOME);
    }

    public String getIncomeKpiText() {
        wait.waitForCurrencyNonZero(KPI_INCOME);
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
