package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.AdminAnalytics;
import com.campushire.dto.Phase9Dtos.AdminApplicationRow;
import com.campushire.dto.Phase9Dtos.AuditRow;
import com.campushire.dto.Phase9Dtos.CalendarEvent;
import com.campushire.exception.ApiException;
import com.campushire.security.AuthUser;
import com.campushire.service.AnalyticsService;
import com.campushire.service.InsightsService;
import com.campushire.service.ReportService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN only (URL rule): analytics, the placement calendar, the audit log, all applications and report exports. */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminInsightsController {

    private final AnalyticsService analytics;
    private final InsightsService insights;
    private final ReportService reports;

    @GetMapping("/analytics")
    public AdminAnalytics analytics() {
        return analytics.admin();
    }

    /** ?from=2026-11-01&to=2026-12-01 (dates, UTC). */
    @GetMapping("/calendar")
    public List<CalendarEvent> calendar(@RequestParam String from, @RequestParam String to) {
        return insights.calendar(day(from, "from"), day(to, "to"));
    }

    @GetMapping("/audit")
    public PageResponse<AuditRow> audit(@RequestParam(required = false) String action, @RequestParam(required = false) String entityType,
                                        @RequestParam(required = false) String actor, @RequestParam(required = false) String from,
                                        @RequestParam(required = false) String to, @RequestParam(defaultValue = "0") int page,
                                        @RequestParam(defaultValue = "25") int size) {
        // the "to" day is included
        Instant end = to == null || to.isBlank() ? null : day(to, "to").plusSeconds(86400);
        return insights.audit(action, entityType, actor, from == null || from.isBlank() ? null : day(from, "from"), end, page, size);
    }

    @GetMapping("/audit/actions")
    public List<String> auditActions() {
        return insights.auditActions();
    }

    @GetMapping("/applications")
    public PageResponse<AdminApplicationRow> applications(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                                          @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return insights.applications(status, q, page, size);
    }

    @GetMapping("/reports")
    public List<ReportService.ReportType> reportTypes() {
        return ReportService.TYPES;
    }

    /** ?format=xlsx|csv|pdf, optional department and graduationYear for the student reports. Sent as a download, never cached. */
    @GetMapping("/reports/{type}")
    public ResponseEntity<byte[]> report(@AuthenticationPrincipal AuthUser me, @PathVariable String type, @RequestParam(defaultValue = "xlsx") String format,
                                         @RequestParam(required = false) String department, @RequestParam(required = false) Integer graduationYear,
                                         HttpServletRequest req) {
        ReportService.Generated g = reports.generate(me.id(), type, format, department, graduationYear, req.getRemoteAddr());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(g.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(g.filename()).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore())
                .body(g.data());
    }

    private static Instant day(String value, String field) {
        try {
            return LocalDate.parse(value.trim()).atStartOfDay().toInstant(ZoneOffset.UTC);
        } catch (DateTimeParseException | NullPointerException e) {
            throw ApiException.badRequest("Use a date like 2026-11-30.", field);
        }
    }
}
