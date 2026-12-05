package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class BillsPage extends BasePage {
    private static final By ADD_BTN = By.cssSelector("[data-testid='bills-add-btn']");
    private static final By NAME_INPUT = By.cssSelector("[data-testid='bill-name-input']");
    private static final By AMOUNT_INPUT = By.cssSelector("[data-testid='bill-amount-input']");
    private static final By SUBMIT_BTN = By.cssSelector("[data-testid='bill-submit-btn']");

    public BillsPage(WebDriver driver) {
        super(driver);
    }

    public BillsPage open() {
        navigateToPath("/bills");
        wait.waitForVisible(ADD_BTN);
        return this;
    }

    public void addBill(String name, double amount) {
        click(ADD_BTN);
        typeText(NAME_INPUT, name);
        typeText(AMOUNT_INPUT, String.valueOf(amount));
        click(SUBMIT_BTN);
        wait.waitForInvisible(SUBMIT_BTN);
    }
}
