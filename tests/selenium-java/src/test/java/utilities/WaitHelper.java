package utilities;

import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.StaleElementReferenceException;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

public class WaitHelper {
    private final WebDriver driver;
    private final WebDriverWait wait;

    public WaitHelper(WebDriver driver) {
        this.driver = driver;
        this.wait = new WebDriverWait(driver, Duration.ofSeconds(ConfigReader.getTimeoutSeconds()));
    }

    public WebElement waitForVisible(By locator) {
        return wait.ignoring(StaleElementReferenceException.class)
                .until(ExpectedConditions.visibilityOfElementLocated(locator));
    }

    public WebElement waitForClickable(By locator) {
        return wait.ignoring(StaleElementReferenceException.class)
                .until(ExpectedConditions.elementToBeClickable(locator));
    }

    public void waitForInvisible(By locator) {
        wait.ignoring(StaleElementReferenceException.class)
                .until(ExpectedConditions.invisibilityOfElementLocated(locator));
    }

    public void waitForUrlContains(String fragment) {
        wait.until(ExpectedConditions.urlContains(fragment));
    }

    public void waitForPageReady() {
        wait.until(d -> ((JavascriptExecutor) d).executeScript("return document.readyState").equals("complete"));
    }

    public void waitForTextNonEmpty(By locator) {
        wait.ignoring(StaleElementReferenceException.class)
                .until(d -> {
                    String txt = d.findElement(locator).getText();
                    return txt != null && !txt.isBlank();
                });
    }

    public void waitForCurrencyNonZero(By locator) {
        wait.ignoring(StaleElementReferenceException.class)
                .until(d -> {
                    String txt = d.findElement(locator).getText();
                    if (txt == null) return false;
                    String digits = txt.replaceAll("[^0-9.]", "");
                    if (digits.isEmpty()) return false;
                    try {
                        return Double.parseDouble(digits) > 0;
                    } catch (NumberFormatException e) {
                        return false;
                    }
                });
    }

    public void waitForBodyContains(String text) {
        wait.until(d -> {
            String body = d.findElement(By.tagName("body")).getText();
            return body != null && body.contains(text);
        });
    }

    public void waitForAnyVisible(By... locators) {
        wait.ignoring(StaleElementReferenceException.class)
                .until(d -> {
                    for (By loc : locators) {
                        var els = d.findElements(loc);
                        if (!els.isEmpty() && els.get(0).isDisplayed()) {
                            return els.get(0);
                        }
                    }
                    return null;
                });
    }
}
