package pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

public class AIAssistantPage extends BasePage {
    private static final By CHAT_INPUT = By.cssSelector("[data-testid='ai-chat-input']");
    private static final By CHAT_SUBMIT = By.cssSelector("[data-testid='ai-chat-submit']");

    public AIAssistantPage(WebDriver driver) {
        super(driver);
    }

    public AIAssistantPage open() {
        navigateToPath("/ai-assistant");
        wait.waitForVisible(CHAT_INPUT);
        return this;
    }

    public void askQuestion(String prompt) {
        typeText(CHAT_INPUT, prompt);
        click(CHAT_SUBMIT);
    }

    public boolean isChatInputReady() {
        return isVisible(CHAT_INPUT);
    }
}
