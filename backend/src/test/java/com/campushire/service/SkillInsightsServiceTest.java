package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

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
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Ordering, the "have" flag, gaps and strengths, with the repositories stubbed so the numbers are exact. */
class SkillInsightsServiceTest {

    private final ProfileService profiles = mock(ProfileService.class);
    private final JobRepository jobs = mock(JobRepository.class);
    private final JobSkillRepository jobSkills = mock(JobSkillRepository.class);
    private final StudentSkillRepository studentSkills = mock(StudentSkillRepository.class);
    private final SkillInsightsService service = new SkillInsightsService(profiles, jobs, jobSkills, studentSkills);

    private static Job job(long id) {
        Job j = new Job();
        j.setId(id);
        return j;
    }

    private void world(List<String> studentHas, int openJobs, List<JobSkillView> skills) {
        StudentProfile sp = new StudentProfile();
        sp.setId(5L);
        when(profiles.requireStudent(1L)).thenReturn(sp);
        List<SkillResponse> mine = new ArrayList<>();
        studentHas.forEach(n -> mine.add(new SkillResponse(1, n, "LANGUAGE", "ADVANCED")));
        when(studentSkills.findViews(5L)).thenReturn(mine);
        List<Job> list = new ArrayList<>();
        for (long i = 1; i <= openJobs; i++) {
            list.add(job(i));
        }
        when(jobs.findAllOpen(any(), any())).thenReturn(list);
        when(jobs.countOpen(any())).thenReturn((long) openJobs);
        when(jobSkills.findViews(anyCollection())).thenReturn(skills);
    }

    private static JobSkillView js(long job, String name, boolean required) {
        return new JobSkillView(job, name, required);
    }

    @Test
    void skillsAreRankedByNumberOfJobsAndMarkedWithWhatTheStudentHas() {
        world(List.of("java", "Python", "Figma"), 4, List.of(
                js(1, "Java", true), js(1, "Docker", true), js(1, "Kubernetes", true), js(1, "Python", false),
                js(2, "Java", true), js(2, "Docker", true), js(2, "Linux", false),
                js(3, "Java", true), js(3, "Docker", true),
                js(4, "Java", true), js(4, "SQL", true), js(4, "Python", false)));
        SkillInsights r = service.skills(1L);

        assertEquals(4, r.openJobs());
        assertEquals(3, r.yourSkillCount());
        assertEquals(List.of(new DemandSkill("Java", 4, true), new DemandSkill("Docker", 3, false), new DemandSkill("Python", 2, true),
                new DemandSkill("Kubernetes", 1, false), new DemandSkill("Linux", 1, false), new DemandSkill("SQL", 1, false)), r.inDemand());
        assertEquals(List.of(new SkillCount("Docker", 3), new SkillCount("Kubernetes", 1), new SkillCount("Linux", 1), new SkillCount("SQL", 1)), r.gaps());
        assertEquals(List.of(new SkillCount("Java", 4), new SkillCount("Python", 2)), r.strengths());
    }

    @Test
    void onlyTheTopTenAreInDemandAndGapsAndStrengthsAreCappedAtFive() {
        List<JobSkillView> skills = new ArrayList<>();
        // 14 skills; skill i is listed by (14 - i) jobs' worth of rows, simulated through distinct job ids
        for (int i = 0; i < 14; i++) {
            for (int jobId = 1; jobId <= 14 - i; jobId++) {
                skills.add(js(jobId, "Skill" + (char) ('A' + i), true));
            }
        }
        // the student has the 6 most demanded skills (A-F) and also 'SkillN', which is not in the top ten
        world(List.of("SkillA", "SkillB", "SkillC", "SkillD", "SkillE", "SkillF", "SkillN"), 14, skills);
        SkillInsights r = service.skills(1L);

        assertEquals(10, r.inDemand().size());
        assertEquals("SkillA", r.inDemand().get(0).skill());
        assertEquals(14, r.inDemand().get(0).jobs());
        assertEquals("SkillJ", r.inDemand().get(9).skill());
        for (int i = 1; i < r.inDemand().size(); i++) {
            assertTrue(r.inDemand().get(i - 1).jobs() >= r.inDemand().get(i).jobs());
        }
        assertEquals(5, r.strengths().size(), "six strengths exist, five are shown");
        assertEquals("SkillE", r.strengths().get(4).skill());
        assertEquals(List.of("SkillG", "SkillH", "SkillI", "SkillJ"), r.gaps().stream().map(SkillCount::skill).toList(),
                "gaps come from the top ten only, so there are four");
        assertTrue(r.inDemand().stream().noneMatch(d -> d.skill().equals("SkillN")));
    }

    @Test
    void noOpenJobsMeansEmptyListsAndNoSkillQuery() {
        world(List.of("Java"), 0, List.of());
        SkillInsights r = service.skills(1L);
        assertEquals(0, r.openJobs());
        assertEquals(1, r.yourSkillCount());
        assertTrue(r.inDemand().isEmpty() && r.gaps().isEmpty() && r.strengths().isEmpty());
    }
}
