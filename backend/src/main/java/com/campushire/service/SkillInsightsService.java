package com.campushire.service;

import com.campushire.dto.AdvancedDtos.DemandSkill;
import com.campushire.dto.AdvancedDtos.SkillCount;
import com.campushire.dto.AdvancedDtos.SkillInsights;
import com.campushire.dto.JobDtos.JobSkillView;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.repository.JobRepository;
import com.campushire.repository.JobSkillRepository;
import com.campushire.repository.StudentSkillRepository;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Which skills the open jobs ask for most, and how the student's own skill list lines up with them. */
@Service
@RequiredArgsConstructor
public class SkillInsightsService {

    static final int IN_DEMAND = 10;
    static final int TOP = 5;
    private static final int SCAN_LIMIT = 500;

    private final ProfileService profileService;
    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final StudentSkillRepository studentSkills;

    @Transactional(readOnly = true)
    public SkillInsights skills(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<SkillResponse> mine = studentSkills.findViews(student.getId());
        Set<String> have = mine.stream().map(s -> s.name().toLowerCase(Locale.ROOT)).collect(Collectors.toSet());

        // published jobs whose deadline is still ahead: exactly the jobs a student can apply to today
        Instant now = Instant.now();
        List<Job> open = jobs.findAllOpen(now, PageRequest.of(0, SCAN_LIMIT));
        Map<String, Integer> counts = new LinkedHashMap<>();
        Map<String, String> display = new LinkedHashMap<>();
        if (!open.isEmpty()) {
            for (JobSkillView s : jobSkills.findViews(open.stream().map(Job::getId).toList())) {
                String key = s.name().toLowerCase(Locale.ROOT);
                counts.merge(key, 1, Integer::sum); // a job lists each skill at most once, so this counts jobs
                display.putIfAbsent(key, s.name());
            }
        }
        List<DemandSkill> demand = counts.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue(Comparator.reverseOrder()).thenComparing(Map.Entry::getKey))
                .limit(IN_DEMAND)
                .map(e -> new DemandSkill(display.get(e.getKey()), e.getValue(), have.contains(e.getKey()))).toList();
        List<SkillCount> gaps = demand.stream().filter(d -> !d.have()).limit(TOP).map(d -> new SkillCount(d.skill(), d.jobs())).toList();
        List<SkillCount> strengths = demand.stream().filter(DemandSkill::have).limit(TOP).map(d -> new SkillCount(d.skill(), d.jobs())).toList();
        return new SkillInsights((int) jobs.countOpen(now), mine.size(), demand, gaps, strengths);
    }
}
