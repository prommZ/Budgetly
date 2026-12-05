package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import utilities.ConfigReader;
import utilities.WaitHelper;

import java.time.YearMonth;
import java.time.ZoneId;

public abstract class BasePage {
    protected final WebDriver driver;
    protected final WaitHelper wait;

    public BasePage(WebDriver driver) {
        this.driver = driver;
        this.wait = new WaitHelper(driver);
    }

    public void navigateToPath(String path) {
        String normalized = path.startsWith("/") ? path : "/" + path;
        driver.get(ConfigReader.getBaseUrl() + normalized);
        wait.waitForPageReady();
    }

    public void navigateViaSidebar(String navTestIdSlug) {
        By navLocator = By.cssSelector("[data-testid='nav-" + navTestIdSlug + "']");
        click(navLocator);
        wait.waitForPageReady();
    }

    public void logoutViaSidebar() {
        click(By.cssSelector("[data-testid='sidebar-logout']"));
        wait.waitForUrlContains("/login");
    }

    public void click(By locator) {
        WebElement el = wait.waitForClickable(locator);
        try {
            el.click();
        } catch (Exception e) {
            ((JavascriptExecutor) driver).executeScript("arguments[0].click();", el);
        }
    }

    public void typeText(By locator, String text) {
        WebElement el = wait.waitForVisible(locator);
        el.sendKeys(Keys.chord(Keys.CONTROL, "a"), Keys.BACK_SPACE);
        el.clear();
        el.sendKeys(text);
    }

    public String getText(By locator) {
        return wait.waitForVisible(locator).getText();
    }

    public boolean isVisible(By locator) {
        try {
            return wait.waitForVisible(locator).isDisplayed();
        } catch (Exception e) {
            return false;
        }
    }

    public boolean bodyContains(String text) {
        wait.waitForPageReady();
        String body = driver.findElement(By.tagName("body")).getText();
        return body != null && body.contains(text);
    }

    public boolean hasHorizontalOverflow() {
        Object result = ((JavascriptExecutor) driver).executeScript(
                "return document.documentElement.scrollWidth > window.innerWidth + 4;");
        return Boolean.TRUE.equals(result);
    }

    public void selectBaseUiOption(By triggerLocator, By optionLocator) {
        click(triggerLocator);
        click(optionLocator);
    }

    public static String currentISTMonthKey() {
        return YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();
    }
}
