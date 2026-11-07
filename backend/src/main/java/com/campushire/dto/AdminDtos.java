package com.campushire.dto;

import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.UserStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Shapes for the placement-office (admin) module. */
public final class AdminDtos {

    private AdminDtos() {}

    public record PageResponse<T>(List<T> items, int page, int size, long totalElements, int totalPages) {
        public static <T> PageResponse<T> of(org.springframework.data.domain.Page<T> p) {
            return new PageResponse<>(p.getContent(), p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages());
        }
    }

    public record DashboardResponse(
            long studentsTotal, long studentsVerified, long studentsUnverified, long studentsPlaced,
            long recruitersTotal, long companiesPending, long companiesApproved, long companiesRejected,
            long companiesSuspended, long suspendedAccounts) {}

    public record StudentRow(Long profileId, Long userId, String fullName, String email, String rollNumber,
                             String collegeName, String department, Integer graduationYear, BigDecimal cgpa,
                             String enrollmentStatus, String placementStatus, int profileCompletion,
                             UserStatus accountStatus, Instant registeredAt) {}

    public record RecruiterRow(Long recruiterId, Long userId, String fullName, String email, String phone,
                               String designation, Long companyId, String companyName, String companyWebsite,
                               String companyEmailDomain, CompanyStatus companyStatus, UserStatus accountStatus,
                               boolean emailVerified, Instant registeredAt) {}

    public record CompanyRow(Long id, String name, String website, String emailDomain, String industry,
                             CompanyStatus status, String reviewRemarks, Instant reviewedAt, long recruiters,
                             long documents, Instant registeredAt) {}

    public record DocumentRow(Long id, String documentType, String originalFilename, String status,
                              String reviewRemarks, Instant submittedAt) {}

    /** decision: VERIFY or REJECT. Rejecting requires a reason the student will see. */
    public record EnrollmentDecision(
            @NotBlank @Pattern(regexp = "VERIFY|REJECT", message = "must be VERIFY or REJECT") String decision,
            @Size(max = 255) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >") String remarks) {}

    /** decision: APPROVE or REJECT. */
    public record ApprovalDecision(
            @NotBlank @Pattern(regexp = "APPROVE|REJECT", message = "must be APPROVE or REJECT") String decision,
            @Size(max = 500) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >") String remarks) {}

    /** status: APPROVED, REJECTED or SUSPENDED. */
    public record CompanyStatusChange(
            @NotBlank @Pattern(regexp = "APPROVED|REJECTED|SUSPENDED", message = "invalid status") String status,
            @Size(max = 500) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >") String remarks) {}

    /** status: ACTIVE or SUSPENDED. */
    public record AccountStatusChange(
            @NotBlank @Pattern(regexp = "ACTIVE|SUSPENDED", message = "must be ACTIVE or SUSPENDED") String status,
            @Size(max = 255) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >") String reason) {}
}
