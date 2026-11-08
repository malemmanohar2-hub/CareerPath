package com.campushire.service;

import com.campushire.dto.BestFitDtos;
import com.campushire.dto.BestFitDtos.BestFitItem;
import com.campushire.dto.BestFitDtos.BestFitResponse;
import com.campushire.dto.JobDtos.JobSkillView;
import com.campushire.dto.ReviewDtos.StudentSkillName;
import com.campushire.entity.Job;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.JobStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.JobSkillRepository;
import com.campushire.repository.StudentSkillRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "Which students fit this job best?" for a company. Only students candidate search could show are considered (one shared rule in
 * {@link CandidateService}); the score is the shared {@link MatchScore} formula, eligibility comes from the same
 * {@link EligibilityService} the apply endpoint uses. Everything is computed in memory from a handful of bulk queries, and every view is audited.
 */
@Service
@RequiredArgsConstructor
public class BestFitService {

    private final RecruiterService recruiterService;
    private final CandidateService candidates;
    private final EligibilityService eligibility;
    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final StudentSkillRepository studentSkills;
    private final ApplicationRepository applications;
    private final EmailLogRepository emailLogs;
    private final AuditService audit;

    @Transactional
    public BestFitResponse bestFit(Long userId, Long jobId, int limit, int minScore) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        if (limit < 1 || limit > BestFitDtos.MAX_LIMIT) {
            throw ApiException.badRequest("limit must be between 1 and " + BestFitDtos.MAX_LIMIT + ".", "limit");
        }
        if (minScore < 0 || minScore > 100) {
            throw ApiException.badRequest("minScore must be between 0 and 100.", "minScore");
        }
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Job not found."); // never reveal another company's job
        }
        Instant now = Instant.now();
        if (job.getStatus() != JobStatus.PUBLISHED || !job.getApplicationDeadline().isAfter(now)) {
            // the invite endpoint has the same rule, so there is nobody a company could act on
            throw ApiException.conflict("Best-fit candidates are available for published jobs that are still open for applications.", "jobId");
        }

        List<JobSkillView> wanted = jobSkills.findViews(List.of(jobId));
        List<String> required = wanted.stream().filter(JobSkillView::required).map(JobSkillView::name).toList();
        List<String> preferred = wanted.stream().filter(s -> !s.required()).map(JobSkillView::name).toList();

        List<StudentProfile> visible = candidates.visibleProfiles();
        List<Long> ids = visible.stream().map(StudentProfile::getId).toList();
        Map<Long, Set<String>> skillsBy = ids.isEmpty() ? Map.of() : studentSkills.findNames(ids).stream()
                .collect(Collectors.groupingBy(StudentSkillName::studentId,
                        Collectors.mapping(n -> n.name().toLowerCase(Locale.ROOT), Collectors.toSet())));

        List<BestFitItem> scored = new ArrayList<>();
        for (StudentProfile sp : visible) {
            Set<String> have = skillsBy.getOrDefault(sp.getId(), Set.of());
            boolean eligible = EligibilityService.ELIGIBLE.equals(eligibility.evaluate(job, sp, have, required, preferred, now).status());
            BestFitItem item = rank(sp, have, required, preferred, eligible);
            if (item.score() >= minScore) {
                scored.add(item);
            }
        }
        scored.sort(byFit());
        List<BestFitItem> top = scored.size() > limit ? new ArrayList<>(scored.subList(0, limit)) : scored;
        Map<Long, String> emailOf = visible.stream().collect(Collectors.toMap(StudentProfile::getId, sp -> sp.getUser().getEmail())); // internal only, never returned
        List<BestFitItem> items = flag(job, top, emailOf);

        audit.log(userId, "BEST_FIT_VIEWED", "JOB", jobId, null);
        return new BestFitResponse(job.getId(), job.getTitle(), now, visible.size(), items);
    }

    // ------------------------------------------------------------------ scoring and ordering (pure, unit-testable)

    /** Scores one student against the job's skills. {@code haveLower} are the student's skill names in lower case. */
    static BestFitItem rank(StudentProfile sp, Set<String> haveLower, List<String> required, List<String> preferred, boolean eligible) {
        List<String> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        int requiredHave = 0;
        int preferredHave = 0;
        for (String s : required) {
            if (haveLower.contains(s.toLowerCase(Locale.ROOT))) { matched.add(s); requiredHave++; } else { missing.add(s); }
        }
        for (String s : preferred) {
            if (haveLower.contains(s.toLowerCase(Locale.ROOT))) { matched.add(s); preferredHave++; } else { missing.add(s); }
        }
        int score = MatchScore.score(requiredHave, required.size(), preferredHave, preferred.size(), eligible);
        return new BestFitItem(sp.getId(), sp.getUser().getFullName(), sp.getDepartment(), sp.getGraduationYear(), sp.getCgpa(),
                score, MatchScore.verdict(score), matched, missing, eligible, false, false);
    }

    /** Score high to low, then CGPA high to low (unknown last), then name (case-insensitive), then id so the order is always the same. */
    static Comparator<BestFitItem> byFit() {
        return Comparator.comparingInt(BestFitItem::score).reversed()
                .thenComparing(BestFitItem::cgpa, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(i -> i.name() == null ? "" : i.name(), String.CASE_INSENSITIVE_ORDER)
                .thenComparing(BestFitItem::profileId);
    }

    // ------------------------------------------------------------------ flags for the returned page only

    private List<BestFitItem> flag(Job job, List<BestFitItem> top, Map<Long, String> emailOf) {
        if (top.isEmpty()) {
            return top;
        }
        List<Long> ids = top.stream().map(BestFitItem::profileId).toList();
        Set<Long> applied = new HashSet<>(applications.findAppliedStudentIds(job.getId(), ids));
        // "One invitation per student per job" is stored as an email log keyed invite:{jobId}:{profileId} (see CandidateService.invite).
        Set<String> keys = ids.stream().map(id -> CandidateService.inviteKey(job.getId(), id)).collect(Collectors.toSet());
        Set<String> addresses = ids.stream().map(emailOf::get).collect(Collectors.toSet());
        Set<String> invited = new HashSet<>(emailLogs.findExistingKeys(addresses, keys));
        return top.stream().map(i -> i.withFlags(applied.contains(i.profileId()), invited.contains(CandidateService.inviteKey(job.getId(), i.profileId())))).toList();
    }
}
