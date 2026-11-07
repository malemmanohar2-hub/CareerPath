package com.campushire.service;

import com.campushire.dto.RecruiterDtos.CompanyResponse;
import com.campushire.dto.RecruiterDtos.DocumentResponse;
import com.campushire.dto.RecruiterDtos.RecruiterProfileResponse;
import com.campushire.dto.RecruiterDtos.UpdateCompanyRequest;
import com.campushire.dto.RecruiterDtos.UpdateRecruiterRequest;
import com.campushire.entity.Company;
import com.campushire.entity.CompanyVerification;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.CompanyVerificationRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.UserRepository;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class RecruiterService {

    static final long MAX_DOC_BYTES = 5L * 1024 * 1024;
    private static final int MAX_DOCUMENTS = 10;
    public static final Set<String> DOC_TYPES = Set.of("Company registration certificate", "GST / tax registration",
            "Incorporation document", "Employee ID card", "Authorisation letter", "Other");

    private final RecruiterProfileRepository recruiters;
    private final CompanyRepository companies;
    private final CompanyVerificationRepository documents;
    private final UserRepository users;
    private final FileStorageService storage;
    private final EmailService email;
    private final AuditService audit;

    public record DocFile(CompanyVerification document, byte[] data, String contentType) {}

    /** Every recruiter endpoint starts here: the recruiter (and their company) is derived from the login, never from the request. */
    public RecruiterProfile requireRecruiter(Long userId) {
        return recruiters.findByUserId(userId).orElseThrow(() -> ApiException.notFound("Recruiter profile not found."));
    }

    /** Guard for job posting / applicant access (Phase 6+): only recruiters of an APPROVED company. */
    public RecruiterProfile requireApprovedRecruiter(Long userId) {
        RecruiterProfile rp = requireRecruiter(userId);
        if (rp.getCompany().getVerificationStatus() != CompanyStatus.APPROVED) {
            throw ApiException.forbidden("Your company must be approved by the placement office before you can do this.");
        }
        return rp;
    }

    // ------------------------------------------------------------------ profile + company

    @Transactional(readOnly = true)
    public RecruiterProfileResponse me(Long userId) {
        RecruiterProfile rp = requireRecruiter(userId);
        return toResponse(rp, users.findById(userId).orElseThrow());
    }

    @Transactional
    public RecruiterProfileResponse updateMe(Long userId, UpdateRecruiterRequest r) {
        RecruiterProfile rp = requireRecruiter(userId);
        User u = users.findById(userId).orElseThrow();
        u.setFullName(r.fullName().trim());
        u.setPhone(ProfileService.blankToNull(r.phone()));
        rp.setDesignation(r.designation().trim());
        return toResponse(rp, u);
    }

    @Transactional
    public RecruiterProfileResponse updateCompany(Long userId, UpdateCompanyRequest r) {
        RecruiterProfile rp = requireRecruiter(userId);
        Company c = rp.getCompany();
        if (c.getVerificationStatus() == CompanyStatus.SUSPENDED) {
            throw ApiException.forbidden("A suspended company cannot be edited. Contact the placement office.");
        }
        c.setWebsite(r.website().trim());
        c.setIndustry(ProfileService.blankToNull(r.industry()));
        c.setSizeRange(ProfileService.blankToNull(r.sizeRange()));
        c.setHeadquarters(ProfileService.blankToNull(r.headquarters()));
        c.setDescription(ProfileService.blankToNull(r.description()));
        return toResponse(rp, users.findById(userId).orElseThrow());
    }

    /** A rejected company can be sent back for review after the recruiter has fixed the problems. */
    @Transactional
    public RecruiterProfileResponse resubmit(Long userId, String ip) {
        RecruiterProfile rp = requireRecruiter(userId);
        Company c = rp.getCompany();
        if (c.getVerificationStatus() != CompanyStatus.REJECTED) {
            throw ApiException.badRequest("Only a rejected company can be resubmitted.", null);
        }
        c.setVerificationStatus(CompanyStatus.PENDING);
        c.setReviewRemarks(null);
        audit.log(userId, "COMPANY_RESUBMITTED", "COMPANY", c.getId(), ip);
        notifyAdmins(c, "RESUBMITTED");
        return toResponse(rp, users.findById(userId).orElseThrow());
    }

    // ------------------------------------------------------------------ verification documents

    @Transactional(readOnly = true)
    public List<DocumentResponse> documents(Long userId) {
        Long companyId = requireRecruiter(userId).getCompany().getId();
        return documents.findByCompanyIdOrderBySubmittedAtDescIdDesc(companyId).stream().map(RecruiterService::toResponse).toList();
    }

    @Transactional
    public DocumentResponse addDocument(Long userId, String documentType, MultipartFile file) {
        RecruiterProfile rp = requireRecruiter(userId);
        Company company = rp.getCompany();
        if (documentType == null || !DOC_TYPES.contains(documentType)) {
            throw ApiException.badRequest("Choose a valid document type.", "documentType");
        }
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Please choose a file.", "file");
        }
        if (file.getSize() > MAX_DOC_BYTES) {
            throw ApiException.badRequest("Document must be 5 MB or smaller.", "file");
        }
        if (documents.countByCompanyId(company.getId()) >= MAX_DOCUMENTS) {
            throw ApiException.badRequest("You can upload at most " + MAX_DOCUMENTS + " documents.", "file");
        }
        byte[] data;
        try {
            data = file.getBytes();
        } catch (IOException e) {
            throw ApiException.badRequest("Could not read the uploaded file.", "file");
        }
        String ext = detectDocumentExtension(data);
        if (ext == null) {
            throw ApiException.badRequest("Only PDF, PNG or JPEG documents are accepted.", "file");
        }
        String key = storage.store("company-docs/" + company.getId(), data, ext);
        try {
            CompanyVerification d = new CompanyVerification();
            d.setCompanyId(company.getId());
            d.setSubmittedBy(userId);
            d.setDocumentType(documentType);
            d.setDocumentPath(key);
            d.setOriginalFilename(displayName(file.getOriginalFilename(), ext));
            CompanyVerification saved = documents.saveAndFlush(d);
            audit.log(userId, "COMPANY_DOCUMENT_UPLOADED", "COMPANY", company.getId(), null);
            if (company.getVerificationStatus() == CompanyStatus.PENDING) {
                notifyAdmins(company, "DOCUMENT_" + saved.getId());
            }
            return toResponse(saved);
        } catch (RuntimeException e) {
            storage.deleteQuietly(key);
            throw e;
        }
    }

    @Transactional
    public void deleteDocument(Long userId, Long documentId) {
        Long companyId = requireRecruiter(userId).getCompany().getId();
        CompanyVerification d = documents.findByIdAndCompanyId(documentId, companyId)
                .orElseThrow(() -> ApiException.notFound("Document not found."));
        if (!"PENDING".equals(d.getStatus())) {
            throw ApiException.badRequest("Reviewed documents cannot be deleted.", null);
        }
        documents.delete(d);
        storage.deleteQuietly(d.getDocumentPath());
    }

    @Transactional(readOnly = true)
    public DocFile download(Long userId, Long documentId) {
        Long companyId = requireRecruiter(userId).getCompany().getId();
        CompanyVerification d = documents.findByIdAndCompanyId(documentId, companyId)
                .orElseThrow(() -> ApiException.notFound("Document not found."));
        byte[] data = storage.read(d.getDocumentPath());
        return new DocFile(d, data, contentTypeFor(d.getDocumentPath()));
    }

    // ------------------------------------------------------------------ helpers

    static String detectDocumentExtension(byte[] d) {
        if (d.length >= 5 && d[0] == '%' && d[1] == 'P' && d[2] == 'D' && d[3] == 'F' && d[4] == '-') return "pdf";
        String image = ProfileService.detectImageExtension(d);
        return "png".equals(image) ? "png" : "jpg".equals(image) ? "jpg" : null;
    }

    /** Display-only name: path parts and odd characters removed, extension taken from the detected file type. */
    static String displayName(String original, String ext) {
        String name = original == null ? "document" : original.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("\\.[A-Za-z0-9]{1,5}$", "")
                .replaceAll("[^A-Za-z0-9._ -]", "_").trim();
        if (name.isEmpty()) {
            name = "document";
        }
        return (name.length() > 100 ? name.substring(0, 100) : name) + "." + ext;
    }

    public static String contentTypeFor(String key) {
        return key.endsWith(".pdf") ? "application/pdf" : key.endsWith(".png") ? "image/png" : "image/jpeg";
    }

    /** Tells every active placement officer that a company needs review. */
    private void notifyAdmins(Company company, String event) {
        for (User admin : users.findByRole_NameAndStatus(RoleName.ADMIN, UserStatus.ACTIVE)) {
            email.queue(admin, "COMPANY_REVIEW_NEEDED", "CampusHire: " + company.getName() + " is waiting for verification",
                    "Dear " + admin.getFullName() + ",\n\nThe company \"" + company.getName()
                            + "\" is waiting for verification. Open Recruiter Verification in CampusHire to review it.\n\n"
                            + "Regards,\nCampusHire", "review:" + company.getId() + ":" + event);
        }
    }

    private RecruiterProfileResponse toResponse(RecruiterProfile rp, User u) {
        Company c = rp.getCompany();
        List<String> steps = new ArrayList<>();
        if (!u.isEmailVerified()) steps.add("Verify your email address");
        if (c.getVerificationStatus() == CompanyStatus.PENDING && documents.countByCompanyId(c.getId()) == 0) {
            steps.add("Upload at least one company verification document");
        }
        if (c.getVerificationStatus() == CompanyStatus.PENDING) steps.add("Wait for the placement office to approve your company");
        if (c.getVerificationStatus() == CompanyStatus.REJECTED) steps.add("Fix the issues noted in the review, then resubmit your company");
        if (c.getDescription() == null || c.getIndustry() == null) steps.add("Complete your company profile (industry and description)");
        return new RecruiterProfileResponse(rp.getId(), u.getFullName(), u.getEmail(), u.getPhone(), rp.getDesignation(),
                u.isEmailVerified(), toResponse(c), c.getVerificationStatus() == CompanyStatus.APPROVED, steps);
    }

    private static CompanyResponse toResponse(Company c) {
        return new CompanyResponse(c.getId(), c.getName(), c.getWebsite(), c.getEmailDomain(), c.getIndustry(),
                c.getSizeRange(), c.getHeadquarters(), c.getDescription(), c.getVerificationStatus(),
                c.getReviewRemarks(), c.getReviewedAt());
    }

    private static DocumentResponse toResponse(CompanyVerification d) {
        return new DocumentResponse(d.getId(), d.getDocumentType(), d.getOriginalFilename(), d.getStatus(),
                d.getReviewRemarks(), d.getSubmittedAt());
    }
}
