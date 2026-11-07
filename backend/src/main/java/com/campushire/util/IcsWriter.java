package com.campushire.util;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * Writes an iCalendar (RFC 5545) file. Every line ends in CRLF, lines are folded at 75 octets (never inside a UTF-8
 * character), text values are escaped, and every timestamp is UTC. Small on purpose: just what an interview, an exam window
 * and a placement drive need.
 */
public final class IcsWriter {

    private static final int MAX_OCTETS = 75;
    private static final String CRLF = "\r\n";
    private static final DateTimeFormatter UTC_STAMP = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyyMMdd");

    /**
     * One calendar entry. Give either a start/end instant pair or an all-day start (inclusive) and end (inclusive) date.
     * alarmMinutes, when set, adds a display alarm that many minutes before the start. status may be CANCELLED, CONFIRMED or null.
     */
    public record Event(String uid, Instant start, Instant end, LocalDate allDayStart, LocalDate allDayEnd, String summary,
                        String description, String location, String url, String status, Integer alarmMinutes) {

        public static Event timed(String uid, Instant start, Instant end, String summary, String description, String location,
                                  String url, String status, Integer alarmMinutes) {
            return new Event(uid, start, end, null, null, summary, description, location, url, status, alarmMinutes);
        }

        public static Event allDay(String uid, LocalDate firstDay, LocalDate lastDay, String summary, String description,
                                   String location, String url, String status) {
            return new Event(uid, null, null, firstDay, lastDay, summary, description, location, url, status, null);
        }
    }

    private final String calendarName;
    private final Instant stamp;
    private final List<Event> events = new ArrayList<>();

    public IcsWriter(String calendarName, Instant stamp) {
        this.calendarName = calendarName;
        this.stamp = stamp;
    }

    public IcsWriter add(Event e) {
        events.add(e);
        return this;
    }

    public int size() {
        return events.size();
    }

    public String build() {
        StringBuilder out = new StringBuilder();
        line(out, "BEGIN:VCALENDAR");
        line(out, "VERSION:2.0");
        line(out, "PRODID:-//CampusHire//Placement Calendar//EN");
        line(out, "CALSCALE:GREGORIAN");
        line(out, "METHOD:PUBLISH");
        line(out, "X-WR-CALNAME:" + escape(calendarName));
        for (Event e : events) {
            write(out, e);
        }
        line(out, "END:VCALENDAR");
        return out.toString();
    }

    public byte[] bytes() {
        return build().getBytes(StandardCharsets.UTF_8);
    }

    private void write(StringBuilder out, Event e) {
        line(out, "BEGIN:VEVENT");
        line(out, "UID:" + clean(e.uid()));
        line(out, "DTSTAMP:" + utc(stamp));
        if (e.allDayStart() != null) {
            line(out, "DTSTART;VALUE=DATE:" + DATE.format(e.allDayStart()));
            line(out, "DTEND;VALUE=DATE:" + DATE.format(e.allDayEnd().plusDays(1))); // DTEND is exclusive for dates
        } else {
            line(out, "DTSTART:" + utc(e.start()));
            line(out, "DTEND:" + utc(e.end()));
        }
        line(out, "SUMMARY:" + escape(e.summary()));
        if (notBlank(e.description())) {
            line(out, "DESCRIPTION:" + escape(e.description()));
        }
        if (notBlank(e.location())) {
            line(out, "LOCATION:" + escape(e.location()));
        }
        if (notBlank(e.url())) {
            line(out, "URL:" + clean(e.url())); // a URI value, not TEXT: it is not escaped
        }
        if (notBlank(e.status())) {
            line(out, "STATUS:" + e.status());
        }
        if (e.alarmMinutes() != null) {
            line(out, "BEGIN:VALARM");
            line(out, "ACTION:DISPLAY");
            line(out, "DESCRIPTION:" + escape(e.summary()));
            line(out, "TRIGGER:-PT" + e.alarmMinutes() + "M");
            line(out, "END:VALARM");
        }
        line(out, "END:VEVENT");
    }

    // ------------------------------------------------------------------ helpers (package-visible for the tests)

    /** yyyyMMddTHHmmssZ, always UTC. */
    public static String utc(Instant t) {
        return UTC_STAMP.format(t);
    }

    /** RFC 5545 TEXT escaping: backslash, semicolon and comma are escaped, any line break becomes the two characters \n. */
    public static String escape(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder b = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\' -> b.append("\\\\");
                case ';' -> b.append("\\;");
                case ',' -> b.append("\\,");
                case '\r' -> {
                    b.append("\\n");
                    if (i + 1 < s.length() && s.charAt(i + 1) == '\n') {
                        i++;
                    }
                }
                case '\n' -> b.append("\\n");
                default -> {
                    if (c >= 0x20 && c != 0x7F || c == '\t') {
                        b.append(c);
                    } // other control characters are dropped: they cannot be represented in iCalendar text
                }
            }
        }
        return b.toString();
    }

    /** Folds one content line at 75 octets: each continuation starts with a single space. Never splits a UTF-8 character. */
    public static String fold(String line) {
        byte[] all = line.getBytes(StandardCharsets.UTF_8);
        if (all.length <= MAX_OCTETS) {
            return line;
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(all.length + all.length / 70 * 3 + 3);
        int pos = 0;
        boolean first = true;
        while (pos < all.length) {
            int limit = first ? MAX_OCTETS : MAX_OCTETS - 1; // the leading space of a continuation counts too
            int end = Math.min(pos + limit, all.length);
            while (end < all.length && end > pos && (all[end] & 0xC0) == 0x80) {
                end--; // do not cut in the middle of a multi-byte character
            }
            if (!first) {
                out.write(' ');
            }
            out.write(all, pos, end - pos);
            pos = end;
            first = false;
            if (pos < all.length) {
                out.write('\r');
                out.write('\n');
            }
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    private static void line(StringBuilder out, String content) {
        out.append(fold(content)).append(CRLF);
    }

    /** Removes line breaks and control characters from a value that is written as-is. */
    private static String clean(String s) {
        return s == null ? "" : s.replaceAll("[\\p{Cntrl}]", "");
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
