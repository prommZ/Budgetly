package tests;

import base.BaseTest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pages.CalendarPage;

public class CalendarTest extends BaseTest {

    @Test
    @DisplayName("Financial Calendar renders month grid with IST date cells")
    public void testCalendarRenders() {
        loginAsPrimaryUser();
        CalendarPage calendarPage = new CalendarPage(driver).open();
        Assertions.assertTrue(calendarPage.hasCalendarGrid(), "Calendar day columns must be rendered");
    }
}
