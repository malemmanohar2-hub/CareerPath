package com.campushire.util;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Formats instants for emails and notifications in the campus time zone, e.g. "Thu 5 Nov 2026, 10:00 IST". */
public final class TimeFormat {

    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("EEE d MMM yyyy, HH:mm z", Locale.ENGLISH);

    private TimeFormat() {}

    /** Falls back to UTC if the configured zone name is not valid. */
    public static String when(Instant t, String zoneName) {
        ZoneId zone;
        try {
            zone = ZoneId.of(zoneName);
        } catch (RuntimeException e) {
            zone = ZoneId.of("UTC");
        }
        return WHEN.withZone(zone).format(t);
    }
}
