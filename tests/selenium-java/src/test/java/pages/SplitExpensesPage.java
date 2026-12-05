package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class SplitExpensesPage extends BasePage {
    private static final By NEW_GROUP_BTN = By.cssSelector("[data-testid='splits-new-group-btn']");
    private static final By ADD_EXPENSE_BTN = By.cssSelector("[data-testid='splits-add-expense-btn']");
    private static final By GROUP_NAME_INPUT = By.cssSelector("[data-testid='split-group-name-input']");
    private static final By GROUP_MEMBERS_INPUT = By.cssSelector("[data-testid='split-group-members-input']");
    private static final By GROUP_SUBMIT_BTN = By.cssSelector("[data-testid='split-group-submit']");
    private static final By EXPENSE_TITLE_INPUT = By.cssSelector("[data-testid='split-expense-title-input']");
    private static final By EXPENSE_AMOUNT_INPUT = By.cssSelector("[data-testid='split-expense-amount-input']");
    private static final By EXPENSE_SUBMIT_BTN = By.cssSelector("[data-testid='split-expense-submit']");

    public SplitExpensesPage(WebDriver driver) {
        super(driver);
    }

    public SplitExpensesPage open() {
        navigateToPath("/splits");
        wait.waitForVisible(NEW_GROUP_BTN);
        return this;
    }

    public void createGroup(String name, String membersCsv) {
        click(NEW_GROUP_BTN);
        typeText(GROUP_NAME_INPUT, name);
        typeText(GROUP_MEMBERS_INPUT, membersCsv);
        click(GROUP_SUBMIT_BTN);
        wait.waitForInvisible(GROUP_SUBMIT_BTN);
    }

    public void addSharedExpense(String title, double totalAmount) {
        click(ADD_EXPENSE_BTN);
        typeText(EXPENSE_TITLE_INPUT, title);
        typeText(EXPENSE_AMOUNT_INPUT, String.valueOf(totalAmount));
        click(EXPENSE_SUBMIT_BTN);
        wait.waitForInvisible(EXPENSE_SUBMIT_BTN);
    }
}
