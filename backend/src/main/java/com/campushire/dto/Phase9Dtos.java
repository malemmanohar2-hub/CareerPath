package com.campushire.dto;

import com.campushire.entity.enums.ApplicationStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Announcements, drives, resources, settings, calendar, audit log, analytics and candidate search. */
public final class Phase9Dtos {

    private Phase9Dtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    // ------------------------------------------------------------------ announcements

    public record AnnouncementRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String title,
            @NotBlank @Size(max = 4000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String body,
            @NotBlank @Pattern(regexp = "ALL|STUDENTS|RECRUITERS", message = "must be ALL, STUDENTS or RECRUITERS") String audience,
            boolean pinned,
            Instant expiresAt) {}

    public record AnnouncementView(Long id, String title, String body, String audience, boolean pinned, Instant expiresAt,
                                   Instant createdAt, boolean expired) {}

    // ------------------------------------------------------------------ drives

    public record DriveRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String title,
            @Size(max = 3000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description,
            @NotNull LocalDate startDate,
            @NotNull LocalDate endDate,
            @NotBlank @Pattern(regexp = "PLANNED|ONGOING|COMPLETED|CANCELLED", message = "invalid status") String status) {}

    public record DriveJobsRequest(@NotNull @Size(max = 200) List<@NotNull Long> jobIds) {}

    public record DriveView(Long id, String title, String description, LocalDate startDate, LocalDate endDate, String status,
                            long jobs, long applications, long offersAccepted, Instant createdAt) {}

    // ------------------------------------------------------------------ resources

    public record ResourceRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String title,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description,
            @NotBlank @Size(max = 255) @Pattern(regexp = "^https?://[^\\s<>]+$", message = "must be a link starting with http:// or https://") String url,
            @NotBlank @Pattern(regexp = "GENERAL|APTITUDE|CODING|INTERVIEW|RESUME|COMPANY_PREP", message = "invalid category") String category) {}

    public record ResourceView(Long id, String title, String description, String url, String category, Instant createdAt) {}

    // ------------------------------------------------------------------ settings

    /** type is BOOLEAN, INT or TEXT. value is what is in effect now (the stored value or the default). */
    public record SettingView(String key, String label, String description, String type, String value, String defaultValue,
                              Integer min, Integer max, boolean customised) {}

    public record SettingsUpdate(@NotNull Map<String, String> values) {}

    /** What the login/registration pages and the app shell may know without being logged in. */
    public record PublicSettings(String institutionName, String season, String banner,
                                 boolean studentRegistrationOpen, boolean recruiterRegistrationOpen) {}

    // ------------------------------------------------------------------ calendar and audit

    /** type: DRIVE, INTERVIEW, JOB_DEADLINE or OFFER_DEADLINE. end is only set for multi-day events (drives). */
    public record CalendarEvent(String type, String title, String subtitle, Instant start, Instant end, String link) {}

    public record AuditRow(Long id, String actorName, String actorEmail, String actorRole, String action, String entityType,
                           Long entityId, String ipAddress, Instant createdAt) {}

    public record AdminApplicationRow(Long applicationId, String studentName, String studentEmail, String department,
                                      String companyName, String jobTitle, ApplicationStatus status, Instant appliedAt,
                                      Instant updatedAt) {}

    // ------------------------------------------------------------------ analytics

    public record Count(String name, long value) {}

    public record DepartmentStat(String department, long students, long placed, double placementRate) {}

    public record CompanyStat(String company, long jobs, long applications, long offers, long hires, BigDecimal avgPackageLpa) {}

    public record MonthPoint(String month, long applications, long placements) {}

    public record PackageStats(long count, BigDecimal average, BigDecimal median, BigDecimal highest, BigDecimal lowest) {}

    public record AdminAnalytics(
            long students, long verifiedStudents, long placedStudents, double placementRate,
            long companiesApproved, long jobsPublished, long applications, long offersTotal, long offersAccepted,
            long interviewsUpcoming, PackageStats packages,
            List<DepartmentStat> byDepartment, List<CompanyStat> byCompany, List<Count> applicationsByStatus,
            List<Count> offersByStatus, List<MonthPoint> trend, List<Count> topSkills) {}

    public record FunnelStep(String label, long count) {}

    public record JobFunnelRow(Long jobId, String title, String status, long applications, long shortlisted, long selected, long hires) {}

    public record RecruiterAnalytics(
            long applications, long shortlisted, long interviewsUpcoming, long interviewsDone, long offersOpen, long offersAccepted,
            long hires, double shortlistRate, double offerAcceptRate, PackageStats packages,
            List<FunnelStep> funnel, List<JobFunnelRow> byJob, List<Count> offersByStatus, List<Count> weekly) {}

    // ------------------------------------------------------------------ candidate search

    public record CandidateRow(Long profileId, String name, String department, Integer graduationYear, BigDecimal cgpa,
                               int activeBacklogs, List<String> skills, int projects, String summary) {}

    public record CandidateProject(String title, String techStack, String description) {}

    public record CandidateInternship(String companyName, String roleTitle, LocalDate startDate, LocalDate endDate) {}

    public record CandidateDetail(Long profileId, String name, String collegeName, String department, Integer graduationYear,
                                  BigDecimal cgpa, int activeBacklogs, String summary, String githubUrl, String linkedinUrl,
                                  List<String> skills, List<CandidateProject> projects, List<CandidateInternship> internships,
                                  List<String> certifications) {}

    public record InviteRequest(@NotNull Long jobId,
                                @Size(max = 500) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String message) {}

    public record VisibilityRequest(@NotNull Boolean searchable) {}

    public record VisibilityView(boolean searchable) {}
}
