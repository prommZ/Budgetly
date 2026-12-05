package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class LoginPage extends BasePage {
    private static final By EMAIL_INPUT = By.cssSelector("[data-testid='login-email']");
    private static final By PASSWORD_INPUT = By.cssSelector("[data-testid='login-password']");
    private static final By SUBMIT_BTN = By.cssSelector("[data-testid='login-submit']");

    public LoginPage(WebDriver driver) {
        super(driver);
    }

    public LoginPage open() {
        navigateToPath("/login");
        wait.waitForVisible(EMAIL_INPUT);
        return this;
    }

    public DashboardPage loginAs(String email, String password) {
        typeText(EMAIL_INPUT, email);
        typeText(PASSWORD_INPUT, password);
        click(SUBMIT_BTN);
        wait.waitForVisible(By.cssSelector("[data-testid='dashboard-active-month']"));
        return new DashboardPage(driver);
    }

    public void submitInvalidCredentials(String email, String password) {
        typeText(EMAIL_INPUT, email);
        typeText(PASSWORD_INPUT, password);
        click(SUBMIT_BTN);
    }

    public boolean isOnLoginPage() {
        return isVisible(EMAIL_INPUT) && isVisible(SUBMIT_BTN);
    }
}
