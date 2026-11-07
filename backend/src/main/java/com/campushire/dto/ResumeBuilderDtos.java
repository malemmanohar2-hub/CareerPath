package com.campushire.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

/**
 * The resume builder. {@link ResumeDraft} is validated and cleaned by {@code ResumeDraftSanitizer} (limits, http(s) links, no control
 * characters or angle brackets) rather than by annotations, because the rules reach into nested lists.
 */
public final class ResumeBuilderDtos {

    private ResumeBuilderDtos() {}

    public record Link(String label, String url) {}

    public record Personal(String fullName, String headline, String email, String phone, String location, List<Link> links) {}

    public record Education(String institution, String degree, String field, String startYear, String endYear, String grade) {}

    public record SkillGroup(String category, List<String> items) {}

    public record ProjectEntry(String name, String tech, String link, List<String> bullets) {}

    public record ExperienceEntry(String company, String role, String start, String end, List<String> bullets) {}

    public record CertificationEntry(String name, String issuer, String year) {}

    public record ResumeDraft(String template, Personal personal, String summary, List<Education> education, List<SkillGroup> skills,
                              List<ProjectEntry> projects, List<ExperienceEntry> experience, List<CertificationEntry> certifications,
                              List<String> achievements) {}

    public record DraftResponse(ResumeDraft draft, boolean saved, Instant updatedAt) {}

    public record SaveResponse(boolean saved, Instant updatedAt) {}

    public record ImproveRequest(
            @NotBlank @Pattern(regexp = "summary|bullet|project|experience", message = "kind must be summary, bullet, project or experience") String kind,
            @NotBlank @Size(min = 1, max = 1200, message = "must be 1 to 1200 characters") String text,
            @Size(max = 200) String context,
            Long jobId) {}

    public record ImproveResponse(String mode, List<String> suggestions) {}

    public record ReviewRequest(Long jobId) {}

    public record ReviewCheck(String id, boolean ok, String message) {}

    public record Keywords(List<String> found, List<String> missing) {}

    public record ReviewResponse(int score, String grade, List<ReviewCheck> checks, Keywords keywords, List<String> tips,
                                 String mode, String aiSummary) {}
}
