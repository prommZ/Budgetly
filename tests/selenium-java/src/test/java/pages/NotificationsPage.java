package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class NotificationsPage extends BasePage {
    private static final By SCAN_BTN = By.cssSelector("[data-testid='notifications-scan-btn']");
    private static final By MARK_ALL_BTN = By.cssSelector("[data-testid='notifications-mark-all-btn']");
    private static final By CLEAR_READ_BTN = By.cssSelector("[data-testid='notifications-clear-read-btn']");
    private static final By TAB_ALL = By.cssSelector("[data-testid='notifications-tab-all']");
    private static final By TAB_UNREAD = By.cssSelector("[data-testid='notifications-tab-unread']");

    public NotificationsPage(WebDriver driver) {
        super(driver);
    }

    public NotificationsPage open() {
        navigateToPath("/notifications");
        wait.waitForVisible(SCAN_BTN);
        return this;
    }

    public void runSmartAlertScan() {
        click(SCAN_BTN);
    }

    public void markAllReadIfPresent() {
        var els = driver.findElements(MARK_ALL_BTN);
        if (!els.isEmpty()) {
            click(MARK_ALL_BTN);
        }
    }

    public void switchToUnreadTab() {
        click(TAB_UNREAD);
    }

    public void switchToAllTab() {
        click(TAB_ALL);
    }

    public void filterByType(String typeId) {
        click(By.cssSelector("[data-testid='notifications-filter-" + typeId + "']"));
    }

    public void clearRead() {
        click(CLEAR_READ_BTN);
    }
}
