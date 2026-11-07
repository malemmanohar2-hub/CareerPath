package com.campushire.dto;

import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.JobStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Shapes for job postings, the eligibility engine and the student job browser. */
public final class JobDtos {

    private JobDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    public record RoundRequest(
            @NotBlank @Pattern(regexp = "SCREENING|ASSESSMENT|TECHNICAL|HR|GROUP_DISCUSSION", message = "invalid round type") String roundType,
            @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description) {}

    public record JobRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String title,
            @NotBlank @Size(max = 5000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description,
            @NotBlank @Pattern(regexp = "FULL_TIME|INTERNSHIP|INTERNSHIP_PPO|CONTRACT", message = "invalid job type") String jobType,
            @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String location,
            @NotBlank @Pattern(regexp = "ONSITE|REMOTE|HYBRID", message = "invalid work mode") String workMode,
            @DecimalMin("0.0") @DecimalMax("1000.0") BigDecimal salaryMinLpa,
            @DecimalMin("0.0") @DecimalMax("1000.0") BigDecimal salaryMaxLpa,
            @NotNull @DecimalMin("0.0") @DecimalMax("10.0") BigDecimal minCgpa,
            @NotNull @Min(0) @Max(50) Integer maxActiveBacklogs,
            @Min(2000) @Max(2100) Integer graduationYear,
            @Size(max = 20, message = "at most 20 departments") List<@NotBlank @Size(max = 100) @Pattern(regexp = "^[^<>,]*$", message = "invalid department") String> allowedDepartments,
            @NotNull @Min(1) @Max(10000) Integer openings,
            @NotNull Instant applicationDeadline,
            @Size(max = 30, message = "at most 30 skills") List<@NotBlank @Size(max = 80) @Pattern(regexp = "^[A-Za-z0-9 .+#/&()-]*$", message = "invalid skill name") String> requiredSkills,
            @Size(max = 30, message = "at most 30 skills") List<@NotBlank @Size(max = 80) @Pattern(regexp = "^[A-Za-z0-9 .+#/&()-]*$", message = "invalid skill name") String> preferredSkills,
            @Size(max = 8, message = "at most 8 rounds") List<@Valid RoundRequest> rounds) {}

    public record RoundResponse(int roundNo, String roundType, String description) {}

    public record JobSkillView(Long jobId, String name, boolean required) {}

    public record JobResponse(
            Long id, Long companyId, String companyName, String title, String description, String jobType,
            String location, String workMode, BigDecimal salaryMinLpa, BigDecimal salaryMaxLpa, BigDecimal minCgpa,
            int maxActiveBacklogs, Integer graduationYear, List<String> allowedDepartments, int openings,
            Instant applicationDeadline, JobStatus status, Instant publishedAt, List<String> requiredSkills,
            List<String> preferredSkills, List<RoundResponse> rounds, Long applicationCount, Instant createdAt) {}

    public record JobSummary(Long id, String title, String jobType, String location, JobStatus status,
                             Instant applicationDeadline, int openings, long applicationCount, Instant publishedAt,
                             Instant createdAt) {}

    /** status: PUBLISHED, CLOSED or ARCHIVED. */
    public record JobStatusChange(@NotBlank @Pattern(regexp = "PUBLISHED|CLOSED|ARCHIVED", message = "invalid status") String status) {}

    // ------------------------------------------------------------------ eligibility

    public record EligibilityCheck(String code, String label, String state, String detail) {}

    /** status: ELIGIBLE, NOT_ELIGIBLE or NOT_VERIFIED. Computed on the server only. */
    public record EligibilityResult(String status, List<EligibilityCheck> checks, int skillMatchPercent,
                                    List<String> missingRequiredSkills, List<String> missingPreferredSkills) {}

    /** A job as seen by a student: the posting plus this student's eligibility and application state. */
    public record StudentJobView(JobResponse job, EligibilityResult eligibility, Long applicationId,
                                 ApplicationStatus applicationStatus, boolean saved) {}

    /** An approved company as listed in the student directory. */
    public record CompanyCard(Long id, String name, String industry, String sizeRange, String headquarters, String website,
                              String description, long openJobs) {}

    /** One company with the jobs it has open right now, each with this student's eligibility. */
    public record CompanyProfileView(CompanyCard company, List<StudentJobView> jobs) {}

    /** Counts for the recruiter dashboard. Every status key is always present (zero when none). */
    public record RecruiterSummary(java.util.Map<String, Long> jobsByStatus, java.util.Map<String, Long> applicationsByStatus,
                                   long totalJobs, long totalApplications) {}

    public record StudentJobSummary(long openJobs, long eligibleJobs, long applications, long shortlisted,
                                    long interviewsUpcoming, long offersOpen, long offersAccepted) {}
}
