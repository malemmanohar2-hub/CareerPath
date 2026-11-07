package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.JobDtos.JobRequest;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.JobSummary;
import com.campushire.dto.JobDtos.RoundRequest;
import com.campushire.entity.Job;
import com.campushire.entity.JobRound;
import com.campushire.entity.JobSkill;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.JobStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.mapper.JobAssembler;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.JobRoundRepository;
import com.campushire.repository.JobSkillRepository;
import com.campushire.repository.UserRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Job postings. Recruiters work only on jobs of their own APPROVED company; every job is looked up by
 * (id, companyId) so another company's job id returns "not found".
 */
@Service
@RequiredArgsConstructor
public class JobService {

    private final RecruiterService recruiterService;
    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final JobRoundRepository rounds;
    private final ApplicationRepository applications;
    private final SkillService skills;
    private final JobAssembler assembler;
    private final UserRepository users;
    private final EmailService email;
    private final AuditService audit;
    private final JobAlertService jobAlerts;

    // ------------------------------------------------------------------ recruiter

    @Transactional
    public JobResponse create(Long userId, JobRequest r) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        validate(r);
        requireFutureDeadline(r.applicationDeadline());
        Job job = new Job();
        job.setCompanyId(rp.getCompany().getId());
        job.setPostedBy(userId);
        job.setStatus(JobStatus.DRAFT);
        apply(job, r);
        jobs.save(job);
        replaceSkillsAndRounds(job.getId(), r);
        audit.log(userId, "JOB_CREATED", "JOB", job.getId(), null);
        return assembler.toResponse(job, true);
    }

    @Transactional
    public JobResponse update(Long userId, Long id, JobRequest r) {
        Job job = ownJob(userId, id);
        if (job.getStatus() == JobStatus.ARCHIVED) {
            throw ApiException.conflict("Archived jobs cannot be edited.", null);
        }
        validate(r);
        if (!Objects.equals(job.getApplicationDeadline(), r.applicationDeadline())) {
            requireFutureDeadline(r.applicationDeadline());
        }
        if (applications.countByJobId(job.getId()) > 0 && criteriaChanged(job, r)) {
            throw ApiException.conflict("Eligibility criteria cannot be changed after students have applied. "
                    + "Close this job and post a new one instead.", null);
        }
        apply(job, r);
        replaceSkillsAndRounds(job.getId(), r);
        audit.log(userId, "JOB_UPDATED", "JOB", job.getId(), null);
        return assembler.toResponse(job, true);
    }

    /**
     * A new DRAFT copy of one of the company's jobs (any status), for posting a similar role again.
     * The deadline is kept if it is still ahead, otherwise moved 30 days out so the copy is valid.
     */
    @Transactional
    public JobResponse duplicate(Long userId, Long id) {
        Job source = ownJobReadOnly(userId, id);
        JobResponse r = assembler.toResponse(source, false);
        Instant deadline = r.applicationDeadline().isAfter(Instant.now()) ? r.applicationDeadline()
                : Instant.now().plus(30, java.time.temporal.ChronoUnit.DAYS);
        String suffix = " (copy)";
        String title = r.title().length() + suffix.length() > 150 ? r.title().substring(0, 150 - suffix.length()) + suffix : r.title() + suffix;
        JobRequest copy = new JobRequest(title, r.description(), r.jobType(), r.location(), r.workMode(), r.salaryMinLpa(), r.salaryMaxLpa(),
                r.minCgpa(), r.maxActiveBacklogs(), r.graduationYear(), r.allowedDepartments(), r.openings(), deadline,
                r.requiredSkills(), r.preferredSkills(),
                r.rounds().stream().map(x -> new RoundRequest(x.roundType(), x.description())).toList());
        return create(userId, copy);
    }

    @Transactional(readOnly = true)
    public JobResponse get(Long userId, Long id) {
        return assembler.toResponse(ownJobReadOnly(userId, id), true);
    }

    /** Dashboard counts for the recruiter's own company (every status key present, zero-filled). */
    @Transactional(readOnly = true)
    public com.campushire.dto.JobDtos.RecruiterSummary summary(Long userId) {
        Long companyId = recruiterService.requireRecruiter(userId).getCompany().getId();
        Map<String, Long> jobsByStatus = new LinkedHashMap<>();
        for (JobStatus s : JobStatus.values()) jobsByStatus.put(s.name(), 0L);
        for (Object[] row : jobs.countByStatusForCompany(companyId)) jobsByStatus.put(((JobStatus) row[0]).name(), (Long) row[1]);

        Map<String, Long> appsByStatus = new LinkedHashMap<>();
        for (var s : com.campushire.entity.enums.ApplicationStatus.values()) appsByStatus.put(s.name(), 0L);
        for (Object[] row : applications.countByStatusForCompany(companyId)) {
            appsByStatus.put(((com.campushire.entity.enums.ApplicationStatus) row[0]).name(), (Long) row[1]);
        }
        return new com.campushire.dto.JobDtos.RecruiterSummary(jobsByStatus, appsByStatus,
                jobsByStatus.values().stream().mapToLong(Long::longValue).sum(),
                appsByStatus.values().stream().mapToLong(Long::longValue).sum());
    }

    @Transactional(readOnly = true)
    public PageResponse<JobSummary> list(Long userId, String status, String q, int page, int size) {
        RecruiterProfile rp = recruiterService.requireRecruiter(userId); // listing own jobs stays possible after suspension
        var result = jobs.searchForCompany(rp.getCompany().getId(), parseStatus(status), like(q), pageable(page, size));
        return new PageResponse<>(assembler.toSummaries(result.getContent()), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    /** DRAFT -> PUBLISHED, PUBLISHED -> CLOSED, CLOSED -> PUBLISHED (reopen), DRAFT/CLOSED -> ARCHIVED. */
    @Transactional
    public JobResponse changeStatus(Long userId, Long id, JobStatus target) {
        Job job = ownJob(userId, id);
        transition(job, target);
        audit.log(userId, "JOB_" + target.name(), "JOB", job.getId(), null);
        if (target == JobStatus.PUBLISHED) {
            notifyAdminsOfPublication(job);
            jobAlerts.sendForPublishedJob(job); // optional alerts to eligible students; swallows its own failures
        }
        return assembler.toResponse(job, true);
    }

    @Transactional
    public void delete(Long userId, Long id) {
        Job job = ownJob(userId, id);
        if (job.getStatus() != JobStatus.DRAFT || applications.countByJobId(job.getId()) > 0) {
            throw ApiException.conflict("Only draft jobs without applications can be deleted. Close or archive it instead.", null);
        }
        jobSkills.deleteAllForJob(job.getId());
        rounds.deleteAllForJob(job.getId());
        jobs.deleteById(job.getId());
        audit.log(userId, "JOB_DELETED", "JOB", id, null);
    }

    // ------------------------------------------------------------------ admin monitoring

    @Transactional(readOnly = true)
    public PageResponse<JobResponse> adminList(String status, String q, int page, int size) {
        var result = jobs.searchAll(parseStatus(status), like(q), pageable(page, size));
        return new PageResponse<>(assembler.toResponses(result.getContent(), true), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    /** The placement office can close or archive any posting (it cannot publish on behalf of a company). */
    @Transactional
    public JobResponse adminChangeStatus(Long adminId, Long id, JobStatus target, String ip) {
        if (target != JobStatus.CLOSED && target != JobStatus.ARCHIVED) {
            throw ApiException.badRequest("The placement office can only close or archive a job.", "status");
        }
        Job job = jobs.findById(id).orElseThrow(() -> ApiException.notFound("Job not found."));
        transition(job, target);
        audit.log(adminId, "ADMIN_JOB_" + target.name(), "JOB", job.getId(), ip);
        return assembler.toResponse(job, true);
    }

    // ------------------------------------------------------------------ internals

    private void transition(Job job, JobStatus target) {
        JobStatus from = job.getStatus();
        boolean ok = switch (target) {
            case PUBLISHED -> from == JobStatus.DRAFT || from == JobStatus.CLOSED;
            case CLOSED -> from == JobStatus.PUBLISHED;
            case ARCHIVED -> from == JobStatus.DRAFT || from == JobStatus.CLOSED;
            case DRAFT -> false;
        };
        if (!ok) {
            throw ApiException.conflict("A " + from.name().toLowerCase(Locale.ROOT) + " job cannot be changed to "
                    + target.name().toLowerCase(Locale.ROOT) + ".", null);
        }
        if (target == JobStatus.PUBLISHED) {
            requireFutureDeadline(job.getApplicationDeadline());
            if (job.getPublishedAt() == null) {
                job.setPublishedAt(Instant.now());
            }
        }
        job.setStatus(target);
    }

    private void notifyAdminsOfPublication(Job job) {
        for (User admin : users.findByRole_NameAndStatus(RoleName.ADMIN, UserStatus.ACTIVE)) {
            email.queue(admin, "JOB_PUBLISHED", "CampusHire: new job published - " + job.getTitle(),
                    "Dear " + admin.getFullName() + ",\n\nA new job \"" + job.getTitle()
                            + "\" has been published. You can monitor it under Job Management in CampusHire.\n\n"
                            + "Regards,\nCampusHire", "jobpub:" + job.getId() + ":" + admin.getId());
        }
    }

    private Job ownJob(Long userId, Long id) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        return jobs.findByIdAndCompanyId(id, rp.getCompany().getId()).orElseThrow(() -> ApiException.notFound("Job not found."));
    }

    private Job ownJobReadOnly(Long userId, Long id) {
        RecruiterProfile rp = recruiterService.requireRecruiter(userId);
        return jobs.findByIdAndCompanyId(id, rp.getCompany().getId()).orElseThrow(() -> ApiException.notFound("Job not found."));
    }

    private void apply(Job job, JobRequest r) {
        job.setTitle(r.title().trim());
        job.setDescription(r.description().trim());
        job.setJobType(r.jobType());
        job.setLocation(ProfileService.blankToNull(r.location()));
        job.setWorkMode(r.workMode());
        job.setSalaryMinLpa(r.salaryMinLpa());
        job.setSalaryMaxLpa(r.salaryMaxLpa());
        job.setMinCgpa(r.minCgpa());
        job.setMaxActiveBacklogs(r.maxActiveBacklogs());
        job.setGraduationYear(r.graduationYear());
        job.setAllowedDepartments(departmentsToCsv(r.allowedDepartments()));
        job.setOpenings(r.openings());
        job.setApplicationDeadline(r.applicationDeadline());
    }

    private void replaceSkillsAndRounds(Long jobId, JobRequest r) {
        jobSkills.deleteAllForJob(jobId);
        rounds.deleteAllForJob(jobId);
        Map<Integer, Boolean> wanted = new LinkedHashMap<>(); // skillId -> required (required wins over preferred)
        for (String name : nullToEmpty(r.preferredSkills())) {
            wanted.putIfAbsent(skills.resolve(name, "preferredSkills").getId(), false);
        }
        for (String name : nullToEmpty(r.requiredSkills())) {
            wanted.put(skills.resolve(name, "requiredSkills").getId(), true);
        }
        wanted.forEach((skillId, required) -> jobSkills.save(new JobSkill(jobId, skillId, required)));
        int no = 1;
        for (RoundRequest rr : nullToEmpty(r.rounds())) {
            JobRound round = new JobRound();
            round.setJobId(jobId);
            round.setRoundNo(no++);
            round.setRoundType(rr.roundType());
            round.setDescription(ProfileService.blankToNull(rr.description()));
            rounds.save(round);
        }
        jobSkills.flush();
    }

    private boolean criteriaChanged(Job job, JobRequest r) {
        Set<String> oldRequired = jobSkills.findViews(List.of(job.getId())).stream().filter(s -> s.required())
                .map(s -> s.name().toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        Set<String> newRequired = nullToEmpty(r.requiredSkills()).stream().map(s -> s.trim().toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        Set<String> oldDepts = EligibilityService.splitDepartments(job.getAllowedDepartments()).stream().map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        Set<String> newDepts = nullToEmpty(r.allowedDepartments()).stream().map(s -> s.trim().toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        return job.getMinCgpa().compareTo(r.minCgpa()) != 0
                || job.getMaxActiveBacklogs() != r.maxActiveBacklogs()
                || !Objects.equals(job.getGraduationYear(), r.graduationYear())
                || !oldDepts.equals(newDepts)
                || !oldRequired.equals(newRequired);
    }

    private static void validate(JobRequest r) {
        if (r.salaryMinLpa() != null && r.salaryMaxLpa() != null && r.salaryMaxLpa().compareTo(r.salaryMinLpa()) < 0) {
            throw ApiException.badRequest("Maximum salary cannot be lower than the minimum.", "salaryMaxLpa");
        }
    }

    private static void requireFutureDeadline(Instant deadline) {
        if (deadline == null || !deadline.isAfter(Instant.now())) {
            throw ApiException.badRequest("The application deadline must be in the future.", "applicationDeadline");
        }
    }

    private static String departmentsToCsv(List<String> depts) {
        List<String> clean = new ArrayList<>(nullToEmpty(depts).stream().map(String::trim).filter(s -> !s.isEmpty()).distinct().toList());
        return clean.isEmpty() ? null : String.join(",", clean);
    }

    private static <T> List<T> nullToEmpty(List<T> list) {
        return list == null ? List.of() : list;
    }

    private static JobStatus parseStatus(String s) {
        if (s == null || s.isBlank()) {
            return null;
        }
        try {
            return JobStatus.valueOf(s.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("Invalid status filter: " + s, "status");
        }
    }

    private static String like(String q) {
        return q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
    }

    private static Pageable pageable(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
    }
}
