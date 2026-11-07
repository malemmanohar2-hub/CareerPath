package com.campushire.mapper;

import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.JobSkillView;
import com.campushire.dto.JobDtos.JobSummary;
import com.campushire.dto.JobDtos.RoundResponse;
import com.campushire.entity.Company;
import com.campushire.entity.Job;
import com.campushire.entity.JobRound;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRoundRepository;
import com.campushire.repository.JobSkillRepository;
import com.campushire.service.EligibilityService;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Builds job responses in batches (a handful of queries per page, not per job). */
@Component
@RequiredArgsConstructor
public class JobAssembler {

    private final CompanyRepository companies;
    private final JobSkillRepository jobSkills;
    private final JobRoundRepository rounds;
    private final ApplicationRepository applications;

    /** withCounts = include the application count (recruiter/admin views only). */
    public List<JobResponse> toResponses(List<Job> jobs, boolean withCounts) {
        if (jobs.isEmpty()) {
            return List.of();
        }
        List<Long> ids = jobs.stream().map(Job::getId).toList();
        Map<Long, String> companyNames = companies.findAllById(jobs.stream().map(Job::getCompanyId).distinct().toList())
                .stream().collect(Collectors.toMap(Company::getId, Company::getName));
        Map<Long, List<JobSkillView>> skillsByJob = jobSkills.findViews(ids).stream().collect(Collectors.groupingBy(JobSkillView::jobId));
        Map<Long, List<JobRound>> roundsByJob = rounds.findByJobIdInOrderByJobIdAscRoundNoAsc(ids).stream().collect(Collectors.groupingBy(JobRound::getJobId));
        Map<Long, Long> counts = withCounts ? countByJob(ids) : Map.of();

        return jobs.stream().map(j -> {
            List<JobSkillView> sk = skillsByJob.getOrDefault(j.getId(), List.of());
            return new JobResponse(j.getId(), j.getCompanyId(), companyNames.getOrDefault(j.getCompanyId(), ""), j.getTitle(),
                    j.getDescription(), j.getJobType(), j.getLocation(), j.getWorkMode(), j.getSalaryMinLpa(), j.getSalaryMaxLpa(),
                    j.getMinCgpa(), j.getMaxActiveBacklogs(), j.getGraduationYear(),
                    EligibilityService.splitDepartments(j.getAllowedDepartments()), j.getOpenings(), j.getApplicationDeadline(),
                    j.getStatus(), j.getPublishedAt(),
                    sk.stream().filter(JobSkillView::required).map(JobSkillView::name).toList(),
                    sk.stream().filter(s -> !s.required()).map(JobSkillView::name).toList(),
                    roundsByJob.getOrDefault(j.getId(), List.of()).stream()
                            .map(r -> new RoundResponse(r.getRoundNo(), r.getRoundType(), r.getDescription())).toList(),
                    withCounts ? counts.getOrDefault(j.getId(), 0L) : null, j.getCreatedAt());
        }).toList();
    }

    public JobResponse toResponse(Job job, boolean withCounts) {
        return toResponses(List.of(job), withCounts).get(0);
    }

    public List<JobSummary> toSummaries(List<Job> jobs) {
        Map<Long, Long> counts = jobs.isEmpty() ? Map.of() : countByJob(jobs.stream().map(Job::getId).toList());
        return jobs.stream().map(j -> new JobSummary(j.getId(), j.getTitle(), j.getJobType(), j.getLocation(), j.getStatus(),
                j.getApplicationDeadline(), j.getOpenings(), counts.getOrDefault(j.getId(), 0L), j.getPublishedAt(), j.getCreatedAt())).toList();
    }

    private Map<Long, Long> countByJob(Collection<Long> ids) {
        Map<Long, Long> out = new HashMap<>();
        for (Object[] row : applications.countsByJob(ids)) {
            out.put((Long) row[0], (Long) row[1]);
        }
        return out;
    }
}
