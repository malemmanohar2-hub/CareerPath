package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.OfferDtos.CreateRequest;
import com.campushire.dto.OfferDtos.OfferView;
import com.campushire.dto.OfferDtos.UpdateRequest;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Job;
import com.campushire.entity.Offer;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.OfferStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.OfferRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.util.SimplePdf;
import com.campushire.util.TimeFormat;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Job offers. A company makes an offer to a candidate who has been Selected; it stays a private draft until published;
 * the student then accepts or declines (which moves the application to Offer accepted / declined and, on acceptance,
 * marks the student placed). Every change is audited and notifies the people concerned.
 */
@Service
@RequiredArgsConstructor
public class OfferService {

    private static final Set<OfferStatus> EDITABLE = EnumSet.of(OfferStatus.DRAFT, OfferStatus.WITHDRAWN, OfferStatus.EXPIRED);

    /** Zone used only to display times in emails and notifications. */
    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone;

    private final RecruiterService recruiterService;
    private final ProfileService profileService;
    private final ApplicationService applicationService;
    private final OfferRepository offers;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final RecruiterProfileRepository recruiters;
    private final UserRepository users;
    private final EmailService email;
    private final AuditService audit;

    private record Ctx(Offer offer, Application application, Job job, Company company) {}

    // ------------------------------------------------------------------ recruiter

    @Transactional
    public OfferView create(Long userId, CreateRequest r) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        Application a = applications.findById(r.applicationId()).orElseThrow(() -> ApiException.notFound("Application not found."));
        Job job = jobs.findById(a.getJobId()).orElseThrow(() -> ApiException.notFound("Application not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Application not found.");
        }
        if (a.getStatus() != ApplicationStatus.SELECTED) {
            throw ApiException.conflict("Offers can only be made to candidates who have been selected.", "applicationId");
        }
        if (offers.existsByApplicationId(a.getId())) {
            throw ApiException.conflict("This candidate already has an offer. Edit that offer instead.", "applicationId");
        }
        validate(r.joiningDate(), r.validUntil());

        Offer o = new Offer();
        o.setApplicationId(a.getId());
        fill(o, r.packageLpa(), r.designation(), r.joiningDate(), r.location(), r.terms(), r.validUntil());
        o.setCreatedBy(userId);
        offers.saveAndFlush(o);
        audit.log(userId, "OFFER_CREATED", "OFFER", o.getId(), null);
        if (r.publish()) {
            doPublish(userId, o, a, job, rp.getCompany());
        }
        return recruiterView(o.getId());
    }

    /** Editing is allowed on drafts, and on withdrawn or expired offers (which makes them drafts again so they can be re-issued). */
    @Transactional
    public OfferView update(Long userId, Long id, UpdateRequest r) {
        Ctx c = forCompany(userId, id, true);
        Offer o = c.offer();
        if (!EDITABLE.contains(o.getStatus())) {
            throw ApiException.conflict("A published or answered offer cannot be edited. Withdraw it first.", null);
        }
        validate(r.joiningDate(), r.validUntil());
        fill(o, r.packageLpa(), r.designation(), r.joiningDate(), r.location(), r.terms(), r.validUntil());
        o.setStatus(OfferStatus.DRAFT);
        o.setRespondedAt(null);
        audit.log(userId, "OFFER_UPDATED", "OFFER", o.getId(), null);
        if (r.publish()) {
            doPublish(userId, o, c.application(), c.job(), c.company());
        }
        return recruiterView(o.getId());
    }

    @Transactional
    public OfferView publish(Long userId, Long id) {
        Ctx c = forCompany(userId, id, true);
        if (c.offer().getStatus() != OfferStatus.DRAFT) {
            throw ApiException.conflict("Only a draft offer can be published.", null);
        }
        doPublish(userId, c.offer(), c.application(), c.job(), c.company());
        return recruiterView(id);
    }

    @Transactional
    public OfferView withdraw(Long userId, Long id) {
        Ctx c = forCompany(userId, id, true);
        Offer o = c.offer();
        if (o.getStatus() != OfferStatus.DRAFT && o.getStatus() != OfferStatus.PUBLISHED) {
            throw ApiException.conflict("An offer that is " + o.getStatus().name().toLowerCase(Locale.ROOT) + " cannot be withdrawn.", null);
        }
        boolean wasPublished = o.getStatus() == OfferStatus.PUBLISHED;
        o.setStatus(OfferStatus.WITHDRAWN);
        audit.log(userId, "OFFER_WITHDRAWN", "OFFER", o.getId(), null);
        if (wasPublished) {
            notifyStudent(c, "OFFER_WITHDRAWN", "Your offer from " + c.company().getName() + " has been withdrawn",
                    "The offer for the " + o.getDesignation() + " position at " + c.company().getName() + " has been withdrawn by the company. "
                            + "Please contact the placement office if you have questions.", "offer:" + o.getId() + ":withdrawn:" + System.currentTimeMillis());
        }
        return recruiterView(id);
    }

    @Transactional(readOnly = true)
    public PageResponse<OfferView> forRecruiter(Long userId, String status, int page, int size) {
        Long companyId = recruiterService.requireRecruiter(userId).getCompany().getId();
        Page<OfferView> result = offers.forCompany(companyId, parseStatus(status), PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        return toPage(result, v -> v.with(v.studentEmail(), recruiterActions(v.status())));
    }

    // ------------------------------------------------------------------ student

    @Transactional(readOnly = true)
    public List<OfferView> forStudent(Long userId) {
        StudentProfile sp = profileService.requireStudent(userId);
        return offers.forStudent(sp.getId()).stream().map(v -> v.with(null, studentActions(v))).toList();
    }

    @Transactional
    public OfferView respond(Long userId, Long id, boolean accept) {
        StudentProfile sp = profileService.requireStudent(userId);
        Offer o = offers.findById(id).orElseThrow(() -> ApiException.notFound("Offer not found."));
        Application a = applications.findById(o.getApplicationId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        if (!a.getStudentId().equals(sp.getId()) || o.getStatus() == OfferStatus.DRAFT) {
            throw ApiException.notFound("Offer not found.");
        }
        if (o.getStatus() != OfferStatus.PUBLISHED) {
            throw ApiException.conflict("This offer is no longer open (it is " + o.getStatus().name().toLowerCase(Locale.ROOT) + ").", null);
        }
        if (o.getValidUntil() != null && !o.getValidUntil().isAfter(Instant.now())) {
            throw ApiException.conflict("This offer has expired. Please contact the company.", null);
        }
        o.setStatus(accept ? OfferStatus.ACCEPTED : OfferStatus.DECLINED);
        o.setRespondedAt(Instant.now());
        applicationService.respondViaOffer(userId, a.getId(), accept);
        audit.log(userId, accept ? "OFFER_ACCEPTED" : "OFFER_DECLINED", "OFFER", o.getId(), null);

        Job job = jobs.findById(a.getJobId()).orElseThrow();
        Company company = companies.findById(job.getCompanyId()).orElseThrow();
        User student = users.findById(sp.getUser().getId()).orElseThrow();
        String verb = accept ? "accepted" : "declined";
        notifyCompany(company.getId(), accept ? "OFFER_ACCEPTED" : "OFFER_DECLINED", student.getFullName() + " has " + verb + " your offer",
                student.getFullName() + " has " + verb + " the " + o.getDesignation() + " offer (" + job.getTitle() + ")."
                        + (accept ? " They are now marked as placed." : ""), "offer:" + o.getId() + ":" + verb);
        OfferView view = offers.viewById(id).orElseThrow();
        return view.with(null, studentActions(view));
    }

    // ------------------------------------------------------------------ placement office

    @Transactional(readOnly = true)
    public PageResponse<OfferView> forAdmin(String status, String q, int page, int size) {
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
        Page<OfferView> result = offers.all(parseStatus(status), like, PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        return toPage(result, v -> v.with(v.studentEmail(), List.of()));
    }

    // ------------------------------------------------------------------ expiry

    /** Run periodically: a published offer whose valid-until time has passed becomes EXPIRED and both sides are told. */
    @Transactional
    public int expireDue() {
        List<Offer> due = offers.findByStatusAndValidUntilBefore(OfferStatus.PUBLISHED, Instant.now());
        for (Offer o : due) {
            o.setStatus(OfferStatus.EXPIRED);
            Application a = applications.findById(o.getApplicationId()).orElse(null);
            if (a == null) {
                continue;
            }
            Job job = jobs.findById(a.getJobId()).orElseThrow();
            Company company = companies.findById(job.getCompanyId()).orElseThrow();
            Ctx c = new Ctx(o, a, job, company);
            notifyStudent(c, "OFFER_EXPIRED", "Your offer from " + company.getName() + " has expired",
                    "The offer for the " + o.getDesignation() + " position at " + company.getName() + " was not answered in time and has expired. "
                            + "Please contact the company if you are still interested.", "offer:" + o.getId() + ":expired");
            notifyCompany(company.getId(), "OFFER_EXPIRED", "An offer expired without an answer",
                    "The " + o.getDesignation() + " offer (" + job.getTitle() + ") expired before the candidate answered. You can edit and re-issue it.",
                    "offer:" + o.getId() + ":expired");
        }
        return due.size();
    }

    // ------------------------------------------------------------------ summary document

    /** A plain PDF summary of the offer. Students see their own non-draft offers; recruiters their company's. */
    @Transactional(readOnly = true)
    public byte[] summaryPdf(Long userId, RoleName role, Long id) {
        Offer o = offers.findById(id).orElseThrow(() -> ApiException.notFound("Offer not found."));
        Application a = applications.findById(o.getApplicationId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        if (role == RoleName.STUDENT) {
            if (!a.getStudentId().equals(profileService.requireStudent(userId).getId()) || o.getStatus() == OfferStatus.DRAFT) {
                throw ApiException.notFound("Offer not found.");
            }
        } else if (role == RoleName.RECRUITER) {
            Job j = jobs.findById(a.getJobId()).orElseThrow();
            if (!recruiterService.requireRecruiter(userId).getCompany().getId().equals(j.getCompanyId())) {
                throw ApiException.notFound("Offer not found.");
            }
        } else {
            throw ApiException.forbidden("Not allowed.");
        }
        OfferView v = offers.viewById(id).orElseThrow();
        List<String> lines = new ArrayList<>();
        lines.add("Company: " + v.companyName());
        lines.add("Candidate: " + v.studentName());
        lines.add("Position: " + v.designation() + " (" + v.jobTitle() + ")");
        lines.add("Package: " + pkg(v.packageLpa()));
        lines.add("Joining date: " + (v.joiningDate() == null ? "To be confirmed" : v.joiningDate().toString()));
        lines.add("Location: " + (v.location() == null || v.location().isBlank() ? "To be confirmed" : v.location()));
        lines.add("Valid until: " + (v.validUntil() == null ? "No deadline" : TimeFormat.when(v.validUntil(), displayZone)));
        lines.add("Status: " + v.status().name().toLowerCase(Locale.ROOT));
        lines.add("");
        lines.add("Terms and notes:");
        if (v.terms() == null || v.terms().isBlank()) {
            lines.add("None given.");
        } else {
            for (String t : v.terms().split("\\R")) {
                lines.add(t);
            }
        }
        lines.add("");
        lines.add("This summary was generated by CampusHire from the details entered by the company. The company's own offer letter is the binding document.");
        return SimplePdf.build("Offer summary", lines);
    }

    // ------------------------------------------------------------------ internals

    private void doPublish(Long actorId, Offer o, Application a, Job job, Company company) {
        if (a.getStatus() != ApplicationStatus.SELECTED) {
            throw ApiException.conflict("The candidate is no longer in the Selected stage, so this offer cannot be published.", null);
        }
        if (o.getValidUntil() != null && !o.getValidUntil().isAfter(Instant.now())) {
            throw ApiException.badRequest("The offer's valid-until time must be in the future.", "validUntil");
        }
        o.setStatus(OfferStatus.PUBLISHED);
        o.setPublishedAt(Instant.now());
        o.setRespondedAt(null);
        audit.log(actorId, "OFFER_PUBLISHED", "OFFER", o.getId(), null);

        StringBuilder body = new StringBuilder("Congratulations! " + company.getName() + " has offered you the position of " + o.getDesignation()
                + " (" + job.getTitle() + ").\n\nPackage: " + pkg(o.getPackageLpa()));
        if (o.getJoiningDate() != null) body.append("\nJoining date: ").append(o.getJoiningDate());
        if (o.getLocation() != null && !o.getLocation().isBlank()) body.append("\nLocation: ").append(o.getLocation());
        if (o.getValidUntil() != null) body.append("\nPlease respond by: ").append(TimeFormat.when(o.getValidUntil(), displayZone));
        body.append("\n\nLog in to CampusHire to read the terms and to accept or decline the offer.");
        notifyStudent(new Ctx(o, a, job, company), "OFFER_RECEIVED", "You have a job offer from " + company.getName(), body.toString(),
                "offer:" + o.getId() + ":published:" + o.getPublishedAt().toEpochMilli());
    }

    private void notifyStudent(Ctx c, String template, String subject, String text, String key) {
        StudentProfile sp = profileService.findById(c.application().getStudentId());
        User student = users.findById(sp.getUser().getId()).orElseThrow();
        email.queue(student, template, subject, "Dear " + student.getFullName() + ",\n\n" + text + "\n\nRegards,\nCampusHire Placement Team", key);
    }

    private void notifyCompany(Long companyId, String template, String subject, String text, String key) {
        for (RecruiterProfile rp : recruiters.findByCompanyId(companyId)) {
            User recruiter = users.findById(rp.getUser().getId()).orElse(null);
            if (recruiter != null) {
                email.queue(recruiter, template, subject, "Dear " + recruiter.getFullName() + ",\n\n" + text + "\n\nRegards,\nCampusHire", key + ":" + recruiter.getId());
            }
        }
    }

    private Ctx forCompany(Long userId, Long offerId, boolean write) {
        RecruiterProfile rp = write ? recruiterService.requireApprovedRecruiter(userId) : recruiterService.requireRecruiter(userId);
        Offer o = offers.findById(offerId).orElseThrow(() -> ApiException.notFound("Offer not found."));
        Application a = applications.findById(o.getApplicationId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        Job job = jobs.findById(a.getJobId()).orElseThrow(() -> ApiException.notFound("Offer not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Offer not found.");
        }
        return new Ctx(o, a, job, rp.getCompany());
    }

    private OfferView recruiterView(Long id) {
        OfferView v = offers.viewById(id).orElseThrow(() -> ApiException.notFound("Offer not found."));
        return v.with(v.studentEmail(), recruiterActions(v.status()));
    }

    static List<String> recruiterActions(OfferStatus s) {
        return switch (s) {
            case DRAFT -> List.of("PUBLISH", "EDIT", "WITHDRAW");
            case PUBLISHED -> List.of("WITHDRAW");
            case WITHDRAWN, EXPIRED -> List.of("EDIT");
            default -> List.of();
        };
    }

    static List<String> studentActions(OfferView v) {
        boolean open = v.status() == OfferStatus.PUBLISHED && (v.validUntil() == null || v.validUntil().isAfter(Instant.now()));
        return open ? List.of("ACCEPT", "DECLINE") : List.of();
    }

    private static void fill(Offer o, BigDecimal pkg, String designation, LocalDate joining, String location, String terms, Instant validUntil) {
        o.setPackageLpa(pkg);
        o.setDesignation(designation.trim());
        o.setJoiningDate(joining);
        o.setLocation(ProfileService.blankToNull(location));
        o.setTerms(ProfileService.blankToNull(terms));
        o.setValidUntil(validUntil);
    }

    private static void validate(LocalDate joining, Instant validUntil) {
        if (joining != null && joining.isBefore(LocalDate.now())) {
            throw ApiException.badRequest("The joining date cannot be in the past.", "joiningDate");
        }
        if (validUntil != null && !validUntil.isAfter(Instant.now())) {
            throw ApiException.badRequest("The valid-until time must be in the future.", "validUntil");
        }
    }

    private static OfferStatus parseStatus(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        try {
            return OfferStatus.valueOf(status.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("Invalid status filter: " + status, "status");
        }
    }

    private static PageResponse<OfferView> toPage(Page<OfferView> page, java.util.function.Function<OfferView, OfferView> mapper) {
        return new PageResponse<>(page.getContent().stream().map(mapper).toList(), page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    private static String pkg(BigDecimal lpa) {
        return lpa.stripTrailingZeros().toPlainString() + " LPA";
    }
}
