package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.interactions.Actions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;
import utilities.ConfigReader;
import utilities.WaitHelper;

import java.time.Duration;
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
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});", el);
        js.executeScript("arguments[0].click();", el);
    }

    public void jsClick(By locator) {
        WebElement el = wait.waitForClickable(locator);
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});", el);
        js.executeScript("arguments[0].click();", el);
    }

    public void typeText(By locator, String text) {
        WebElement el = wait.waitForVisible(locator);
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});", el);
        el.click();
        el.clear();
        el.sendKeys(text);
        String actual = el.getAttribute("value");
        if (actual == null || !actual.equals(text)) {
            js.executeScript(
                    "const el = arguments[0], val = arguments[1];"
                    + "const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;"
                    + "const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;"
                    + "setter.call(el, val);"
                    + "el.dispatchEvent(new Event('input', { bubbles: true }));"
                    + "el.dispatchEvent(new Event('change', { bubbles: true }));",
                    el, text);
        }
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
        WebElement trigger = wait.waitForClickable(triggerLocator);
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});", trigger);

        if (!"true".equals(trigger.getAttribute("aria-expanded"))) {
            js.executeScript(
                    "const el = arguments[0]; el.focus();"
                    + "el.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerType:'mouse'}));"
                    + "el.dispatchEvent(new MouseEvent('mousedown', {bubbles:true}));"
                    + "el.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));"
                    + "el.click();",
                    trigger);
        }

        try {
            new WebDriverWait(driver, Duration.ofSeconds(2))
                    .until(ExpectedConditions.visibilityOfElementLocated(optionLocator));
        } catch (Exception ignored) {
            if (!"true".equals(trigger.getAttribute("aria-expanded"))) {
                trigger.sendKeys(Keys.SPACE);
            } else {
                trigger.sendKeys(Keys.ARROW_DOWN);
            }
        }

        WebElement option = wait.waitForVisible(optionLocator);
        js.executeScript("arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});", option);
        js.executeScript("arguments[0].click();", option);
    }

    public static String currentISTMonthKey() {
        return YearMonth.now(ZoneId.of("Asia/Kolkata")).toString();
    }
}
