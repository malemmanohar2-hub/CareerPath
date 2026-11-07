package com.campushire.service;

import com.campushire.dto.ApplicationDtos.ApplicationResponse;
import com.campushire.dto.ApplicationDtos.HistoryEntry;
import com.campushire.entity.Application;
import com.campushire.entity.ApplicationHistory;
import com.campushire.entity.Company;
import com.campushire.entity.Job;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationHistoryRepository;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.UserRepository;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.campushire.entity.enums.ApplicationStatus.*;

/**
 * Applications and their status machine. Every change appends to application_history. Notifications are keyed by
 * (application, status) so repeating an update can never send a duplicate email.
 */
@Service
@RequiredArgsConstructor
public class ApplicationService {

    /** Moves a recruiter of the job's company may make. */
    static final Map<ApplicationStatus, Set<ApplicationStatus>> RECRUITER_MOVES = new EnumMap<>(ApplicationStatus.class);
    /** Moves the applying student may make on their own application. */
    static final Map<ApplicationStatus, Set<ApplicationStatus>> STUDENT_MOVES = new EnumMap<>(ApplicationStatus.class);

    static {
        RECRUITER_MOVES.put(APPLIED, Set.of(UNDER_REVIEW, SHORTLISTED, REJECTED));
        RECRUITER_MOVES.put(UNDER_REVIEW, Set.of(SHORTLISTED, REJECTED));
        RECRUITER_MOVES.put(SHORTLISTED, Set.of(ASSESSMENT, TECHNICAL_INTERVIEW, HR_INTERVIEW, SELECTED, REJECTED));
        RECRUITER_MOVES.put(ASSESSMENT, Set.of(TECHNICAL_INTERVIEW, HR_INTERVIEW, SELECTED, REJECTED));
        RECRUITER_MOVES.put(TECHNICAL_INTERVIEW, Set.of(HR_INTERVIEW, SELECTED, REJECTED));
        RECRUITER_MOVES.put(HR_INTERVIEW, Set.of(SELECTED, REJECTED));
        for (ApplicationStatus s : List.of(APPLIED, UNDER_REVIEW, SHORTLISTED, ASSESSMENT, TECHNICAL_INTERVIEW, HR_INTERVIEW)) {
            STUDENT_MOVES.put(s, Set.of(WITHDRAWN));
        }
        STUDENT_MOVES.put(SELECTED, Set.of(OFFER_ACCEPTED, OFFER_DECLINED));
    }

    private final ProfileService profileService;
    private final StudentJobService studentJobs;
    private final RecruiterService recruiterService;
    private final ApplicationRepository applications;
    private final ApplicationHistoryRepository history;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final ResumeRepository resumes;
    private final com.campushire.repository.OfferRepository offers;
    private final SettingsService settings;
    private final RecruiterProfileRepository recruiters;
    private final UserRepository users;
    private final EmailService email;
    private final AuditService audit;
    private final ExamAssignmentService examAssignment;

    // ------------------------------------------------------------------ apply

    @Transactional
    public ApplicationResponse apply(Long userId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        Company company = companies.findById(job.getCompanyId()).orElseThrow(() -> ApiException.notFound("Job not found."));
        if (company.getVerificationStatus() != CompanyStatus.APPROVED) {
            throw ApiException.notFound("Job not found.");
        }
        if (applications.existsByStudentIdAndJobId(student.getId(), jobId)) {
            throw ApiException.conflict("You have already applied for this job.", null);
        }

        // The eligibility engine has the final say; the frontend result is never trusted.
        var result = studentJobs.evaluate(student, job);
        if (!EligibilityService.ELIGIBLE.equals(result.status())) {
            String why = result.checks().stream().filter(c -> !"PASS".equals(c.state()))
                    .map(c -> c.label() + ": " + c.detail()).collect(Collectors.joining("; "));
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "You are not eligible to apply. " + why, List.of());
        }
        int limit = settings.integer(SettingsService.MAX_APPLICATIONS);
        if (limit > 0 && applications.countActiveByStudent(student.getId()) >= limit) {
            throw ApiException.conflict("You can have at most " + limit + " active applications at the same time. Withdraw one to apply for another.", null);
        }
        Resume resume = resumes.findFirstByStudentIdAndActiveTrue(student.getId())
                .orElseThrow(() -> ApiException.badRequest("Upload your resume before applying.", null));

        Application a = new Application();
        a.setStudentId(student.getId());
        a.setJobId(jobId);
        a.setResumeId(resume.getId()); // this exact version is what the recruiter will review
        a = applications.saveAndFlush(a);
        record(a.getId(), null, APPLIED, userId, null);
        audit.log(userId, "APPLICATION_SUBMITTED", "APPLICATION", a.getId(), null);

        User studentUser = users.findById(userId).orElseThrow();
        email.queue(studentUser, "APPLICATION_RECEIVED", "Application received: " + job.getTitle() + " at " + company.getName(),
                "Dear " + studentUser.getFullName() + ",\n\nWe have received your application for the " + job.getTitle()
                        + " position at " + company.getName() + ". You can track its progress in CampusHire.\n\n"
                        + "Regards,\nCampusHire Placement Team", "app:" + a.getId() + ":applied");
        for (RecruiterProfile rp : recruiters.findByCompanyId(company.getId())) {
            User recruiter = users.findById(rp.getUser().getId()).orElse(null);
            if (recruiter != null) {
                email.queue(recruiter, "NEW_APPLICATION", "New application for " + job.getTitle(),
                        "Dear " + recruiter.getFullName() + ",\n\n" + studentUser.getFullName() + " has applied for \""
                                + job.getTitle() + "\". Review it in CampusHire.\n\nRegards,\nCampusHire",
                        "app:" + a.getId() + ":new:" + recruiter.getId());
            }
        }
        return toResponse(a, job, company, RoleName.STUDENT);
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public List<ApplicationResponse> mine(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<Application> list = applications.findByStudentIdOrderByAppliedAtDesc(student.getId());
        return toResponses(list, RoleName.STUDENT);
    }

    /** Student: own applications only. Recruiter: applications to their company's jobs. Admin: any. Others: 404. */
    @Transactional(readOnly = true)
    public ApplicationResponse get(Long userId, RoleName role, Long id) {
        Application a = applications.findById(id).orElseThrow(() -> ApiException.notFound("Application not found."));
        authorizeView(userId, role, a);
        return toResponses(List.of(a), role).get(0);
    }

    // ------------------------------------------------------------------ status changes

    @Transactional
    public ApplicationResponse changeStatus(Long userId, RoleName role, Long id, ApplicationStatus target, String rawRemarks) {
        return change(userId, role, id, target, rawRemarks, false);
    }

    /** The student's answer to a published offer: the only way to reach OFFER_ACCEPTED / OFFER_DECLINED once an offer exists. */
    @Transactional
    public ApplicationResponse respondViaOffer(Long studentUserId, Long applicationId, boolean accept) {
        return change(studentUserId, RoleName.STUDENT, applicationId, accept ? OFFER_ACCEPTED : OFFER_DECLINED, null, true);
    }

    private ApplicationResponse change(Long userId, RoleName role, Long id, ApplicationStatus target, String rawRemarks, boolean viaOffer) {
        Application a = applications.findById(id).orElseThrow(() -> ApiException.notFound("Application not found."));
        Job job = jobs.findById(a.getJobId()).orElseThrow();
        Company company = companies.findById(job.getCompanyId()).orElseThrow();
        String remarks = ProfileService.blankToNull(rawRemarks);

        Map<ApplicationStatus, Set<ApplicationStatus>> moves;
        if (role == RoleName.RECRUITER) {
            RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
            if (!rp.getCompany().getId().equals(job.getCompanyId())) {
                throw ApiException.notFound("Application not found.");
            }
            moves = RECRUITER_MOVES;
        } else if (role == RoleName.STUDENT) {
            StudentProfile s = profileService.requireStudent(userId);
            if (!a.getStudentId().equals(s.getId())) {
                throw ApiException.notFound("Application not found.");
            }
            moves = STUDENT_MOVES;
            if (!viaOffer && (target == OFFER_ACCEPTED || target == OFFER_DECLINED) && offers.existsByApplicationId(id)) {
                throw ApiException.conflict("You have a formal offer for this job. Respond to it on the Offers page.", "status");
            }
        } else {
            throw ApiException.forbidden("The placement office can monitor applications but not change their status.");
        }

        ApplicationStatus from = a.getStatus();
        if (from == target) {
            throw ApiException.conflict("The application is already " + label(target) + ".", "status");
        }
        if (!moves.getOrDefault(from, Set.of()).contains(target)) {
            throw ApiException.conflict("An application that is " + label(from) + " cannot be changed to " + label(target) + ".", "status");
        }
        if (target == REJECTED && remarks == null) {
            throw ApiException.badRequest("Please give feedback; the student will see it.", "remarks");
        }

        a.setStatus(target);
        if (role == RoleName.RECRUITER && remarks != null) {
            a.setRecruiterFeedback(remarks);
        }
        record(a.getId(), from, target, userId, remarks);
        if (target == OFFER_ACCEPTED) {
            profileService.requireStudent(userId).setPlacementStatus("PLACED");
        }
        audit.log(userId, "APPLICATION_" + target.name(), "APPLICATION", a.getId(), null);

        if (role == RoleName.RECRUITER) {
            notifyStudent(a, job, company, target, remarks);
        }
        if (role == RoleName.RECRUITER && target == SHORTLISTED) {
            examAssignment.onShortlisted(a, userId); // a job with an open online exam gives it to every newly shortlisted student
        }
        return toResponses(List.of(a), role).get(0);
    }

    // ------------------------------------------------------------------ recruiter applicant list + interview hook

    /** The recruiter's applicant list (their company's jobs only). Richer review tools arrive in the review phase. */
    @Transactional(readOnly = true)
    public com.campushire.dto.AdminDtos.PageResponse<com.campushire.dto.ApplicationDtos.RecruiterApplicationRow> recruiterList(
            Long userId, Long jobId, String status, String q, int page, int size) {
        Long companyId = recruiterService.requireRecruiter(userId).getCompany().getId();
        ApplicationStatus st = null;
        if (status != null && !status.isBlank()) {
            try {
                st = ApplicationStatus.valueOf(status.toUpperCase(java.util.Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("Invalid status filter: " + status, "status");
            }
        }
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(java.util.Locale.ROOT).replace("%", "").replace("_", "") + "%";
        var result = applications.searchForCompany(companyId, jobId, st, like,
                org.springframework.data.domain.PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        var rows = result.getContent().stream().map(p -> new com.campushire.dto.ApplicationDtos.RecruiterApplicationRow(
                p.applicationId(), p.jobId(), p.jobTitle(), p.studentName(), p.studentEmail(), p.department(), p.cgpa(),
                p.graduationYear(), p.status(), p.appliedAt(), p.resumeVersion(),
                RECRUITER_MOVES.getOrDefault(p.status(), Set.of()).stream().sorted().toList(), null)).toList();
        return new com.campushire.dto.AdminDtos.PageResponse<>(rows, result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    /**
     * Called when an interview is scheduled: moves the application into the matching stage if that is a legal
     * recruiter move from where it is now (otherwise it is left alone). Recorded in the history like any other change.
     */
    @Transactional
    public void advanceForInterview(Long actorUserId, Application app, ApplicationStatus target) {
        if (target != null && app.getStatus() != target && RECRUITER_MOVES.getOrDefault(app.getStatus(), Set.of()).contains(target)) {
            ApplicationStatus from = app.getStatus();
            app.setStatus(target);
            record(app.getId(), from, target, actorUserId, "Interview scheduled");
        }
    }

    // ------------------------------------------------------------------ internals

    private void authorizeView(Long userId, RoleName role, Application a) {
        switch (role) {
            case STUDENT -> {
                if (!a.getStudentId().equals(profileService.requireStudent(userId).getId())) {
                    throw ApiException.notFound("Application not found.");
                }
            }
            case RECRUITER -> {
                Job job = jobs.findById(a.getJobId()).orElseThrow();
                if (!recruiterService.requireRecruiter(userId).getCompany().getId().equals(job.getCompanyId())) {
                    throw ApiException.notFound("Application not found.");
                }
            }
            case ADMIN -> { }
        }
    }

    private void record(Long applicationId, ApplicationStatus from, ApplicationStatus to, Long by, String remarks) {
        ApplicationHistory h = new ApplicationHistory();
        h.setApplicationId(applicationId);
        h.setFromStatus(from == null ? null : from.name());
        h.setToStatus(to.name());
        h.setChangedBy(by);
        h.setRemarks(remarks);
        history.save(h);
    }

    private void notifyStudent(Application a, Job job, Company company, ApplicationStatus target, String remarks) {
        if (target == UNDER_REVIEW) {
            return; // internal bookkeeping, nothing to tell the student yet
        }
        StudentProfile sp = profileService.findById(a.getStudentId());
        User student = users.findById(sp.getUser().getId()).orElseThrow();
        String subject;
        String body;
        switch (target) {
            case SHORTLISTED -> {
                subject = "Congratulations! You have been shortlisted.";
                body = "Your application for the " + job.getTitle() + " position at " + company.getName() + " has been shortlisted.\n\n"
                        + "Please log in to CampusHire to view further instructions.";
            }
            case REJECTED -> {
                subject = "Update on your application: " + job.getTitle();
                body = "Thank you for applying for the " + job.getTitle() + " position at " + company.getName()
                        + ". Unfortunately your application was not taken forward.\n\nFeedback: " + remarks;
            }
            case SELECTED -> {
                subject = "Congratulations! You have been selected.";
                body = "You have been selected for the " + job.getTitle() + " position at " + company.getName()
                        + ". Please log in to CampusHire to respond to the offer.";
            }
            default -> {
                subject = "Your application has moved to the next round: " + job.getTitle();
                body = "Your application for " + job.getTitle() + " at " + company.getName() + " is now at the \""
                        + label(target) + "\" stage. Log in to CampusHire for details.";
            }
        }
        email.queue(student, "APPLICATION_" + target.name(), subject,
                "Dear " + student.getFullName() + ",\n\n" + body + "\n\nRegards,\nCampusHire Placement Team",
                "app:" + a.getId() + ":status:" + target.name());
    }

    private List<ApplicationResponse> toResponses(List<Application> list, RoleName viewer) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Long, Job> jobMap = jobs.findAllById(list.stream().map(Application::getJobId).distinct().toList())
                .stream().collect(Collectors.toMap(Job::getId, Function.identity()));
        Map<Long, String> companyNames = companies.findAllById(jobMap.values().stream().map(Job::getCompanyId).distinct().toList())
                .stream().collect(Collectors.toMap(Company::getId, Company::getName));
        Map<Long, Integer> resumeVersions = resumes.findAllById(list.stream().map(Application::getResumeId).distinct().toList())
                .stream().collect(Collectors.toMap(Resume::getId, Resume::getVersionNo));
        List<ApplicationHistory> rows = history.findByApplicationIdInOrderByChangedAtAscIdAsc(list.stream().map(Application::getId).toList());
        Map<Long, RoleName> roles = users.findAllById(rows.stream().map(ApplicationHistory::getChangedBy).distinct().toList())
                .stream().collect(Collectors.toMap(User::getId, u -> u.getRole().getName()));
        Map<Long, List<HistoryEntry>> byApp = rows.stream().collect(Collectors.groupingBy(ApplicationHistory::getApplicationId,
                Collectors.mapping(h -> new HistoryEntry(h.getFromStatus(), h.getToStatus(), h.getRemarks(),
                        roles.getOrDefault(h.getChangedBy(), RoleName.ADMIN).name(), h.getChangedAt()), Collectors.toList())));

        // Once a formal offer exists the student answers it on the Offers page, so the direct accept/decline is not offered.
        List<Long> ids = list.stream().map(Application::getId).toList();
        Set<Long> withOffers = viewer == RoleName.STUDENT ? Set.copyOf(offers.applicationsWithOffers(ids)) : Set.of();
        // hasOffer is what the viewer may know: a student never learns about a private draft.
        Set<Long> visibleOffers = Set.copyOf(viewer == RoleName.STUDENT ? offers.applicationsWithVisibleOffers(ids) : offers.applicationsWithOffers(ids));

        return list.stream().map(a -> {
            Job job = jobMap.get(a.getJobId());
            Map<ApplicationStatus, Set<ApplicationStatus>> moves = viewer == RoleName.RECRUITER ? RECRUITER_MOVES
                    : viewer == RoleName.STUDENT ? STUDENT_MOVES : Map.of();
            boolean hasOffer = visibleOffers.contains(a.getId());
            boolean blockDirectAnswer = withOffers.contains(a.getId());
            return new ApplicationResponse(a.getId(), a.getJobId(), job.getTitle(), companyNames.getOrDefault(job.getCompanyId(), ""),
                    a.getStatus(), resumeVersions.getOrDefault(a.getResumeId(), 0), a.getAppliedAt(), a.getUpdatedAt(),
                    a.getRecruiterFeedback(), viewer == RoleName.STUDENT ? null : a.getInternalNotes(),
                    byApp.getOrDefault(a.getId(), List.of()),
                    moves.getOrDefault(a.getStatus(), Set.of()).stream()
                            .filter(s -> !(blockDirectAnswer && (s == OFFER_ACCEPTED || s == OFFER_DECLINED))).sorted().toList(),
                    hasOffer);
        }).toList();
    }

    private ApplicationResponse toResponse(Application a, Job job, Company company, RoleName viewer) {
        return toResponses(List.of(a), viewer).get(0);
    }

    static String label(ApplicationStatus s) {
        return s.name().toLowerCase(java.util.Locale.ROOT).replace('_', ' ');
    }
}
