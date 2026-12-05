package utilities;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public class TestDataLoader {
    private static final JsonObject ROOT;

    static {
        try (InputStream is = TestDataLoader.class.getClassLoader().getResourceAsStream("test-data.json")) {
            if (is == null) {
                throw new IllegalStateException("test-data.json not found on classpath");
            }
            ROOT = JsonParser.parseReader(new InputStreamReader(is, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (Exception e) {
            throw new RuntimeException("Failed to load test-data.json", e);
        }
    }

    public static JsonObject getRoot() {
        return ROOT;
    }

    public static JsonObject getSection(String key) {
        return ROOT.getAsJsonObject(key);
    }

    public static String getPrimaryEmail() {
        return ROOT.getAsJsonObject("users").getAsJsonObject("primary").get("email").getAsString();
    }

    public static String getPrimaryPassword() {
        return ROOT.getAsJsonObject("users").getAsJsonObject("primary").get("password").getAsString();
    }

    public static String getSecondaryEmail() {
        return ROOT.getAsJsonObject("users").getAsJsonObject("secondary").get("email").getAsString();
    }

    public static String getSecondaryPassword() {
        return ROOT.getAsJsonObject("users").getAsJsonObject("secondary").get("password").getAsString();
    }

    public static String getSecondarySecretNote() {
        return ROOT.getAsJsonObject("users").getAsJsonObject("secondary").get("secretNote").getAsString();
    }
}
