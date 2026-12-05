package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class SettingsPage extends BasePage {
    private static final By EXPORT_JSON_BTN = By.cssSelector("[data-testid='settings-export-json-btn']");
    private static final By RESET_CACHE_BTN = By.cssSelector("[data-testid='settings-reset-cache-btn']");
    private static final By PASSWORD_INPUT = By.cssSelector("[data-testid='settings-password-input']");
    private static final By CONFIRM_PASSWORD_INPUT = By.cssSelector("[data-testid='settings-confirm-password-input']");
    private static final By PASSWORD_SUBMIT = By.cssSelector("[data-testid='settings-password-submit']");
    private static final By SIGNOUT_BTN = By.cssSelector("[data-testid='settings-signout-btn']");

    public SettingsPage(WebDriver driver) {
        super(driver);
    }

    public SettingsPage open() {
        navigateToPath("/settings");
        wait.waitForVisible(EXPORT_JSON_BTN);
        return this;
    }

    public void exportBackupJson() {
        click(EXPORT_JSON_BTN);
    }

    public boolean isPasswordFormPresent() {
        return isVisible(PASSWORD_INPUT) && isVisible(CONFIRM_PASSWORD_INPUT) && isVisible(PASSWORD_SUBMIT);
    }

    public boolean isSignOutVisible() {
        return isVisible(SIGNOUT_BTN);
    }
}
