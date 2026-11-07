package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.ApplicationDtos.ApplicationResponse;
import com.campushire.dto.ApplicationDtos.RecruiterApplicationRow;
import com.campushire.dto.JobDtos.JobSkillView;
import com.campushire.dto.ReviewDtos.*;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Application;
import com.campushire.entity.ApplicationScore;
import com.campushire.entity.Certification;
import com.campushire.entity.Internship;
import com.campushire.entity.Job;
import com.campushire.entity.Project;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.Resume;
import com.campushire.entity.ReviewCriteria;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.ReviewCriterion;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.ApplicationScoreRepository;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.JobSkillRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.ReviewCriteriaRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.StudentSkillRepository;
import com.campushire.service.ScoringService.Facts;
import com.campushire.service.ScoringService.ProjectFact;
import com.campushire.service.ScoringService.Weighted;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Recruiter-side candidate review: a full view of one applicant, an advisory scorecard against the job's weighted
 * criteria, side-by-side comparison and bulk shortlisting. Everything is scoped to the recruiter's own company
 * (anything else is a 404), and scores never change a status by themselves.
 */
@Service
@RequiredArgsConstructor
public class ReviewService {

    /** Ranking looks at most this many applicants of one job. */
    private static final int RANK_LIMIT = 500;
    private static final Set<ApplicationStatus> BULK_TARGETS =
            Set.of(ApplicationStatus.UNDER_REVIEW, ApplicationStatus.SHORTLISTED, ApplicationStatus.REJECTED);

    private final RecruiterService recruiterService;
    private final ApplicationService applicationService;
    private final ScoringService scoring;
    private final ApplicationRepository applications;
    private final ApplicationScoreRepository scoreRepo;
    private final ReviewCriteriaRepository criteriaRepo;
    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final StudentProfileRepository students;
    private final StudentSkillRepository studentSkills;
    private final ProjectRepository projectRepo;
    private final InternshipRepository internshipRepo;
    private final CertificationRepository certificationRepo;
    private final ResumeRepository resumes;
    private final FileStorageService storage;
    private final AuditService audit;

    private record Owned(Application application, Job job) {}

    private record Assessment(Facts facts, Scorecard scorecard, List<String> missingRequired, List<String> missingPreferred) {}

    // ------------------------------------------------------------------ one candidate

    @Transactional(readOnly = true)
    public CandidateReview review(Long userId, Long applicationId) {
        Owned o = owned(userId, applicationId, false);
        Application a = o.application();
        Job job = o.job();
        StudentProfile sp = students.findById(a.getStudentId()).orElseThrow(() -> ApiException.notFound("Application not found."));
        Assessment as = assess(job, List.of(a)).get(a.getId());
        ApplicationResponse base = applicationService.get(userId, RoleName.RECRUITER, applicationId);

        Set<String> required = lower(as.facts().required());
        Set<String> preferred = lower(as.facts().preferred());
        List<SkillMatch> skills = studentSkills.findViews(sp.getId()).stream().map((SkillResponse s) -> {
            String key = s.name().toLowerCase(Locale.ROOT);
            return new SkillMatch(s.name(), s.proficiency(), required.contains(key) ? "REQUIRED" : preferred.contains(key) ? "PREFERRED" : "OTHER");
        }).toList();

        Resume resume = resumes.findById(a.getResumeId()).orElseThrow(() -> ApiException.notFound("Resume not found."));
        Candidate candidate = new Candidate(sp.getUser().getFullName(), sp.getUser().getEmail(), sp.getDepartment(), sp.getGraduationYear(),
                sp.getCgpa(), sp.getActiveBacklogs(), sp.getBacklogHistory(), sp.getCollegeName(), sp.getSummary(),
                sp.getGithubUrl(), sp.getLinkedinUrl(), sp.getPlacementStatus());

        return new CandidateReview(a.getId(), job.getId(), job.getTitle(), a.getStatus(), a.getAppliedAt(), candidate, skills,
                as.missingRequired(), as.missingPreferred(),
                projectRepo.findByStudentIdOrderByCreatedAtDesc(sp.getId()).stream().map(p -> new ProjectView(p.getTitle(), p.getDescription(),
                        p.getTechStack(), p.getContribution(), p.getGithubUrl(), p.getLiveUrl(), p.getStartDate(), p.getEndDate())).toList(),
                internshipRepo.findByStudentIdOrderByStartDateDescIdDesc(sp.getId()).stream().map(i -> new InternshipView(i.getCompanyName(),
                        i.getRoleTitle(), i.getDescription(), i.getStartDate(), i.getEndDate(), i.isWorkExperience())).toList(),
                certificationRepo.findByStudentIdOrderByIssueDateDescIdDesc(sp.getId()).stream().map(c -> new CertificationView(c.getName(),
                        c.getIssuer(), c.getIssueDate(), c.getCredentialUrl())).toList(),
                new ResumeInfo(resume.getVersionNo(), resume.getOriginalFilename(), resume.getSizeBytes(), resume.getUploadedAt()),
                as.scorecard(), base.internalNotes(), base.recruiterFeedback(), base.history(), base.allowedActions());
    }

    /** The exact resume version the student applied with. Viewing it is recorded in the audit log. */
    @Transactional
    public ResumeService.Download resume(Long userId, Long applicationId) {
        Owned o = owned(userId, applicationId, false);
        Resume r = resumes.findById(o.application().getResumeId()).orElseThrow(() -> ApiException.notFound("Resume not found."));
        audit.log(userId, "RESUME_VIEWED", "APPLICATION", applicationId, null);
        return new ResumeService.Download(r, storage.read(r.getStorageKey()));
    }

    @Transactional
    public void setNotes(Long userId, Long applicationId, String notes) {
        Owned o = owned(userId, applicationId, true);
        o.application().setInternalNotes(ProfileService.blankToNull(notes));
        audit.log(userId, "APPLICATION_NOTES_UPDATED", "APPLICATION", applicationId, null);
    }

    @Transactional
    public Scorecard setScore(Long userId, Long applicationId, String code, int score, String reason) {
        Owned o = owned(userId, applicationId, true);
        ReviewCriterion criterion = parseCode(code);
        ApplicationScore row = scoreRepo.findByApplicationIdAndCriterion(applicationId, criterion).orElseGet(() -> {
            ApplicationScore s = new ApplicationScore();
            s.setApplicationId(applicationId);
            s.setCriterion(criterion);
            return s;
        });
        row.setManualScore(score);
        row.setManualReason(reason.trim());
        row.setUpdatedBy(userId);
        scoreRepo.saveAndFlush(row);
        audit.log(userId, "APPLICATION_SCORE_SET", "APPLICATION", applicationId, null);
        return assess(o.job(), List.of(o.application())).get(applicationId).scorecard();
    }

    @Transactional
    public Scorecard clearScore(Long userId, Long applicationId, String code) {
        Owned o = owned(userId, applicationId, true);
        scoreRepo.findByApplicationIdAndCriterion(applicationId, parseCode(code)).ifPresent(row -> {
            scoreRepo.delete(row);
            scoreRepo.flush();
            audit.log(userId, "APPLICATION_SCORE_CLEARED", "APPLICATION", applicationId, null);
        });
        return assess(o.job(), List.of(o.application())).get(applicationId).scorecard();
    }

    // ------------------------------------------------------------------ criteria

    @Transactional(readOnly = true)
    public CriteriaView criteria(Long userId, Long jobId) {
        Job job = ownedJob(userId, jobId, false);
        boolean isDefault = criteriaRepo.findByJobId(job.getId()).isEmpty();
        return criteriaView(job.getId(), isDefault);
    }

    @Transactional
    public CriteriaView saveCriteria(Long userId, Long jobId, Map<String, Integer> weights) {
        Job job = ownedJob(userId, jobId, true);
        EnumMap<ReviewCriterion, Integer> parsed = new EnumMap<>(ReviewCriterion.class);
        for (Map.Entry<String, Integer> e : weights.entrySet()) {
            parsed.put(parseCode(e.getKey()), e.getValue());
        }
        for (ReviewCriterion c : ReviewCriterion.values()) {
            if (!parsed.containsKey(c)) {
                throw ApiException.badRequest("Give a weight for \"" + c.label() + "\" (use 0 to ignore it).", "weights");
            }
        }
        int total = parsed.values().stream().mapToInt(Integer::intValue).sum();
        if (total != 100) {
            throw ApiException.badRequest("The weights must add up to 100 (they add up to " + total + ").", "weights");
        }
        criteriaRepo.deleteAllForJob(job.getId());
        for (ReviewCriterion c : ReviewCriterion.values()) {
            ReviewCriteria row = new ReviewCriteria();
            row.setJobId(job.getId());
            row.setCode(c);
            row.setWeight(parsed.get(c));
            criteriaRepo.save(row);
        }
        criteriaRepo.flush();
        audit.log(userId, "JOB_CRITERIA_UPDATED", "JOB", job.getId(), null);
        return criteriaView(job.getId(), false);
    }

    // ------------------------------------------------------------------ compare and rank

    @Transactional(readOnly = true)
    public CompareView compare(Long userId, List<Long> rawIds) {
        List<Long> ids = rawIds == null ? List.of() : new ArrayList<>(new LinkedHashSet<>(rawIds));
        if (ids.size() < 2 || ids.size() > 4) {
            throw ApiException.badRequest("Choose between 2 and 4 candidates to compare.", "ids");
        }
        List<Owned> owned = ids.stream().map(id -> owned(userId, id, false)).toList();
        Long jobId = owned.get(0).job().getId();
        if (owned.stream().anyMatch(o -> !o.job().getId().equals(jobId))) {
            throw ApiException.badRequest("Candidates can only be compared for the same job.", "ids");
        }
        Job job = owned.get(0).job();
        List<Application> apps = owned.stream().map(Owned::application).toList();
        Map<Long, Assessment> assessments = assess(job, apps);
        Map<Long, StudentProfile> profiles = students.findAllById(apps.stream().map(Application::getStudentId).toList())
                .stream().collect(Collectors.toMap(StudentProfile::getId, Function.identity()));
        Map<Long, Integer> versions = resumes.findAllById(apps.stream().map(Application::getResumeId).toList())
                .stream().collect(Collectors.toMap(Resume::getId, Resume::getVersionNo));

        List<CompareCandidate> out = new ArrayList<>();
        for (Application a : apps) {
            StudentProfile sp = profiles.get(a.getStudentId());
            Assessment as = assessments.get(a.getId());
            int total = as.facts().required().size();
            out.add(new CompareCandidate(a.getId(), sp.getUser().getFullName(), sp.getDepartment(), sp.getGraduationYear(), sp.getCgpa(),
                    sp.getActiveBacklogs(), a.getStatus(), versions.getOrDefault(a.getResumeId(), 0), total - as.missingRequired().size(), total,
                    as.missingRequired(), as.facts().projects().size(), as.facts().internshipMonths(), as.facts().certifications(), as.scorecard()));
        }
        return new CompareView(job.getId(), job.getTitle(), assessments.get(apps.get(0).getId()).facts().required(), out);
    }

    /** The applicant list for one job, best match first. */
    @Transactional(readOnly = true)
    public PageResponse<RecruiterApplicationRow> ranked(Long userId, Long jobId, String status, String q, int page, int size) {
        if (jobId == null) {
            throw ApiException.badRequest("Choose a job to sort its applicants by match.", "jobId");
        }
        Job job = ownedJob(userId, jobId, false);
        List<RecruiterApplicationRow> all = new ArrayList<>();
        int p = 0;
        PageResponse<RecruiterApplicationRow> chunk;
        do {
            chunk = applicationService.recruiterList(userId, jobId, status, q, p++, 100);
            all.addAll(chunk.items());
        } while (p < chunk.totalPages() && all.size() < RANK_LIMIT);

        Map<Long, Application> apps = applications.findAllById(all.stream().map(RecruiterApplicationRow::applicationId).toList())
                .stream().collect(Collectors.toMap(Application::getId, Function.identity()));
        Map<Long, Assessment> assessments = assess(job, new ArrayList<>(apps.values()));

        List<RecruiterApplicationRow> sorted = all.stream().map(r -> withScore(r, assessments.get(r.applicationId()).scorecard().overall()))
                .sorted(Comparator.comparing(RecruiterApplicationRow::matchScore, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(RecruiterApplicationRow::appliedAt, Comparator.reverseOrder()))
                .toList();

        int pageSize = Math.min(Math.max(size, 1), 100);
        int pageNo = Math.max(page, 0);
        int from = Math.min(pageNo * pageSize, sorted.size());
        List<RecruiterApplicationRow> slice = sorted.subList(from, Math.min(from + pageSize, sorted.size()));
        return new PageResponse<>(slice, pageNo, pageSize, sorted.size(), (int) Math.ceil(sorted.size() / (double) pageSize));
    }

    // ------------------------------------------------------------------ bulk shortlisting

    /**
     * Applies one decision to many applicants. Deliberately NOT one big transaction: each candidate goes through the
     * normal status rules on its own, so one that cannot move (already rejected, not yours...) never blocks the rest.
     */
    public BulkResult bulkStatus(Long userId, List<Long> rawIds, ApplicationStatus status, String remarks) {
        recruiterService.requireApprovedRecruiter(userId);
        if (!BULK_TARGETS.contains(status)) {
            throw ApiException.badRequest("Bulk actions can set Under review, Shortlisted or Rejected.", "status");
        }
        if (status == ApplicationStatus.REJECTED && ProfileService.blankToNull(remarks) == null) {
            throw ApiException.badRequest("Please give feedback; the students will see it.", "remarks");
        }
        List<BulkItem> items = new ArrayList<>();
        for (Long id : new LinkedHashSet<>(rawIds)) {
            try {
                applicationService.changeStatus(userId, RoleName.RECRUITER, id, status, remarks);
                items.add(new BulkItem(id, true, "Updated"));
            } catch (ApiException e) {
                items.add(new BulkItem(id, false, e.getMessage()));
            }
        }
        int ok = (int) items.stream().filter(BulkItem::ok).count();
        return new BulkResult(ok, items.size() - ok, items);
    }

    // ------------------------------------------------------------------ internals

    /** Loads an application only if it belongs to the recruiter's company; anything else is a plain 404. */
    private Owned owned(Long userId, Long applicationId, boolean write) {
        RecruiterProfile rp = write ? recruiterService.requireApprovedRecruiter(userId) : recruiterService.requireRecruiter(userId);
        Application a = applications.findById(applicationId).orElseThrow(() -> ApiException.notFound("Application not found."));
        Job job = jobs.findById(a.getJobId()).orElseThrow(() -> ApiException.notFound("Application not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Application not found.");
        }
        return new Owned(a, job);
    }

    private Job ownedJob(Long userId, Long jobId, boolean write) {
        RecruiterProfile rp = write ? recruiterService.requireApprovedRecruiter(userId) : recruiterService.requireRecruiter(userId);
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Job not found.");
        }
        return job;
    }

    private static ReviewCriterion parseCode(String code) {
        try {
            return ReviewCriterion.valueOf(code == null ? "" : code.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("Unknown criterion: " + code, "code");
        }
    }

    private CriteriaView criteriaView(Long jobId, boolean isDefault) {
        Map<ReviewCriterion, Integer> w = weightsFor(jobId);
        return new CriteriaView(jobId, isDefault, java.util.Arrays.stream(ReviewCriterion.values())
                .map(c -> new CriterionWeight(c.name(), c.label(), w.get(c), c.autoScored())).toList());
    }

    private Map<ReviewCriterion, Integer> weightsFor(Long jobId) {
        EnumMap<ReviewCriterion, Integer> map = new EnumMap<>(ReviewCriterion.class);
        List<ReviewCriteria> rows = criteriaRepo.findByJobId(jobId);
        for (ReviewCriterion c : ReviewCriterion.values()) {
            map.put(c, rows.isEmpty() ? c.defaultWeight() : 0);
        }
        rows.forEach(r -> map.put(r.getCode(), r.getWeight()));
        return map;
    }

    /** Facts and scorecards for several applicants of ONE job, loaded with a handful of queries. */
    private Map<Long, Assessment> assess(Job job, List<Application> apps) {
        if (apps.isEmpty()) {
            return Map.of();
        }
        List<Long> studentIds = apps.stream().map(Application::getStudentId).distinct().toList();
        List<JobSkillView> jobSkillViews = jobSkills.findViews(List.of(job.getId()));
        List<String> required = jobSkillViews.stream().filter(JobSkillView::required).map(JobSkillView::name).toList();
        List<String> preferred = jobSkillViews.stream().filter(v -> !v.required()).map(JobSkillView::name).toList();
        Map<ReviewCriterion, Integer> weights = weightsFor(job.getId());

        Map<Long, Set<String>> skillsBy = studentSkills.findNames(studentIds).stream().collect(Collectors.groupingBy(StudentSkillName::studentId,
                Collectors.mapping(n -> n.name().toLowerCase(Locale.ROOT), Collectors.toSet())));
        Map<Long, List<Project>> projectsBy = projectRepo.findByStudentIdIn(studentIds).stream().collect(Collectors.groupingBy(Project::getStudentId));
        Map<Long, List<Internship>> internshipsBy = internshipRepo.findByStudentIdIn(studentIds).stream().collect(Collectors.groupingBy(Internship::getStudentId));
        Map<Long, Long> certsBy = certificationRepo.findByStudentIdIn(studentIds).stream().collect(Collectors.groupingBy(Certification::getStudentId, Collectors.counting()));
        Map<Long, StudentProfile> profiles = students.findAllById(studentIds).stream().collect(Collectors.toMap(StudentProfile::getId, Function.identity()));
        Map<Long, Map<ReviewCriterion, ApplicationScore>> manual = scoreRepo.findByApplicationIdIn(apps.stream().map(Application::getId).toList())
                .stream().collect(Collectors.groupingBy(ApplicationScore::getApplicationId,
                        Collectors.toMap(ApplicationScore::getCriterion, Function.identity())));

        LocalDate today = LocalDate.now();
        Map<Long, Assessment> result = new java.util.HashMap<>();
        for (Application a : apps) {
            StudentProfile sp = profiles.get(a.getStudentId());
            List<Internship> internships = internshipsBy.getOrDefault(a.getStudentId(), List.of());
            long months = internships.stream().filter(i -> i.getStartDate() != null).mapToLong(i -> Math.max(0,
                    ChronoUnit.MONTHS.between(i.getStartDate(), i.getEndDate() != null ? i.getEndDate() : today))).sum();
            Set<String> have = skillsBy.getOrDefault(a.getStudentId(), Set.of());
            Facts facts = new Facts(have, required, preferred,
                    projectsBy.getOrDefault(a.getStudentId(), List.of()).stream().map(p -> new ProjectFact(p.getTitle(), p.getTechStack(), p.getDescription())).toList(),
                    internships.size(), months, certsBy.getOrDefault(a.getStudentId(), 0L).intValue(),
                    sp != null && sp.getSummary() != null && !sp.getSummary().isBlank(),
                    sp != null && ((sp.getGithubUrl() != null && !sp.getGithubUrl().isBlank()) || (sp.getLinkedinUrl() != null && !sp.getLinkedinUrl().isBlank())),
                    true);

            Map<ReviewCriterion, ApplicationScore> mine = manual.getOrDefault(a.getId(), Map.of());
            List<ScoreLine> lines = new ArrayList<>();
            List<Weighted> weighted = new ArrayList<>();
            for (ReviewCriterion c : ReviewCriterion.values()) {
                var auto = scoring.score(c, facts);
                ApplicationScore m = mine.get(c);
                Integer manualScore = m == null ? null : m.getManualScore();
                Integer effective = manualScore != null ? manualScore : auto.score();
                int weight = weights.get(c);
                lines.add(new ScoreLine(c.name(), c.label(), weight, auto.score(), auto.reason(), manualScore,
                        m == null ? null : m.getManualReason(), effective));
                weighted.add(new Weighted(weight, effective));
            }
            var overall = scoring.overall(weighted);
            result.put(a.getId(), new Assessment(facts, new Scorecard(overall.score(), overall.coveragePercent(), lines),
                    ScoringService.missing(required, have), ScoringService.missing(preferred, have)));
        }
        return result;
    }

    private static Set<String> lower(List<String> values) {
        return values.stream().map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
    }

    private static RecruiterApplicationRow withScore(RecruiterApplicationRow r, Integer score) {
        return new RecruiterApplicationRow(r.applicationId(), r.jobId(), r.jobTitle(), r.studentName(), r.studentEmail(), r.department(),
                r.cgpa(), r.graduationYear(), r.status(), r.appliedAt(), r.resumeVersion(), r.allowedActions(), score);
    }
}
