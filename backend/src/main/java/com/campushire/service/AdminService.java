package com.campushire.service;

import com.campushire.dto.AdminDtos.AccountStatusChange;
import com.campushire.dto.AdminDtos.ApprovalDecision;
import com.campushire.dto.AdminDtos.CompanyRow;
import com.campushire.dto.AdminDtos.CompanyStatusChange;
import com.campushire.dto.AdminDtos.DashboardResponse;
import com.campushire.dto.AdminDtos.DocumentRow;
import com.campushire.dto.AdminDtos.EnrollmentDecision;
import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.AdminDtos.RecruiterRow;
import com.campushire.dto.AdminDtos.StudentRow;
import com.campushire.entity.Company;
import com.campushire.entity.CompanyVerification;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.AdminQueryRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.CompanyVerificationRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.RefreshTokenRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Placement-office operations. Controllers restrict these to ADMIN; every action is also written to the audit log
 * and, where the affected person needs to know, they are e-mailed (asynchronously, de-duplicated).
 */
@Service
@RequiredArgsConstructor
public class AdminService {

    private final AdminQueryRepository queries;
    private final StudentProfileRepository students;
    private final RecruiterProfileRepository recruiters;
    private final CompanyRepository companies;
    private final CompanyVerificationRepository documents;
    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final FileStorageService storage;
    private final EmailService email;
    private final AuditService audit;

    public record DocumentFile(CompanyVerification document, byte[] data) {}

    // ------------------------------------------------------------------ dashboard

    @Transactional(readOnly = true)
    public DashboardResponse dashboard() {
        return new DashboardResponse(
                queries.countStudents(), queries.countByEnrollment("VERIFIED"), queries.countByEnrollment("UNVERIFIED"),
                queries.countPlaced(), queries.countRecruiters(),
                queries.countCompaniesByStatus(CompanyStatus.PENDING), queries.countCompaniesByStatus(CompanyStatus.APPROVED),
                queries.countCompaniesByStatus(CompanyStatus.REJECTED), queries.countCompaniesByStatus(CompanyStatus.SUSPENDED),
                users.countByStatus(UserStatus.SUSPENDED));
    }

    // ------------------------------------------------------------------ students

    @Transactional(readOnly = true)
    public PageResponse<StudentRow> students(String q, String enrollment, String accountStatus, int page, int size) {
        return PageResponse.of(queries.searchStudents(like(q), enumOrNull(enrollment, "VERIFIED", "UNVERIFIED", "REJECTED"),
                parseUserStatus(accountStatus), pageable(page, size)));
    }

    @Transactional
    public void reviewEnrollment(Long adminId, Long profileId, EnrollmentDecision d, String ip) {
        StudentProfile p = students.findById(profileId).orElseThrow(() -> ApiException.notFound("Student not found."));
        boolean verify = "VERIFY".equals(d.decision());
        String remarks = ProfileService.blankToNull(d.remarks());
        if (!verify && remarks == null) {
            throw ApiException.badRequest("Please give a reason; the student will see it.", "remarks");
        }
        p.setEnrollmentStatus(verify ? "VERIFIED" : "REJECTED");
        p.setEnrollmentRemarks(verify ? null : remarks);
        p.setEnrollmentReviewedAt(Instant.now());
        audit.log(adminId, verify ? "ENROLLMENT_VERIFIED" : "ENROLLMENT_REJECTED", "STUDENT_PROFILE", p.getId(), ip);

        User student = users.findById(p.getUser().getId()).orElseThrow();
        String key = "enrollment:" + p.getId() + ":" + p.getEnrollmentReviewedAt().toEpochMilli();
        email.queue(student, verify ? "ENROLLMENT_VERIFIED" : "ENROLLMENT_REJECTED",
                verify ? "Your enrolment has been verified" : "Your enrolment could not be verified",
                "Dear " + student.getFullName() + ",\n\n"
                        + (verify
                        ? "The placement office has verified your enrolment. You can now apply for eligible jobs once they open.\n\n"
                        : "The placement office could not verify your enrolment.\nReason: " + remarks
                        + "\n\nPlease correct your details or contact the placement office.\n\n")
                        + "Regards,\nCampusHire Placement Team", key);
    }

    // ------------------------------------------------------------------ accounts (suspend / reactivate)

    /** Suspends or reactivates any non-admin-self account. Suspension also ends every active session. */
    @Transactional
    public void changeAccountStatus(Long adminId, Long userId, AccountStatusChange change, String ip) {
        User target = users.findById(userId).orElseThrow(() -> ApiException.notFound("User not found."));
        if (target.getId().equals(adminId)) {
            throw ApiException.badRequest("You cannot change the status of your own account.", null);
        }
        UserStatus wanted = UserStatus.valueOf(change.status());
        if (wanted == UserStatus.SUSPENDED) {
            if (target.getStatus() != UserStatus.ACTIVE) {
                throw ApiException.badRequest("Only active accounts can be suspended.", null);
            }
            if (target.getRole().getName() == RoleName.ADMIN
                    && users.countByRole_NameAndStatus(RoleName.ADMIN, UserStatus.ACTIVE) <= 1) {
                throw ApiException.badRequest("The last active administrator cannot be suspended.", null);
            }
            target.setStatus(UserStatus.SUSPENDED);
            refreshTokens.revokeAllForUser(target.getId(), Instant.now());
            audit.log(adminId, "ACCOUNT_SUSPENDED", "USER", target.getId(), ip);
        } else {
            if (target.getStatus() != UserStatus.SUSPENDED) {
                throw ApiException.badRequest("Only suspended accounts can be reactivated.", null);
            }
            target.setStatus(UserStatus.ACTIVE);
            audit.log(adminId, "ACCOUNT_REACTIVATED", "USER", target.getId(), ip);
        }
    }

    // ------------------------------------------------------------------ recruiters & companies

    @Transactional(readOnly = true)
    public PageResponse<RecruiterRow> recruiters(String q, String companyStatus, int page, int size) {
        return PageResponse.of(queries.searchRecruiters(like(q), parseCompanyStatus(companyStatus), pageable(page, size)));
    }

    @Transactional(readOnly = true)
    public PageResponse<CompanyRow> companies(String q, String status, int page, int size) {
        return PageResponse.of(queries.searchCompanies(like(q), parseCompanyStatus(status), pageable(page, size)));
    }

    /** PATCH /admin/recruiters/{id}/approval: the decision applies to the recruiter's company. */
    @Transactional
    public void decideRecruiter(Long adminId, Long recruiterId, ApprovalDecision d, String ip) {
        RecruiterProfile rp = recruiters.findById(recruiterId).orElseThrow(() -> ApiException.notFound("Recruiter not found."));
        boolean approve = "APPROVE".equals(d.decision());
        applyCompanyStatus(adminId, rp.getCompany(), approve ? CompanyStatus.APPROVED : CompanyStatus.REJECTED, d.remarks(), ip);
    }

    @Transactional
    public void changeCompanyStatus(Long adminId, Long companyId, CompanyStatusChange c, String ip) {
        Company company = companies.findById(companyId).orElseThrow(() -> ApiException.notFound("Company not found."));
        applyCompanyStatus(adminId, company, CompanyStatus.valueOf(c.status()), c.remarks(), ip);
    }

    private void applyCompanyStatus(Long adminId, Company company, CompanyStatus status, String rawRemarks, String ip) {
        String remarks = ProfileService.blankToNull(rawRemarks);
        if (status != CompanyStatus.APPROVED && remarks == null) {
            throw ApiException.badRequest("Please give a reason; the recruiter will see it.", "remarks");
        }
        if (company.getVerificationStatus() == status) {
            throw ApiException.conflict("The company is already " + status.name().toLowerCase(Locale.ROOT) + ".", null);
        }
        // capture plain ids now: the bulk update below clears the persistence context
        List<Long> teamUserIds = recruiters.findByCompanyId(company.getId()).stream().map(r -> r.getUser().getId()).toList();
        if (status == CompanyStatus.APPROVED && teamUserIds.stream()
                .noneMatch(id -> users.findById(id).map(User::isEmailVerified).orElse(false))) {
            throw ApiException.badRequest("No recruiter of this company has verified an email address yet.", null);
        }
        Long companyId = company.getId();
        String companyName = company.getName();

        Instant now = Instant.now();
        company.setVerificationStatus(status);
        company.setReviewRemarks(status == CompanyStatus.APPROVED ? null : remarks);
        company.setReviewedBy(adminId);
        company.setReviewedAt(now);
        // flushAutomatically writes the company changes above before the bulk update runs
        documents.reviewPending(companyId, status == CompanyStatus.APPROVED ? "APPROVED" : "REJECTED", adminId, remarks, now);
        audit.log(adminId, "COMPANY_" + status.name(), "COMPANY", companyId, ip);

        String verb = switch (status) {
            case APPROVED -> "approved";
            case REJECTED -> "not approved";
            default -> "suspended";
        };
        for (Long recruiterUserId : teamUserIds) {
            User recruiter = users.findById(recruiterUserId).orElse(null);
            if (recruiter == null) {
                continue;
            }
            email.queue(recruiter, "COMPANY_" + status.name(), "CampusHire: " + companyName + " has been " + verb,
                    "Dear " + recruiter.getFullName() + ",\n\n"
                            + "Your company \"" + companyName + "\" has been " + verb + " by the placement office."
                            + (status == CompanyStatus.APPROVED
                            ? "\nYou can now post jobs and review applicants on CampusHire.\n\n"
                            : "\nReason: " + remarks + "\n\n")
                            + "Regards,\nCampusHire Placement Team",
                    "company:" + companyId + ":" + status.name() + ":" + now.toEpochMilli());
        }
    }

    // ------------------------------------------------------------------ verification documents

    @Transactional(readOnly = true)
    public List<DocumentRow> documents(Long companyId) {
        companies.findById(companyId).orElseThrow(() -> ApiException.notFound("Company not found."));
        return documents.findByCompanyIdOrderBySubmittedAtDescIdDesc(companyId).stream()
                .map(d -> new DocumentRow(d.getId(), d.getDocumentType(), d.getOriginalFilename(), d.getStatus(),
                        d.getReviewRemarks(), d.getSubmittedAt())).toList();
    }

    @Transactional(readOnly = true)
    public DocumentFile document(Long companyId, Long documentId) {
        CompanyVerification d = documents.findByIdAndCompanyId(documentId, companyId)
                .orElseThrow(() -> ApiException.notFound("Document not found."));
        return new DocumentFile(d, storage.read(d.getDocumentPath()));
    }

    // ------------------------------------------------------------------ helpers

    private static Pageable pageable(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
    }

    /** Builds a safe LIKE pattern. Wildcard characters typed by the user are escaped by lower-casing and stripping them. */
    private static String like(String q) {
        if (q == null || q.isBlank()) {
            return null;
        }
        return "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
    }

    private static String enumOrNull(String value, String... allowed) {
        if (value == null || value.isBlank()) {
            return null;
        }
        for (String a : allowed) {
            if (a.equalsIgnoreCase(value)) {
                return a;
            }
        }
        throw ApiException.badRequest("Invalid filter value: " + value, "status");
    }

    private static UserStatus parseUserStatus(String v) {
        String s = enumOrNull(v, "PENDING_VERIFICATION", "ACTIVE", "SUSPENDED", "DELETED");
        return s == null ? null : UserStatus.valueOf(s);
    }

    private static CompanyStatus parseCompanyStatus(String v) {
        String s = enumOrNull(v, "PENDING", "APPROVED", "REJECTED", "SUSPENDED");
        return s == null ? null : CompanyStatus.valueOf(s);
    }
}
