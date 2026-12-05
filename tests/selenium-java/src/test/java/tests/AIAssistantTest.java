package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.AIAssistantPage;

public class AIAssistantTest extends BaseTest {

    @Test
    @DisplayName("AI Assistant loads prompt composer and handles user financial question cleanly")
    public void testAIAssistantInteraction() {
        loginAsPrimaryUser();
        AIAssistantPage aiPage = new AIAssistantPage(driver).open();
        Assertions.assertTrue(aiPage.isChatInputReady(), "AI chat input must be ready");

        aiPage.askQuestion("How much did I spend this month?");
        waitHelper.waitForBodyContains("How much did I spend this month?");
        Assertions.assertTrue(aiPage.bodyContains("How much did I spend this month?"),
                "User prompt must appear in conversation transcript");
    }
}
