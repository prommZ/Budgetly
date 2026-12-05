package utilities;

import java.io.IOException;
import java.io.InputStream;
import java.util.Properties;

public class ConfigReader {
    private static final Properties PROPERTIES = new Properties();

    static {
        try (InputStream is = ConfigReader.class.getClassLoader().getResourceAsStream("config.properties")) {
            if (is != null) {
                PROPERTIES.load(is);
            }
        } catch (IOException e) {
            throw new RuntimeException("Failed to load config.properties", e);
        }
    }

    public static String get(String key) {
        String sysVal = System.getProperty(key);
        if (sysVal != null && !sysVal.isBlank()) {
            return sysVal.trim();
        }
        return PROPERTIES.getProperty(key, "").trim();
    }

    public static String getBaseUrl() {
        return get("base.url").replaceAll("/+$", "");
    }

    public static String getBrowser() {
        String b = get("browser");
        return b.isEmpty() ? "chrome" : b.toLowerCase();
    }

    public static boolean isHeadless() {
        String val = get("headless");
        return val.isEmpty() || Boolean.parseBoolean(val);
    }

    public static int getTimeoutSeconds() {
        String val = get("timeout.seconds");
        return val.isEmpty() ? 15 : Integer.parseInt(val);
    }
}
