package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.dto.AdvancedDtos.CertificateView;
import com.campushire.dto.AdvancedDtos.PublicVerification;
import com.campushire.dto.OfferDtos.OfferView;
import com.campushire.entity.Application;
import com.campushire.entity.Offer;
import com.campushire.entity.PlacementCredential;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.OfferStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.OfferRepository;
import com.campushire.repository.PlacementCredentialRepository;
import com.campushire.repository.StudentProfileRepository;
import java.security.SecureRandom;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Verified placement certificates. A student can turn one of their own ACCEPTED offers into a credential whose random code
 * goes into a public verification link. The code is the only secret-free handle: it is 24 random URL-safe characters (about
 * 143 bits), checked against a strict pattern before the database is ever asked, and the public view carries no package,
 * email, phone or id.
 */
@Service
@RequiredArgsConstructor
public class CredentialService {

    static final int CODE_LENGTH = 24;
    static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    /** The only shape a code can have. Anything else is refused before any database lookup. */
    static final Pattern CODE_PATTERN = Pattern.compile("^[A-Za-z0-9]{" + CODE_LENGTH + "}$");
    public static final String NOT_VERIFIED_MESSAGE = "This certificate could not be verified.";

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_CODE_ATTEMPTS = 5;

    private final ProfileService profileService;
    private final StudentProfileRepository students;
    private final OfferRepository offers;
    private final ApplicationRepository applications;
    private final PlacementCredentialRepository credentials;
    private final AuditService audit;
    private final AppProperties props;
    private final PlatformTransactionManager txManager;

    // ------------------------------------------------------------------ student

    /** The student's own ACCEPTED offer only. Safe to repeat: the same credential comes back every time. */
    public CertificateView issue(Long userId, Long offerId) {
        StudentProfile student = profileService.requireStudent(userId);
        Offer offer = offers.findById(offerId).orElseThrow(() -> ApiException.notFound("Offer not found."));
        Application app = applications.findById(offer.getApplicationId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        if (!app.getStudentId().equals(student.getId()) || offer.getStatus() == OfferStatus.DRAFT) {
            throw ApiException.notFound("Offer not found."); // someone else's offer, or a draft the student may not know about
        }
        if (offer.getStatus() != OfferStatus.ACCEPTED) {
            throw ApiException.conflict("Only an accepted offer can be certified", null);
        }
        TransactionTemplate tx = new TransactionTemplate(txManager);
        PlacementCredential credential;
        try {
            credential = tx.execute(s -> credentials.findByOfferId(offerId).orElseGet(() -> create(userId, student, offer)));
        } catch (DataIntegrityViolationException raceLost) {
            // a double click: another request created it between our check and our insert
            credential = tx.execute(s -> credentials.findByOfferId(offerId).orElseThrow(() -> raceLost));
        }
        return ownView(credential, student);
    }

    /** The student's existing certificates for their accepted offers. Never creates anything. */
    public List<CertificateView> list(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<PlacementCredential> mine = credentials.findByStudentIdOrderByIssuedAtDescIdDesc(student.getId());
        if (mine.isEmpty()) {
            return List.of();
        }
        return mine.stream().map(c -> offers.viewById(c.getOfferId()).filter(v -> v.status() == OfferStatus.ACCEPTED)
                        .map(v -> view(c, student, v, true)))
                .flatMap(Optional::stream).toList();
    }

    // ------------------------------------------------------------------ public

    /**
     * Anyone with a code. A malformed code, an unknown code and a code whose offer is no longer accepted all give the same
     * 404, and a malformed code is refused before the database is touched.
     */
    public PublicVerification verify(String code) {
        if (code == null || !CODE_PATTERN.matcher(code).matches()) {
            throw notVerified();
        }
        PlacementCredential c = credentials.findByCode(code).orElseThrow(CredentialService::notVerified);
        OfferView offer = offers.viewById(c.getOfferId()).filter(v -> v.status() == OfferStatus.ACCEPTED)
                .orElseThrow(CredentialService::notVerified);
        StudentProfile student = students.findById(c.getStudentId()).orElseThrow(CredentialService::notVerified);
        return new PublicVerification(true, offer.studentName(), student.getCollegeName(), student.getDepartment(),
                offer.companyName(), offer.designation(), c.getIssuedAt());
    }

    // ------------------------------------------------------------------ internals

    private PlacementCredential create(Long userId, StudentProfile student, Offer offer) {
        PlacementCredential c = new PlacementCredential();
        c.setOfferId(offer.getId());
        c.setStudentId(student.getId());
        c.setCode(newCode());
        c = credentials.saveAndFlush(c);
        audit.log(userId, "CERTIFICATE_ISSUED", "PLACEMENT_CREDENTIAL", c.getId(), null);
        return c;
    }

    /** 24 characters from a CSPRNG; a clash with an existing code (astronomically unlikely) just draws again. */
    String newCode() {
        for (int attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
            String code = randomCode();
            if (!credentials.existsByCode(code)) {
                return code;
            }
        }
        throw new IllegalStateException("Could not generate a unique credential code");
    }

    static String randomCode() {
        StringBuilder b = new StringBuilder(CODE_LENGTH);
        for (int i = 0; i < CODE_LENGTH; i++) {
            b.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length()))); // nextInt(bound) is unbiased
        }
        return b.toString();
    }

    private CertificateView ownView(PlacementCredential c, StudentProfile student) {
        OfferView v = offers.viewById(c.getOfferId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        return view(c, student, v, true);
    }

    private CertificateView view(PlacementCredential c, StudentProfile student, OfferView o, boolean withPackage) {
        String base = props.frontendUrl() == null ? "" : props.frontendUrl().replaceAll("/+$", "");
        return new CertificateView(c.getCode(), o.studentName(), student.getCollegeName(), student.getDepartment(), o.companyName(),
                o.designation(), withPackage ? o.packageLpa() : null, o.joiningDate(), c.getIssuedAt(), base + "/verify/" + c.getCode());
    }

    private static ApiException notVerified() {
        return ApiException.notFound(NOT_VERIFIED_MESSAGE);
    }
}
