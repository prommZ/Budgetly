package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class CalendarPage extends BasePage {
    public CalendarPage(WebDriver driver) {
        super(driver);
    }

    public CalendarPage open() {
        navigateToPath("/calendar");
        wait.waitForBodyContains("Calendar");
        return this;
    }

    public boolean hasCalendarGrid() {
        return !driver.findElements(By.cssSelector("main")).isEmpty() && bodyContains("Sun");
    }
}
