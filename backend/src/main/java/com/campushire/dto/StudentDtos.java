package com.campushire.dto;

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
import java.time.LocalDate;
import java.util.List;

/** Request/response shapes for the student module. Responses never expose internal paths or other users' data. */
public final class StudentDtos {

    private StudentDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";
    private static final String URL = "^$|^https?://[^\\s<>]+$";
    private static final String URL_MSG = "must be a link starting with http:// or https://";

    // ------------------------------------------------------------------ profile

    public record ProfileResponse(
            Long id, String fullName, String email, String phone, String address, String summary,
            String achievements, String githubUrl, String linkedinUrl, boolean hasPhoto,
            String collegeName, String university, String department, String rollNumber, Integer academicYear,
            Integer graduationYear, BigDecimal cgpa, int activeBacklogs, int backlogHistory,
            String enrollmentStatus, String enrollmentRemarks, String placementStatus, int profileCompletion,
            List<String> completionMissing) {}

    public record UpdateProfileRequest(
            @NotBlank @Size(min = 2, max = 120) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String fullName,
            @Pattern(regexp = "^$|^[+]?[0-9 ()-]{7,20}$", message = "must be a valid phone number") String phone,
            @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String address,
            @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String university,
            @NotBlank @Size(max = 100) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String department,
            @NotNull @Min(1) @Max(6) Integer academicYear,
            @Min(2000) @Max(2100) Integer graduationYear,
            @DecimalMin("0.0") @DecimalMax("10.0") BigDecimal cgpa,
            @NotNull @Min(0) @Max(50) Integer activeBacklogs,
            @NotNull @Min(0) @Max(100) Integer backlogHistory,
            @Size(max = 255) @Pattern(regexp = URL, message = URL_MSG) String githubUrl,
            @Size(max = 255) @Pattern(regexp = URL, message = URL_MSG) String linkedinUrl,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String summary,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String achievements) {}

    // ------------------------------------------------------------------ academic history

    public record AcademicRecordRequest(
            @NotBlank @Pattern(regexp = "TENTH|TWELFTH|DIPLOMA|UNDERGRADUATE|POSTGRADUATE|SEMESTER",
                    message = "invalid level") String level,
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String institution,
            @Size(max = 100) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String board,
            @Min(1) @Max(12) Integer semester,
            @NotNull @DecimalMin("0.0") @DecimalMax("100.0") BigDecimal score,
            @NotBlank @Pattern(regexp = "PERCENTAGE|CGPA10|CGPA4", message = "invalid scale") String scoreScale,
            @Min(1990) @Max(2100) Integer yearOfPass) {}

    public record AcademicRecordResponse(Long id, String level, String institution, String board, Integer semester,
                                         BigDecimal score, String scoreScale, Integer yearOfPass) {}

    // ------------------------------------------------------------------ projects

    public record ProjectRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String title,
            @NotBlank @Size(max = 3000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description,
            @NotBlank @Size(max = 500) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String techStack,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String contribution,
            @Size(max = 255) @Pattern(regexp = URL, message = URL_MSG) String githubUrl,
            @Size(max = 255) @Pattern(regexp = URL, message = URL_MSG) String liveUrl,
            LocalDate startDate, LocalDate endDate) {}

    public record ProjectResponse(Long id, String title, String description, String techStack, String contribution,
                                  String githubUrl, String liveUrl, LocalDate startDate, LocalDate endDate) {}

    // ------------------------------------------------------------------ certifications / internships

    public record CertificationRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String name,
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String issuer,
            LocalDate issueDate, LocalDate expiryDate,
            @Size(max = 255) @Pattern(regexp = URL, message = URL_MSG) String credentialUrl) {}

    public record CertificationResponse(Long id, String name, String issuer, LocalDate issueDate,
                                        LocalDate expiryDate, String credentialUrl) {}

    public record InternshipRequest(
            @NotBlank @Size(max = 150) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String companyName,
            @NotBlank @Size(max = 120) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String roleTitle,
            @Size(max = 3000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String description,
            LocalDate startDate, LocalDate endDate, boolean workExperience) {}

    public record InternshipResponse(Long id, String companyName, String roleTitle, String description,
                                     LocalDate startDate, LocalDate endDate, boolean workExperience) {}

    // ------------------------------------------------------------------ skills

    public record SkillItem(
            @NotBlank @Size(max = 80) @Pattern(regexp = "^[^<>]*$", message = NO_HTML_MSG) String name,
            @NotBlank @Pattern(regexp = "BEGINNER|INTERMEDIATE|ADVANCED", message = "invalid proficiency") String proficiency) {}

    public record SkillsRequest(@NotNull @Size(max = 30, message = "at most 30 skills") List<@Valid SkillItem> skills) {}

    /** Also used by the catalogue search (proficiency is null there). */
    public record SkillResponse(Integer skillId, String name, String category, String proficiency) {}

    // ------------------------------------------------------------------ resumes

    public record ResumeResponse(Long id, int versionNo, String label, String originalFilename, long sizeBytes,
                                 boolean active, Instant uploadedAt, boolean textExtracted) {}

    public record ResumeSuggestion(String code, String severity, String message) {}

    /** jobFit is only present (and only serialised) when the caller asked for a fit against a job. */
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    public record ResumeAnalysis(Long resumeId, int wordCount, List<String> sectionsFound,
                                 List<String> matchedSkills, List<String> missingSkills,
                                 List<ResumeSuggestion> suggestions, AdvancedDtos.JobFit jobFit) {

        public ResumeAnalysis(Long resumeId, int wordCount, List<String> sectionsFound, List<String> matchedSkills,
                              List<String> missingSkills, List<ResumeSuggestion> suggestions) {
            this(resumeId, wordCount, sectionsFound, matchedSkills, missingSkills, suggestions, null);
        }

        public ResumeAnalysis withJobFit(AdvancedDtos.JobFit fit) {
            return new ResumeAnalysis(resumeId, wordCount, sectionsFound, matchedSkills, missingSkills, suggestions, fit);
        }
    }

    // ------------------------------------------------------------------ dashboard

    public record DashboardResponse(String fullName, String department, String collegeName, String enrollmentStatus,
                                    String enrollmentRemarks, String placementStatus, int profileCompletion,
                                    List<String> completionMissing,
                                    long skills, long projects, long resumes, long certifications, long internships) {}

    public record ChangePasswordRequest(
            @NotBlank @Size(max = 128) String currentPassword,
            @NotBlank @com.campushire.validation.StrongPassword String newPassword,
            @NotBlank String confirmPassword) {}
}
