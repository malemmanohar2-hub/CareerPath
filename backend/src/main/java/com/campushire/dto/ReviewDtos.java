package com.campushire.dto;

import com.campushire.dto.ApplicationDtos.HistoryEntry;
import com.campushire.entity.enums.ApplicationStatus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Recruiter-side candidate review: profile, advisory scorecard, comparison, criteria and bulk shortlisting. */
public final class ReviewDtos {

    private ReviewDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    /** Internal projection used to load all skills of many students in one query. */
    public record StudentSkillName(Long studentId, String name, String proficiency) {}

    // ------------------------------------------------------------------ requests

    public record ScoreOverrideRequest(
            @NotNull @Min(0) @Max(100) Integer score,
            @NotNull @Size(min = 5, max = 500) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String reason) {}

    public record NotesRequest(@Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String notes) {}

    /** One weight per criterion code, 0-100 each, adding up to exactly 100. */
    public record CriteriaRequest(@NotNull Map<String, @NotNull @Min(0) @Max(100) Integer> weights) {}

    public record BulkStatusRequest(
            @NotEmpty @Size(max = 100) List<@NotNull Long> applicationIds,
            @NotNull ApplicationStatus status,
            @Size(max = 500) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String remarks) {}

    // ------------------------------------------------------------------ review

    public record Candidate(String name, String email, String department, Integer graduationYear, BigDecimal cgpa,
                            int activeBacklogs, int backlogHistory, String collegeName, String summary,
                            String githubUrl, String linkedinUrl, String placementStatus) {}

    /** match is REQUIRED or PREFERRED when the job asks for this skill, otherwise OTHER. */
    public record SkillMatch(String name, String proficiency, String match) {}

    public record ProjectView(String title, String description, String techStack, String contribution,
                              String githubUrl, String liveUrl, LocalDate startDate, LocalDate endDate) {}

    public record InternshipView(String companyName, String roleTitle, String description, LocalDate startDate,
                                 LocalDate endDate, boolean workExperience) {}

    public record CertificationView(String name, String issuer, LocalDate issueDate, String credentialUrl) {}

    public record ResumeInfo(int versionNo, String filename, long sizeBytes, Instant uploadedAt) {}

    /** autoScore/autoReason are computed now; manualScore/manualReason are the recruiter's own. effectiveScore is what counts. */
    public record ScoreLine(String code, String label, int weight, Integer autoScore, String autoReason,
                            Integer manualScore, String manualReason, Integer effectiveScore) {}

    /** overall is null when nothing could be scored. coveragePercent is the share of the weights that overall is based on. */
    public record Scorecard(Integer overall, int coveragePercent, List<ScoreLine> lines) {}

    public record CandidateReview(
            Long applicationId, Long jobId, String jobTitle, ApplicationStatus status, Instant appliedAt,
            Candidate candidate, List<SkillMatch> skills, List<String> missingRequired, List<String> missingPreferred,
            List<ProjectView> projects, List<InternshipView> internships, List<CertificationView> certifications,
            ResumeInfo resume, Scorecard scorecard, String internalNotes, String recruiterFeedback,
            List<HistoryEntry> history, List<ApplicationStatus> allowedActions) {}

    // ------------------------------------------------------------------ comparison

    public record CompareCandidate(
            Long applicationId, String name, String department, Integer graduationYear, BigDecimal cgpa, int activeBacklogs,
            ApplicationStatus status, int resumeVersion, int requiredSkillsMatched, int requiredSkillsTotal,
            List<String> missingRequired, int projectCount, long internshipMonths, int certificationCount, Scorecard scorecard) {}

    public record CompareView(Long jobId, String jobTitle, List<String> requiredSkills, List<CompareCandidate> candidates) {}

    // ------------------------------------------------------------------ criteria

    public record CriterionWeight(String code, String label, int weight, boolean autoScored) {}

    public record CriteriaView(Long jobId, boolean isDefault, List<CriterionWeight> criteria) {}

    // ------------------------------------------------------------------ bulk

    public record BulkItem(Long applicationId, boolean ok, String message) {}

    public record BulkResult(int succeeded, int failed, List<BulkItem> items) {}
}
