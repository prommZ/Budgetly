package assertions;

import org.junit.jupiter.api.Assertions;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class FinancialAssertions {

    private static final Pattern NUMBER_PATTERN = Pattern.compile("[-+]?[0-9][0-9,]*(?:\\.[0-9]+)?");

    public static double parseCurrencyText(String rawText) {
        Assertions.assertNotNull(rawText, "Currency text must not be null");
        Matcher m = NUMBER_PATTERN.matcher(rawText.replace("₹", "").replace("INR", "").trim());
        Assertions.assertTrue(m.find(), "Expected numeric currency value inside: " + rawText);
        String cleaned = m.group().replace(",", "");
        return Double.parseDouble(cleaned);
    }

    public static void assertCurrencyCloseTo(double expected, String actualFormatted, double tolerance) {
        double actual = parseCurrencyText(actualFormatted);
        Assertions.assertEquals(expected, actual, tolerance,
                String.format("Expected %.2f (+/- %.2f) but formatted UI showed '%s' (parsed %.2f)",
                        expected, tolerance, actualFormatted, actual));
    }

    public static void assertContainsAllIgnoreCase(String content, String... tokens) {
        String lower = content.toLowerCase();
        for (String token : tokens) {
            Assertions.assertTrue(lower.contains(token.toLowerCase()),
                    "Expected text to contain token '" + token + "'");
        }
    }
}
