package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.SettingsPage;
import utilities.DownloadVerifier;

import java.io.File;
import java.util.Set;

public class SettingsTest extends BaseTest {

    @Test
    @DisplayName("Settings renders profile controls, password form, signout, and exports JSON backup")
    public void testSettingsAndJsonBackup() {
        loginAsPrimaryUser();
        SettingsPage settingsPage = new SettingsPage(driver).open();
        Assertions.assertTrue(settingsPage.isPasswordFormPresent(), "Password update form should be visible");
        Assertions.assertTrue(settingsPage.isSignOutVisible(), "Sign out button should be visible");

        Set<String> before = DownloadVerifier.snapshotFileNames(downloadDir);
        settingsPage.exportBackupJson();
        File jsonFile = DownloadVerifier.waitForDownloadedFile(downloadDir, ".json", before);
        Assertions.assertTrue(jsonFile.exists() && jsonFile.length() > 100, "JSON backup file should download cleanly");
    }
}
