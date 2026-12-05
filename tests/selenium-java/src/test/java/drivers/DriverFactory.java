package drivers;

import org.openqa.selenium.Dimension;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.firefox.FirefoxDriver;
import org.openqa.selenium.firefox.FirefoxOptions;
import org.openqa.selenium.firefox.FirefoxProfile;
import org.openqa.selenium.logging.LogType;
import org.openqa.selenium.logging.LoggingPreferences;
import utilities.ConfigReader;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.logging.Level;

public class DriverFactory {

    public enum Viewport {
        DESKTOP(1440, 900),
        TABLET(768, 1024),
        MOBILE(390, 844);

        public final int width;
        public final int height;

        Viewport(int width, int height) {
            this.width = width;
            this.height = height;
        }
    }

    public static WebDriver createDriver(Path downloadDir) {
        String browser = ConfigReader.getBrowser();
        boolean headless = ConfigReader.isHeadless();
        WebDriver driver;

        if ("firefox".equals(browser)) {
            FirefoxProfile profile = new FirefoxProfile();
            profile.setPreference("browser.download.folderList", 2);
            profile.setPreference("browser.download.dir", downloadDir.toAbsolutePath().toString());
            profile.setPreference("browser.helperApps.neverAsk.saveToDisk",
                    "application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/json");
            FirefoxOptions options = new FirefoxOptions();
            options.setProfile(profile);
            if (headless) {
                options.addArguments("-headless");
            }
            driver = new FirefoxDriver(options);
        } else {
            ChromeOptions options = new ChromeOptions();
            Map<String, Object> prefs = new HashMap<>();
            prefs.put("download.default_directory", downloadDir.toAbsolutePath().toString());
            prefs.put("download.prompt_for_download", false);
            prefs.put("download.directory_upgrade", true);
            prefs.put("safebrowsing.enabled", true);
            prefs.put("plugins.always_open_pdf_externally", true);
            options.setExperimentalOption("prefs", prefs);
            LoggingPreferences logPrefs = new LoggingPreferences();
            logPrefs.enable(LogType.BROWSER, Level.ALL);
            options.setCapability("goog:loggingPrefs", logPrefs);
            options.addArguments("--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--window-size=1440,900");
            if (headless) {
                options.addArguments("--headless=new");
            }
            driver = new ChromeDriver(options);
            try {
                Map<String, Object> cdpParams = new HashMap<>();
                cdpParams.put("behavior", "allow");
                cdpParams.put("downloadPath", downloadDir.toAbsolutePath().toString());
                ((ChromeDriver) driver).executeCdpCommand("Browser.setDownloadBehavior", cdpParams);
            } catch (Exception ignored) {
            }
        }

        driver.manage().window().setSize(new Dimension(Viewport.DESKTOP.width, Viewport.DESKTOP.height));
        return driver;
    }
}
