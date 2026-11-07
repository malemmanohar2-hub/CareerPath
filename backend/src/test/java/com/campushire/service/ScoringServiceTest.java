package com.campushire.service;

import static com.campushire.entity.enums.ReviewCriterion.*;
import static org.junit.jupiter.api.Assertions.*;

import com.campushire.service.ScoringService.Auto;
import com.campushire.service.ScoringService.Facts;
import com.campushire.service.ScoringService.Overall;
import com.campushire.service.ScoringService.ProjectFact;
import com.campushire.service.ScoringService.Weighted;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ScoringServiceTest {

    private final ScoringService scoring = new ScoringService();

    private Facts facts(Set<String> have, List<String> req, List<String> pref, List<ProjectFact> projects, int internships, long months,
                         int certs, boolean summary, boolean links) {
        return new Facts(have, req, pref, projects, internships, months, certs, summary, links, true);
    }

    private Facts skillsOnly(Set<String> have, List<String> req, List<String> pref) {
        return facts(have, req, pref, List.of(), 0, 0, 0, false, false);
    }

    // ---------------------------------------------------------------- skills

    @Test
    void allRequiredSkillsScoresFullMarksAndSaysSo() {
        Auto a = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java", "sql"), List.of("Java", "SQL"), List.of()));
        assertEquals(100, a.score());
        assertEquals("Has 2 of 2 required skills", a.reason());
    }

    @Test
    void missingRequiredSkillsAreNamedInTheReason() {
        Auto a = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java"), List.of("Java", "SQL", "Docker", "Git"), List.of()));
        assertEquals(25, a.score());
        assertTrue(a.reason().contains("1 of 4"));
        assertTrue(a.reason().contains("missing: SQL, Docker, Git"));
    }

    @Test
    void preferredSkillsAreWorthFifteenPercent() {
        Auto none = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java"), List.of("Java"), List.of("Docker", "AWS")));
        Auto all = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java", "docker", "aws"), List.of("Java"), List.of("Docker", "AWS")));
        Auto half = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java", "docker"), List.of("Java"), List.of("Docker", "AWS")));
        assertEquals(85, none.score());
        assertEquals(100, all.score());
        assertEquals(93, half.score()); // 85 + 7.5 rounded
        assertTrue(half.reason().contains("1 of 2 preferred"));
    }

    @Test
    void skillMatchingIgnoresCase() {
        assertEquals(100, scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("react"), List.of("React"), List.of())).score());
    }

    @Test
    void noRequiredSkillsMeansNotScoredRatherThanZero() {
        Auto a = scoring.score(RELEVANT_SKILLS, skillsOnly(Set.of("java"), List.of(), List.of("Docker")));
        assertNull(a.score());
        assertTrue(a.reason().contains("no required skills"));
    }

    // ---------------------------------------------------------------- projects

    @Test
    void noProjectsScoresZero() {
        Auto a = scoring.score(PROJECT_RELEVANCE, skillsOnly(Set.of(), List.of("Java"), List.of()));
        assertEquals(0, a.score());
        assertEquals("No projects on the profile.", a.reason());
    }

    @Test
    void projectsThatUseRequiredSkillsScoreHigher() {
        List<ProjectFact> relevant = List.of(new ProjectFact("Billing API", "Java, Spring, MySQL", "REST service"));
        List<ProjectFact> unrelated = List.of(new ProjectFact("Portfolio", "HTML, CSS", "Static site"));
        Facts f1 = facts(Set.of(), List.of("Java", "MySQL"), List.of(), relevant, 0, 0, 0, false, false);
        Facts f2 = facts(Set.of(), List.of("Java", "MySQL"), List.of(), unrelated, 0, 0, 0, false, false);
        Auto a1 = scoring.score(PROJECT_RELEVANCE, f1);
        Auto a2 = scoring.score(PROJECT_RELEVANCE, f2);
        assertEquals(80, a1.score()); // all required covered (70) + 1 project (10)
        assertTrue(a1.reason().contains("2 of 2 required skills (Java, MySQL)"));
        assertEquals(10, a2.score());
        assertTrue(a2.score() < a1.score());
    }

    @Test
    void javaIsNotFoundInsideJavascript() {
        List<ProjectFact> js = List.of(new ProjectFact("Web app", "JavaScript, Node", "front end"));
        assertFalse(ScoringService.mentions(js.get(0), "Java"));
        assertTrue(ScoringService.mentions(js.get(0), "JavaScript"));
        assertTrue(ScoringService.mentions(new ProjectFact("x", "C++, C#", null), "C++"));
        assertTrue(ScoringService.mentions(new ProjectFact("x", "C++, C#", null), "C#"));
        assertFalse(ScoringService.mentions(new ProjectFact("x", "C++", null), "C"));
    }

    @Test
    void manyProjectsWithoutRequiredSkillsAreScoredByCount() {
        List<ProjectFact> three = List.of(new ProjectFact("a", "x", ""), new ProjectFact("b", "y", ""), new ProjectFact("c", "z", ""));
        assertEquals(100, scoring.score(PROJECT_RELEVANCE, facts(Set.of(), List.of(), List.of(), three, 0, 0, 0, false, false)).score());
        assertEquals(33, scoring.score(PROJECT_RELEVANCE, facts(Set.of(), List.of(), List.of(), three.subList(0, 1), 0, 0, 0, false, false)).score());
    }

    // ---------------------------------------------------------------- internships

    @Test
    void internshipScoreGrowsWithMonthsAndCapsAtSix() {
        assertEquals(0, scoring.score(INTERNSHIP_EXPERIENCE, facts(Set.of(), List.of(), List.of(), List.of(), 0, 0, 0, false, false)).score());
        assertEquals(50, scoring.score(INTERNSHIP_EXPERIENCE, facts(Set.of(), List.of(), List.of(), List.of(), 1, 3, 0, false, false)).score());
        assertEquals(100, scoring.score(INTERNSHIP_EXPERIENCE, facts(Set.of(), List.of(), List.of(), List.of(), 2, 24, 0, false, false)).score());
        Auto one = scoring.score(INTERNSHIP_EXPERIENCE, facts(Set.of(), List.of(), List.of(), List.of(), 1, 1, 0, false, false));
        assertEquals("1 entry, about 1 month in total.", one.reason());
    }

    // ---------------------------------------------------------------- completeness

    @Test
    void emptyProfileOnlyGetsCreditForTheResume() {
        Auto a = scoring.score(RESUME_COMPLETENESS, facts(Set.of(), List.of(), List.of(), List.of(), 0, 0, 0, false, false));
        assertEquals(25, a.score());
        assertTrue(a.reason().startsWith("Missing: a profile summary, at least 3 skills, a project"));
    }

    @Test
    void completeProfileScoresFullMarks() {
        Facts f = facts(Set.of("a", "b", "c"), List.of(), List.of(), List.of(new ProjectFact("p", "x", "")), 1, 2, 1, true, true);
        Auto a = scoring.score(RESUME_COMPLETENESS, f);
        assertEquals(100, a.score());
        assertEquals("The profile is complete.", a.reason());
    }

    // ---------------------------------------------------------------- assessment

    @Test
    void assessmentIsNeverScoredAutomatically() {
        Auto a = scoring.score(ASSESSMENT_PERFORMANCE, skillsOnly(Set.of(), List.of(), List.of()));
        assertNull(a.score());
        assertTrue(a.reason().contains("Enter a score"));
    }

    // ---------------------------------------------------------------- overall

    @Test
    void overallIsTheWeightedAverage() {
        Overall o = scoring.overall(List.of(new Weighted(60, 100), new Weighted(40, 50)));
        assertEquals(80, o.score());
        assertEquals(100, o.coveragePercent());
    }

    @Test
    void unscoredCriteriaAreLeftOutAndCoverageSaysHowMuchCounted() {
        Overall o = scoring.overall(List.of(new Weighted(50, 80), new Weighted(30, null), new Weighted(20, null)));
        assertEquals(80, o.score());
        assertEquals(50, o.coveragePercent());
    }

    @Test
    void zeroWeightCriteriaDoNotCount() {
        Overall o = scoring.overall(List.of(new Weighted(100, 70), new Weighted(0, 0)));
        assertEquals(70, o.score());
        assertEquals(100, o.coveragePercent());
    }

    @Test
    void nothingScoredGivesNoOverall() {
        Overall o = scoring.overall(List.of(new Weighted(50, null), new Weighted(50, null)));
        assertNull(o.score());
        assertEquals(0, o.coveragePercent());
        assertNull(scoring.overall(List.of()).score());
    }
}
