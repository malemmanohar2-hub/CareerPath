package com.campushire.controller;

import com.campushire.security.AuthUser;
import com.campushire.service.CalendarService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** Any logged-in role. Each caller only ever gets their own events; the service decides what that means. */
@RestController
@RequiredArgsConstructor
public class CalendarController {

    private static final String ICS = "text/calendar; charset=utf-8";

    private final CalendarService calendar;

    @GetMapping("/api/calendar/me.ics")
    public ResponseEntity<byte[]> mine(@AuthenticationPrincipal AuthUser u) {
        return ics(calendar.myCalendar(u.id(), u.role()), "campushire-calendar.ics");
    }

    @GetMapping("/api/interviews/{id}/calendar.ics")
    public ResponseEntity<byte[]> interview(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return ics(calendar.interviewCalendar(u.id(), u.role(), id), "campushire-interview-" + id + ".ics");
    }

    private static ResponseEntity<byte[]> ics(byte[] body, String filename) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, ICS)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename).build().toString())
                .cacheControl(CacheControl.noStore())
                .body(body);
    }
}
