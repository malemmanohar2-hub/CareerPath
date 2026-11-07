package com.campushire.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.util.IcsWriter.Event;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class IcsWriterTest {

    private static final Instant STAMP = Instant.parse("2026-11-07T08:30:00Z");

    private static Event interview(String summary, String description) {
        return Event.timed("interview-7@campushire", Instant.parse("2026-11-10T04:30:00Z"), Instant.parse("2026-11-10T05:30:00Z"),
                summary, description, "Room 4, Block A", "https://campus.example/call/7", null, 15);
    }

    private static List<String> lines(String ics) {
        // split on CRLF only; the trailing CRLF leaves one empty string we drop
        String[] parts = ics.split("\r\n", -1);
        return Arrays.asList(parts).subList(0, parts.length - 1);
    }

    @Test
    void everyLineEndsInCrlfAndNeverInABareLineFeed() {
        String ics = new IcsWriter("CampusHire", STAMP).add(interview("Technical interview", "Line one\nLine two\r\nLine three")).build();
        assertTrue(ics.endsWith("\r\n"));
        assertEquals(ics.chars().filter(c -> c == '\n').count(), ics.chars().filter(c -> c == '\r').count(), "each LF has its CR");
        assertFalse(ics.replace("\r\n", "").contains("\n"));
        assertFalse(ics.replace("\r\n", "").contains("\r"));
    }

    @Test
    void theCalendarFrameAndEventFieldsAreWritten() {
        List<String> l = lines(new IcsWriter("CampusHire", STAMP).add(interview("Technical interview", "About it")).build());
        assertEquals("BEGIN:VCALENDAR", l.get(0));
        assertEquals("VERSION:2.0", l.get(1));
        assertTrue(l.contains("PRODID:-//CampusHire//Placement Calendar//EN"));
        assertTrue(l.contains("METHOD:PUBLISH"));
        assertTrue(l.contains("X-WR-CALNAME:CampusHire"));
        assertTrue(l.contains("BEGIN:VEVENT"));
        assertTrue(l.contains("UID:interview-7@campushire"));
        assertTrue(l.contains("SUMMARY:Technical interview"));
        assertTrue(l.contains("DESCRIPTION:About it"));
        assertTrue(l.contains("LOCATION:Room 4\\, Block A"));
        assertTrue(l.contains("URL:https://campus.example/call/7"), "a URL is not TEXT, so it is not escaped");
        assertTrue(l.contains("END:VEVENT"));
        assertEquals("END:VCALENDAR", l.get(l.size() - 1));
    }

    @Test
    void allTimesAreWrittenInUtc() {
        List<String> l = lines(new IcsWriter("CampusHire", STAMP).add(interview("x", null)).build());
        assertTrue(l.contains("DTSTAMP:20261107T083000Z"));
        assertTrue(l.contains("DTSTART:20261110T043000Z"));
        assertTrue(l.contains("DTEND:20261110T053000Z"));
        assertEquals("20261110T043000Z", IcsWriter.utc(Instant.parse("2026-11-10T04:30:00Z")));
        assertEquals("20260101T000000Z", IcsWriter.utc(Instant.parse("2026-01-01T00:00:00Z")));
    }

    @Test
    void anAllDayEventUsesDatesWithAnExclusiveEnd() {
        Event drive = Event.allDay("drive-3@campushire", LocalDate.of(2026, 11, 20), LocalDate.of(2026, 11, 22), "Placement drive: Autumn", null, null, null, null);
        List<String> l = lines(new IcsWriter("CampusHire", STAMP).add(drive).build());
        assertTrue(l.contains("DTSTART;VALUE=DATE:20261120"));
        assertTrue(l.contains("DTEND;VALUE=DATE:20261123"), "DTEND is the day after the last day");
        assertFalse(l.contains("BEGIN:VALARM"));
        assertTrue(l.stream().noneMatch(x -> x.startsWith("DESCRIPTION") || x.startsWith("LOCATION") || x.startsWith("URL")), "empty fields are left out");
    }

    @Test
    void aFifteenMinuteAlarmIsAttachedWhenAskedFor() {
        List<String> l = lines(new IcsWriter("CampusHire", STAMP).add(interview("Technical interview", null)).build());
        int start = l.indexOf("BEGIN:VALARM");
        assertTrue(start > 0);
        assertEquals(List.of("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Technical interview", "TRIGGER:-PT15M", "END:VALARM"),
                l.subList(start, start + 5));
        Event noAlarm = Event.timed("a@campushire", STAMP, STAMP.plusSeconds(60), "x", null, null, null, "CANCELLED", null);
        List<String> n = lines(new IcsWriter("CampusHire", STAMP).add(noAlarm).build());
        assertFalse(n.contains("BEGIN:VALARM"));
        assertTrue(n.contains("STATUS:CANCELLED"));
    }

    @Test
    void textIsEscapedPerRfc5545() {
        assertEquals("a\\\\b\\;c\\,d", IcsWriter.escape("a\\b;c,d"));
        assertEquals("one\\ntwo\\nthree\\nfour", IcsWriter.escape("one\ntwo\r\nthree\rfour"));
        assertEquals("tab\there", IcsWriter.escape("tab\there"));
        assertEquals("nobell", IcsWriter.escape("no\u0007bell"), "control characters are dropped");
        assertEquals("", IcsWriter.escape(null));
        // the escaped text lands in the file, and a user cannot inject a new line or property through it
        String evil = "Hello\r\nEND:VEVENT\r\nBEGIN:VEVENT";
        String ics = new IcsWriter("CampusHire", STAMP).add(interview("Summary; with, specials", evil)).build();
        assertTrue(ics.contains("SUMMARY:Summary\\; with\\, specials\r\n"));
        assertEquals(1, lines(ics).stream().filter("END:VEVENT"::equals).count());
    }

    @Test
    void aUrlCannotSmuggleInLineBreaks() {
        Event e = Event.timed("a@campushire", STAMP, STAMP.plusSeconds(60), "x", null, null, "https://a.example/x\r\nEND:VEVENT", null, null);
        List<String> l = lines(new IcsWriter("CampusHire", STAMP).add(e).build());
        assertEquals(1, l.stream().filter("END:VEVENT"::equals).count());
        assertTrue(l.contains("URL:https://a.example/xEND:VEVENT"));
    }

    @Test
    void longLinesAreFoldedAt75OctetsWithALeadingSpace() {
        String long300 = "x".repeat(300);
        String ics = new IcsWriter("CampusHire", STAMP).add(interview("Short", long300)).build();
        for (String line : lines(ics)) {
            assertTrue(line.getBytes(StandardCharsets.UTF_8).length <= 75, "line too long: " + line.length());
        }
        // unfolding (remove CRLF + one space) restores the original line
        String unfolded = ics.replace("\r\n ", "");
        assertTrue(unfolded.contains("DESCRIPTION:" + long300 + "\r\n"));
        assertEquals(75, IcsWriter.fold("A".repeat(200)).split("\r\n")[0].length());
        assertEquals(75, IcsWriter.fold("A".repeat(200)).split("\r\n")[1].length(), "a continuation is a space plus 74 characters");
        assertTrue(IcsWriter.fold("A".repeat(200)).split("\r\n")[1].startsWith(" "));
        assertEquals("short", IcsWriter.fold("short"));
        assertEquals("B".repeat(75), IcsWriter.fold("B".repeat(75)), "exactly 75 octets is not folded");
    }

    @Test
    void foldingNeverSplitsAMultiByteCharacter() {
        String text = "DESCRIPTION:" + "₹".repeat(60) + "éé" + "😀".repeat(15); // rupee (3 bytes), e-acute (2), emoji (4)
        String folded = IcsWriter.fold(text);
        for (String part : folded.split("\r\n")) {
            byte[] b = part.getBytes(StandardCharsets.UTF_8);
            assertTrue(b.length <= 75, "part is " + b.length + " octets");
            assertFalse(part.contains("�"), "no broken character");
        }
        assertEquals(text, folded.replace("\r\n ", ""));
    }

    @Test
    void anEmptyCalendarIsStillAValidFile() {
        String ics = new IcsWriter("CampusHire", STAMP).build();
        assertTrue(ics.startsWith("BEGIN:VCALENDAR\r\n"));
        assertTrue(ics.endsWith("END:VCALENDAR\r\n"));
        assertFalse(ics.contains("VEVENT"));
    }
}
