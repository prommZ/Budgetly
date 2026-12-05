package utilities;

import org.junit.jupiter.api.extension.AfterAllCallback;
import org.junit.jupiter.api.extension.AfterTestExecutionCallback;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.logging.LogEntries;
import org.openqa.selenium.logging.LogEntry;
import org.openqa.selenium.logging.LogType;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Supplier;

public class ReportGeneratorListener implements AfterTestExecutionCallback, AfterAllCallback {

    public record TestRecord(String testClass, String testName, String status, String message, String screenshotPath) {}

    private static final List<TestRecord> RECORDS = Collections.synchronizedList(new ArrayList<>());
    private final Supplier<WebDriver> driverSupplier;

    public ReportGeneratorListener(Supplier<WebDriver> driverSupplier) {
        this.driverSupplier = driverSupplier;
    }

    @Override
    public void afterTestExecution(ExtensionContext context) {
        Throwable cause = context.getExecutionException().orElse(null);
        String cls = context.getTestClass().map(Class::getSimpleName).orElse("Unknown");
        if (cause != null) {
            String screenshotPath = captureFailureScreenshot(context);
            String browserLogs = captureBrowserLogs();
            String msg = (cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName())
                    + (browserLogs.isEmpty() ? "" : "\n--- BROWSER CONSOLE ---\n" + browserLogs);
            RECORDS.add(new TestRecord(
                    cls,
                    context.getDisplayName(),
                    "FAILED",
                    msg,
                    screenshotPath
            ));
        } else {
            RECORDS.add(new TestRecord(
                    cls,
                    context.getDisplayName(),
                    "PASSED",
                    "",
                    ""
            ));
        }
        try {
            writeHtmlReport();
        } catch (IOException ignored) {
        }
    }

    private String captureBrowserLogs() {
        try {
            WebDriver driver = driverSupplier.get();
            if (driver == null) return "";
            LogEntries entries = driver.manage().logs().get(LogType.BROWSER);
            StringBuilder sb = new StringBuilder();
            for (LogEntry entry : entries) {
                sb.append("[").append(entry.getLevel()).append("] ").append(entry.getMessage()).append("\n");
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private String captureFailureScreenshot(ExtensionContext context) {
        try {
            WebDriver driver = driverSupplier.get();
            if (driver == null) return "";
            Path shotDir = Paths.get(ConfigReader.get("screenshot.dir"));
            Files.createDirectories(shotDir);
            String cls = context.getTestClass().map(Class::getSimpleName).orElse("Test");
            String method = context.getTestMethod().map(m -> m.getName()).orElse("case");
            String fileName = cls + "_" + method + "_" + Instant.now().toEpochMilli() + ".png";
            Path target = shotDir.resolve(fileName);
            File src = ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE);
            Files.copy(src.toPath(), target, StandardCopyOption.REPLACE_EXISTING);
            return target.toString();
        } catch (Exception e) {
            return "";
        }
    }

    @Override
    public void afterAll(ExtensionContext context) throws IOException {
        writeHtmlReport();
    }

    private void writeHtmlReport() throws IOException {
        Path reportDir = Paths.get(ConfigReader.get("report.dir"));
        Files.createDirectories(reportDir);
        long passed = RECORDS.stream().filter(r -> "PASSED".equals(r.status())).count();
        long failed = RECORDS.stream().filter(r -> "FAILED".equals(r.status())).count();

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html><html><head><meta charset='UTF-8'><title>Budgetly Selenium QA Report</title>");
        html.append("<style>body{font-family:system-ui,sans-serif;background:#0b0f19;color:#e2e8f0;padding:24px;}");
        html.append("table{width:100%;border-collapse:collapse;margin-top:16px;}th,td{border:1px solid #1e293b;padding:10px;text-align:left;font-size:13px;}");
        html.append("th{background:#111827;color:#f472b6;} .PASSED{color:#34d399;font-weight:700;} .FAILED{color:#f87171;font-weight:700;}</style></head><body>");
        html.append("<h1>Budgetly Java Selenium Automation Report</h1>");
        html.append("<p>Generated: ").append(Instant.now()).append(" | Passed: <b>").append(passed)
                .append("</b> | Failed: <b>").append(failed).append("</b> | Total Recorded: <b>")
                .append(RECORDS.size()).append("</b></p>");
        html.append("<table><thead><tr><th>Suite</th><th>Test</th><th>Status</th><th>Details</th><th>Screenshot</th></tr></thead><tbody>");
        synchronized (RECORDS) {
            for (TestRecord r : RECORDS) {
                html.append("<tr><td>").append(escape(r.testClass())).append("</td><td>")
                        .append(escape(r.testName())).append("</td><td class='").append(r.status()).append("'>")
                        .append(r.status()).append("</td><td>").append(escape(r.message())).append("</td><td>")
                        .append(escape(r.screenshotPath())).append("</td></tr>");
            }
        }
        html.append("</tbody></table></body></html>");
        Files.writeString(reportDir.resolve("selenium-report.html"), html.toString(), StandardCharsets.UTF_8);
    }

    private String escape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
