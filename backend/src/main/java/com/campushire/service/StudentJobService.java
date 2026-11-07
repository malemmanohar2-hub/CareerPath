package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.JobDtos.CompanyCard;
import com.campushire.dto.JobDtos.CompanyProfileView;
import com.campushire.dto.JobDtos.EligibilityResult;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.StudentJobSummary;
import com.campushire.dto.JobDtos.StudentJobView;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Job;
import com.campushire.entity.SavedJob;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.exception.ApiException;
import com.campushire.mapper.JobAssembler;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.SavedJobRepository;
import com.campushire.repository.StudentSkillRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What a student sees of jobs. Eligibility is always computed here on the server, per student. */
@Service
@RequiredArgsConstructor
public class StudentJobService {

    private static final Set<String> TYPES = Set.of("FULL_TIME", "INTERNSHIP", "INTERNSHIP_PPO", "CONTRACT");
    private static final Set<String> MODES = Set.of("ONSITE", "REMOTE", "HYBRID");
    private static final int ELIGIBLE_SCAN_LIMIT = 200;
    private static final BigDecimal MAX_SALARY = new BigDecimal("1000");
    private static final int SIMILAR_LIMIT = 3;

    private final ProfileService profileService;
    private final JobRepository jobs;
    private final ApplicationRepository applications;
    private final StudentSkillRepository studentSkills;
    private final CompanyRepository companies;
    private final EligibilityService eligibility;
    private final JobAssembler assembler;
    private final com.campushire.repository.InterviewRepository interviewRepo;
    private final com.campushire.repository.OfferRepository offerRepo;
    private final SavedJobRepository savedJobs;

    @Transactional(readOnly = true)
    public PageResponse<StudentJobView> browse(Long userId, String q, String type, String mode, String sort, BigDecimal minSalary,
                                               Integer postedWithinDays, int page, int size) {
        StudentProfile student = profileService.requireStudent(userId);
        if (minSalary != null && (minSalary.signum() < 0 || minSalary.compareTo(MAX_SALARY) > 0)) {
            throw ApiException.badRequest("Minimum salary must be between 0 and 1000 LPA.", "minSalary");
        }
        if (postedWithinDays != null && (postedWithinDays < 1 || postedWithinDays > 365)) {
            throw ApiException.badRequest("Posted within must be between 1 and 365 days.", "postedWithinDays");
        }
        Instant now = Instant.now();
        Instant since = postedWithinDays == null ? null : now.minus(postedWithinDays, ChronoUnit.DAYS);
        Page<Job> result = jobs.searchOpen(like(q), pick(type, TYPES, "type"), pick(mode, MODES, "mode"), minSalary, since, now,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50), sortFor(sort)));
        List<StudentJobView> items = views(student, result.getContent());
        return new PageResponse<>(items, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public StudentJobView detail(Long userId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        boolean applied = applications.existsByStudentIdAndJobId(student.getId(), jobId);
        // drafts and archived jobs are invisible; closed jobs stay visible to students who applied
        boolean visible = job.getStatus() == com.campushire.entity.enums.JobStatus.PUBLISHED
                || (applied && job.getStatus() != com.campushire.entity.enums.JobStatus.DRAFT);
        if (!visible || !companyApproved(job.getCompanyId())) {
            throw ApiException.notFound("Job not found.");
        }
        return views(student, List.of(job)).get(0);
    }

    /** Spec: GET /api/students/eligible-jobs. Only jobs the server says the student is ELIGIBLE for. */
    @Transactional(readOnly = true)
    public List<StudentJobView> eligible(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<Job> open = jobs.findAllOpen(Instant.now(), PageRequest.of(0, ELIGIBLE_SCAN_LIMIT));
        return views(student, open).stream()
                .filter(v -> EligibilityService.ELIGIBLE.equals(v.eligibility().status()) && v.applicationId() == null).toList();
    }

    @Transactional(readOnly = true)
    public StudentJobSummary summary(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<Job> open = jobs.findAllOpen(Instant.now(), PageRequest.of(0, ELIGIBLE_SCAN_LIMIT));
        long eligible = views(student, open).stream()
                .filter(v -> EligibilityService.ELIGIBLE.equals(v.eligibility().status()) && v.applicationId() == null).count();
        return new StudentJobSummary(jobs.countOpen(Instant.now()), eligible, applications.countByStudentId(student.getId()),
                applications.countByStudentIdAndStatus(student.getId(), ApplicationStatus.SHORTLISTED),
                interviewRepo.countUpcomingForStudent(student.getId(), Instant.now()),
                offerRepo.countOpenForStudent(student.getId(), Instant.now()), offerRepo.countAcceptedForStudent(student.getId()));
    }

    /** Eligibility for one job; also used by the apply endpoint so both always agree. */
    @Transactional(readOnly = true)
    public EligibilityResult evaluate(StudentProfile student, Job job) {
        return views(student, List.of(job)).get(0).eligibility();
    }

    // ------------------------------------------------------------------ saved jobs

    /** Bookmark a job the student can currently see. Saving twice is harmless. */
    @Transactional
    public void save(Long userId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        boolean open = job.getStatus() == com.campushire.entity.enums.JobStatus.PUBLISHED && companyApproved(job.getCompanyId());
        if (!open) {
            throw ApiException.notFound("Job not found.");
        }
        if (!savedJobs.existsByStudentIdAndJobId(student.getId(), jobId)) {
            SavedJob s = new SavedJob();
            s.setStudentId(student.getId());
            s.setJobId(jobId);
            savedJobs.save(s);
        }
    }

    /** Remove a bookmark. Removing one that is not there is harmless. */
    @Transactional
    public void unsave(Long userId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        savedJobs.deleteByStudentAndJob(student.getId(), jobId);
    }

    /** The student's bookmarks, newest first. Jobs that have since closed are included so the student can see why they went. */
    @Transactional(readOnly = true)
    public List<StudentJobView> saved(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<Long> ids = savedJobs.findByStudentIdOrderBySavedAtDescIdDesc(student.getId()).stream().map(SavedJob::getJobId).toList();
        Map<Long, Job> byId = jobs.findAllById(ids).stream().collect(Collectors.toMap(Job::getId, j -> j));
        List<Job> ordered = ids.stream().map(byId::get).filter(java.util.Objects::nonNull).toList();
        return views(student, ordered);
    }

    // ------------------------------------------------------------------ similar jobs

    private record Scored(Job job, int score) {}

    /** Up to three other open jobs that share required skills, the company, the type or the location with this one. */
    @Transactional(readOnly = true)
    public List<StudentJobView> similar(Long userId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        Job base = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        if (base.getStatus() == com.campushire.entity.enums.JobStatus.DRAFT || !companyApproved(base.getCompanyId())) {
            throw ApiException.notFound("Job not found.");
        }
        List<Job> candidates = jobs.findAllOpen(Instant.now(), PageRequest.of(0, ELIGIBLE_SCAN_LIMIT)).stream()
                .filter(j -> !j.getId().equals(jobId)).toList();
        if (candidates.isEmpty()) {
            return List.of();
        }
        List<Job> all = new ArrayList<>(candidates);
        all.add(base);
        Map<Long, JobResponse> responses = assembler.toResponses(all, false).stream().collect(Collectors.toMap(JobResponse::id, r -> r));
        Set<String> baseSkills = lower(responses.get(jobId).requiredSkills());
        List<Job> top = candidates.stream().map(j -> {
            int score = 3 * (int) lower(responses.get(j.getId()).requiredSkills()).stream().filter(baseSkills::contains).count();
            score += j.getCompanyId().equals(base.getCompanyId()) ? 2 : 0;
            score += j.getJobType().equals(base.getJobType()) ? 1 : 0;
            score += base.getLocation() != null && base.getLocation().equalsIgnoreCase(j.getLocation()) ? 1 : 0;
            return new Scored(j, score);
        }).filter(s -> s.score() >= 2).sorted(Comparator.comparingInt(Scored::score).reversed()
                .thenComparing(s -> s.job().getApplicationDeadline())).limit(SIMILAR_LIMIT).map(Scored::job).toList();
        return views(student, top);
    }

    // ------------------------------------------------------------------ companies

    @Transactional(readOnly = true)
    public PageResponse<CompanyCard> companies(String q, int page, int size) {
        Page<Company> result = companies.searchApproved(like(q), PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50)));
        Map<Long, Long> open = openCounts(result.getContent().stream().map(Company::getId).toList());
        List<CompanyCard> items = result.getContent().stream().map(c -> card(c, open.getOrDefault(c.getId(), 0L))).toList();
        return new PageResponse<>(items, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public CompanyProfileView company(Long userId, Long companyId) {
        StudentProfile student = profileService.requireStudent(userId);
        Company c = companies.findById(companyId).filter(x -> x.getVerificationStatus() == CompanyStatus.APPROVED)
                .orElseThrow(() -> ApiException.notFound("Company not found."));
        List<Job> open = jobs.findOpenForCompany(companyId, Instant.now(), PageRequest.of(0, ELIGIBLE_SCAN_LIMIT));
        return new CompanyProfileView(card(c, open.size()), views(student, open));
    }

    private Map<Long, Long> openCounts(List<Long> companyIds) {
        if (companyIds.isEmpty()) {
            return Map.of();
        }
        return jobs.countOpenByCompany(companyIds, Instant.now()).stream().collect(Collectors.toMap(r -> (Long) r[0], r -> (Long) r[1]));
    }

    private static CompanyCard card(Company c, long openJobs) {
        return new CompanyCard(c.getId(), c.getName(), c.getIndustry(), c.getSizeRange(), c.getHeadquarters(), c.getWebsite(),
                c.getDescription(), openJobs);
    }

    private static Set<String> lower(List<String> names) {
        return names.stream().map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
    }

    /** Soonest deadline (the default), newest first or highest salary; the id keeps paging stable. */
    private static Sort sortFor(String sort) {
        String s = sort == null ? "" : sort.toLowerCase(Locale.ROOT);
        return switch (s) {
            case "", "deadline" -> Sort.by(Sort.Order.asc("applicationDeadline"), Sort.Order.asc("id"));
            case "newest" -> Sort.by(Sort.Order.desc("publishedAt"), Sort.Order.desc("id"));
            case "salary" -> Sort.by(Sort.Order.desc("salaryMaxLpa"), Sort.Order.asc("applicationDeadline"), Sort.Order.asc("id"));
            default -> throw ApiException.badRequest("Invalid sort. Use deadline, newest or salary.", "sort");
        };
    }

    // ------------------------------------------------------------------ internals

    private List<StudentJobView> views(StudentProfile student, List<Job> list) {
        if (list.isEmpty()) {
            return List.of();
        }
        Set<String> have = studentSkills.findViews(student.getId()).stream().map(SkillResponse::name)
                .map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        Map<Long, Application> mine = applications.findByStudentIdAndJobIdIn(student.getId(), list.stream().map(Job::getId).toList())
                .stream().collect(Collectors.toMap(Application::getJobId, a -> a));
        Set<Long> saved = savedJobs.findSavedJobIds(student.getId(), list.stream().map(Job::getId).toList());
        List<JobResponse> responses = assembler.toResponses(list, false);
        Instant now = Instant.now();
        return java.util.stream.IntStream.range(0, list.size()).mapToObj(i -> {
            Job job = list.get(i);
            JobResponse r = responses.get(i);
            EligibilityResult e = eligibility.evaluate(job, student, have, r.requiredSkills(), r.preferredSkills(), now);
            Application a = mine.get(job.getId());
            return new StudentJobView(r, e, a == null ? null : a.getId(), a == null ? null : a.getStatus(), saved.contains(job.getId()));
        }).toList();
    }

    private boolean companyApproved(Long companyId) {
        return companies.findById(companyId).map(c -> c.getVerificationStatus() == CompanyStatus.APPROVED).orElse(false);
    }

    private static String like(String q) {
        return q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
    }

    private static String pick(String value, Set<String> allowed, String field) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String v = value.toUpperCase(Locale.ROOT);
        if (!allowed.contains(v)) {
            throw ApiException.badRequest("Invalid " + field + " filter.", field);
        }
        return v;
    }
}
