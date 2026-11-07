package com.campushire.dto;

import com.campushire.entity.enums.ApplicationStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class ApplicationDtos {

    private ApplicationDtos() {}

    public record ApplyRequest(@NotNull Long jobId) {}

    public record StatusChangeRequest(
            @NotNull ApplicationStatus status,
            @Size(max = 500) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >") String remarks) {}

    /** Raw row from the recruiter's applications query (no computed fields). */
    public record RecruiterAppProjection(Long applicationId, Long jobId, String jobTitle, String studentName, String studentEmail,
                                         String department, java.math.BigDecimal cgpa, Integer graduationYear,
                                         ApplicationStatus status, Instant appliedAt, int resumeVersion) {}

    /** One row of the recruiter's applicant list, with the status moves the recruiter may make right now. */
    public record RecruiterApplicationRow(Long applicationId, Long jobId, String jobTitle, String studentName, String studentEmail,
                                          String department, java.math.BigDecimal cgpa, Integer graduationYear,
                                          ApplicationStatus status, Instant appliedAt, int resumeVersion,
                                          List<ApplicationStatus> allowedActions, Integer matchScore) {}

    public record HistoryEntry(String fromStatus, String toStatus, String remarks, String changedByRole, Instant changedAt) {}

    /**
     * recruiterFeedback is shown to the student. internalNotes is only ever filled for recruiter/admin viewers.
     * allowedActions lists the status changes the VIEWER may make (a UI hint; the server enforces the rules).
     */
    public record ApplicationResponse(
            Long id, Long jobId, String jobTitle, String companyName, ApplicationStatus status, int resumeVersion,
            Instant appliedAt, Instant updatedAt, String recruiterFeedback, String internalNotes,
            List<HistoryEntry> history, List<ApplicationStatus> allowedActions, boolean hasOffer) {}
}
