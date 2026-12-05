package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class FinancialHealthPage extends BasePage {
    public FinancialHealthPage(WebDriver driver) {
        super(driver);
    }

    public FinancialHealthPage openAnalytics() {
        navigateToPath("/analytics");
        wait.waitForVisible(By.cssSelector("[data-testid='analytics-export-csv']"));
        return this;
    }

    public FinancialHealthPage openEmergencyFund() {
        navigateToPath("/emergency-fund");
        wait.waitForBodyContains("Emergency");
        return this;
    }

    public boolean showsHealthScoreSection() {
        return bodyContains("Health Score") || bodyContains("Financial Health");
    }
}
