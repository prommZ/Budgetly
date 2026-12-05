package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class PortfolioPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='portfolio-add-btn']");
    private static final By EXPORT_CSV_BTN = By.cssSelector("[data-testid='portfolio-export-csv']");
    private static final By EXPORT_PDF_BTN = By.cssSelector("[data-testid='portfolio-export-pdf']");

    public PortfolioPage(WebDriver driver) {
        super(driver);
    }

    public PortfolioPage open() {
        navigateToPath("/portfolio");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void openAddDialog() {
        click(ADD_BTN);
        wait.waitForBodyContains("Investment");
    }

    public void exportCsv() {
        click(EXPORT_CSV_BTN);
    }

    public void exportPdf() {
        click(EXPORT_PDF_BTN);
    }
}
