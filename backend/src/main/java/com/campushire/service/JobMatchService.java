package com.campushire.service;

import com.campushire.dto.AdvancedDtos.JobMatch;
import com.campushire.dto.AdvancedDtos.MatchSkill;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.StudentJobView;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Skill;
import com.campushire.entity.StudentProfile;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.SkillRepository;
import com.campushire.repository.StudentSkillRepository;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "How well do I match this job?" Built only from data the platform already holds: the student's skill list, the job's
 * required and preferred skills (the canonical skill names, compared case-insensitively) and the server's own
 * eligibility verdict. Advisory only; it never decides eligibility or affects an application.
 */
@Service
@RequiredArgsConstructor
public class JobMatchService {

    static final int W_REQUIRED = 70;
    static final int W_PREFERRED = 20;
    static final int W_ELIGIBILITY = 10;
    private static final int MAX_TIPS = 4;
    private static final int MAX_SKILL_TIPS = 3;

    static final String TOPIC_TECH = "Coding & Technical";
    static final String TOPIC_QUANT = "Quantitative Aptitude";
    static final String TOPIC_LOGICAL = "Logical Reasoning";
    static final String TOPIC_VERBAL = "Verbal Ability";

    private static final Set<String> TECH_CATEGORIES = Set.of("LANGUAGE", "FRAMEWORK", "DATABASE", "TOOL", "CLOUD");
    private static final List<String> QUANT_WORDS = List.of("math", "statistic", "quantitative", "numerical", "aptitude", "accounting",
            "finance", "excel", "calculus", "algebra", "probability", "analytics");
    private static final List<String> LOGICAL_WORDS = List.of("logic", "reasoning", "analytical", "problem solving", "problem-solving",
            "critical thinking", "puzzle", "decision");
    private static final List<String> VERBAL_WORDS = List.of("communication", "english", "writing", "presentation", "verbal",
            "teamwork", "leadership", "negotiation", "documentation", "time management");

    private final StudentJobService studentJobs;
    private final ProfileService profileService;
    private final StudentSkillRepository studentSkills;
    private final SkillRepository skillCatalogue;
    private final ResumeRepository resumes;
    private final ProjectRepository projects;

    /** Throws 404 for a job the student cannot see, exactly like the job detail page. */
    @Transactional(readOnly = true)
    public JobMatch match(Long userId, Long jobId) {
        StudentJobView view = studentJobs.detail(userId, jobId); // visibility rules live there
        StudentProfile student = profileService.requireStudent(userId);
        JobResponse job = view.job();
        List<SkillResponse> mine = studentSkills.findViews(student.getId());
        Set<String> have = mine.stream().map(s -> lower(s.name())).collect(Collectors.toSet());

        List<MatchSkill> matched = new ArrayList<>();
        List<MatchSkill> missing = new ArrayList<>();
        List<MatchSkill> bonus = new ArrayList<>();
        for (String s : job.requiredSkills()) {
            (have.contains(lower(s)) ? matched : missing).add(new MatchSkill(s, true));
        }
        for (String s : job.preferredSkills()) {
            (have.contains(lower(s)) ? bonus : missing).add(new MatchSkill(s, false));
        }

        int requiredTotal = job.requiredSkills().size();
        int requiredHave = matched.size();
        int preferredTotal = job.preferredSkills().size();
        int preferredHave = bonus.size();
        String eligibility = view.eligibility().status();
        int score = score(requiredHave, requiredTotal, preferredHave, preferredTotal, EligibilityService.ELIGIBLE.equals(eligibility));

        return new JobMatch(job.id(), score, verdict(score), matched, missing, bonus, eligibility,
                headline(requiredHave, requiredTotal, preferredHave, preferredTotal),
                tips(student, mine.isEmpty(), missing), practiceTopics(missing));
    }

    // ------------------------------------------------------------------ the formula (pure, unit-testable)

    /**
     * 70% required coverage + 20% preferred coverage + 10% eligibility (all or nothing), as a 0-100 integer. A component the
     * job does not list is left out and the rest is rescaled, so a job with no listed skills scores on eligibility alone.
     */
    static int score(int requiredHave, int requiredTotal, int preferredHave, int preferredTotal, boolean eligible) {
        double points = W_ELIGIBILITY * (eligible ? 1 : 0);
        int weights = W_ELIGIBILITY;
        if (requiredTotal > 0) {
            points += W_REQUIRED * (double) requiredHave / requiredTotal;
            weights += W_REQUIRED;
        }
        if (preferredTotal > 0) {
            points += W_PREFERRED * (double) preferredHave / preferredTotal;
            weights += W_PREFERRED;
        }
        return (int) Math.round(points * 100 / weights);
    }

    static String verdict(int score) {
        return score >= 80 ? "STRONG" : score >= 60 ? "GOOD" : score >= 35 ? "PARTIAL" : "LOW";
    }

    static String headline(int requiredHave, int requiredTotal, int preferredHave, int preferredTotal) {
        if (requiredTotal > 0) {
            return "You match " + requiredHave + " of " + requiredTotal + " required skill" + (requiredTotal == 1 ? "." : "s.");
        }
        if (preferredTotal > 0) {
            return "This job lists no required skills. You have " + preferredHave + " of " + preferredTotal + " preferred skill"
                    + (preferredTotal == 1 ? "." : "s.");
        }
        return "This job lists no specific skills, so your match is based on eligibility alone.";
    }

    // ------------------------------------------------------------------ tips and practice

    private List<String> tips(StudentProfile student, boolean noSkills, List<MatchSkill> missing) {
        List<String> tips = new ArrayList<>();
        missing.stream().filter(MatchSkill::required).limit(MAX_SKILL_TIPS)
                .forEach(s -> tips.add("Add " + s.name() + " to your skills once you have used it in a project."));
        if (tips.size() < MAX_TIPS && noSkills) {
            tips.add("Add your skills to your profile so employers and this match can see them.");
        }
        if (tips.size() < MAX_TIPS && resumes.countByStudentId(student.getId()) == 0) {
            tips.add("Upload a resume so recruiters can see your experience.");
        }
        if (tips.size() < MAX_TIPS && projects.countByStudentId(student.getId()) == 0) {
            tips.add("Add a project to show how you have used your skills.");
        }
        return tips.size() > MAX_TIPS ? tips.subList(0, MAX_TIPS) : tips;
    }

    /** Technical skills point to coding practice; the rest are sorted into aptitude topics by simple keyword rules. */
    private List<String> practiceTopics(List<MatchSkill> missing) {
        if (missing.isEmpty()) {
            return List.of();
        }
        Map<String, String> categories = skillCatalogue.findAll().stream()
                .collect(Collectors.toMap(s -> lower(s.getName()), Skill::getCategory, (a, b) -> a));
        Set<String> topics = new LinkedHashSet<>();
        for (MatchSkill m : missing) {
            topics.add(topicFor(m.name(), categories.get(lower(m.name()))));
        }
        return List.copyOf(topics);
    }

    static String topicFor(String skillName, String category) {
        String n = lower(skillName);
        if (category != null && TECH_CATEGORIES.contains(category)) {
            return TOPIC_TECH;
        }
        if (QUANT_WORDS.stream().anyMatch(n::contains)) {
            return TOPIC_QUANT;
        }
        if (LOGICAL_WORDS.stream().anyMatch(n::contains)) {
            return TOPIC_LOGICAL;
        }
        if (VERBAL_WORDS.stream().anyMatch(n::contains) || "SOFT".equals(category)) {
            return TOPIC_VERBAL;
        }
        return TOPIC_TECH; // an unknown skill name is far more likely to be a technology than a soft skill
    }

    private static String lower(String s) {
        return s.toLowerCase(Locale.ROOT);
    }
}
