package base;

import drivers.DriverFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.openqa.selenium.Dimension;
import org.openqa.selenium.WebDriver;
import pages.DashboardPage;
import pages.LoginPage;
import utilities.ConfigReader;
import utilities.DownloadVerifier;
import utilities.ReportGeneratorListener;
import utilities.TestDataLoader;
import utilities.WaitHelper;

import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;

public abstract class BaseTest {
    protected WebDriver driver;
    protected WaitHelper waitHelper;
    protected Path downloadDir;

    @RegisterExtension
    public ReportGeneratorListener reportListener = new ReportGeneratorListener(() -> driver);

    @BeforeEach
    public void setUp() throws IOException {
        downloadDir = Paths.get(ConfigReader.get("download.dir")).toAbsolutePath();
        DownloadVerifier.cleanDirectory(downloadDir);
        driver = DriverFactory.createDriver(downloadDir);
        waitHelper = new WaitHelper(driver);
    }

    @AfterEach
    public void tearDown() {
        if (driver != null) {
            driver.quit();
            driver = null;
        }
    }

    protected DashboardPage loginAsPrimaryUser() {
        LoginPage loginPage = new LoginPage(driver);
        loginPage.open();
        return loginPage.loginAs(TestDataLoader.getPrimaryEmail(), TestDataLoader.getPrimaryPassword());
    }

    protected DashboardPage loginAsSecondaryUser() {
        LoginPage loginPage = new LoginPage(driver);
        loginPage.open();
        return loginPage.loginAs(TestDataLoader.getSecondaryEmail(), TestDataLoader.getSecondaryPassword());
    }

    protected void setViewport(DriverFactory.Viewport viewport) {
        driver.manage().window().setSize(new Dimension(viewport.width, viewport.height));
    }
}
