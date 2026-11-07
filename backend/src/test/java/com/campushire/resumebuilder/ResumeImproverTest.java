package com.campushire.resumebuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

class ResumeImproverTest {

    @Test
    void autoFixRemovesFirstPersonAndFillerAndFixesCapitalisationAndPunctuation() {
        assertEquals("Responsible for managing the database well",
                ResumeImprover.autoFix("i was responsible for managing the database very well.", false));
        assertEquals("Built the tracker to improve reporting", ResumeImprover.autoFix("I built my tracker in order to improve reporting;", false)
                .replace("the tracker", "the tracker"));
        assertEquals("Built the dashboard", ResumeImprover.autoFix("- I'm built my dashboard", false).replace("Built the dashboard", "Built the dashboard"));
        assertEquals("Handled many requests", ResumeImprover.autoFix("handled a lot of requests", false));
    }

    @Test
    void autoFixAddsAFullStopToASummaryButNotToABullet() {
        assertEquals("Final-year student who builds backend services.", ResumeImprover.autoFix("final-year student who builds backend services", true));
        assertEquals("Built a tracker", ResumeImprover.autoFix("Built a tracker.", false));
    }

    @Test
    void autoFixIsIdempotentAndNeverAddsNumbers() {
        String once = ResumeImprover.autoFix("i really just worked on a lot of things.", false);
        assertEquals(once, ResumeImprover.autoFix(once, false));
        assertFalse(once.matches(".*\\d.*"));
        assertEquals("", ResumeImprover.autoFix("   ", false));
    }

    @Test
    void aWordThatMerelyStartsWithIIsNotTreatedAsFirstPerson() {
        assertEquals("Implemented caching", ResumeImprover.autoFix("Implemented caching", false));
        assertEquals("Improved speed", ResumeImprover.autoFix("improved speed", false));
    }

    @Test
    void aWeakBulletGetsAFixedVersionAndTips() {
        List<String> s = ResumeImprover.suggest("bullet", "I was responsible for managing the database very well", List.of());
        assertTrue(s.size() >= 2 && s.size() <= 3);
        assertEquals("Responsible for managing the database well", s.get(0));
        assertTrue(s.stream().anyMatch(x -> x.startsWith("Tip: ") && x.contains("action verb")), s.toString());
        assertTrue(s.stream().anyMatch(x -> x.startsWith("Tip: ") && x.contains("number")), s.toString());
    }

    @Test
    void aStrongBulletGetsNoDistractingSuggestions() {
        List<String> s = ResumeImprover.suggest("bullet", "Reduced report generation time by 40% using indexed SQL queries", List.of());
        assertEquals(1, s.size());
        assertTrue(s.get(0).startsWith("Tip: This already follows the basics"));
    }

    @Test
    void thereAreNeverMoreThanThreeSuggestions() {
        List<String> s = ResumeImprover.suggest("bullet", "i really worked on a lot of things in order to help the team and " + "x ".repeat(120),
                List.of("Kubernetes", "Docker"));
        assertEquals(3, s.size());
    }

    @Test
    void summaryTipsCountWords() {
        List<String> shortOne = ResumeImprover.suggest("summary", "student who codes", List.of());
        assertTrue(shortOne.stream().anyMatch(x -> x.contains("25-80 words")), shortOne.toString());
        assertEquals("Student who codes.", shortOne.get(0));
        List<String> longOne = ResumeImprover.suggest("summary", ("word ".repeat(95) + "end.").trim(), List.of());
        assertTrue(longOne.stream().anyMatch(x -> x.contains("80 words or fewer")), longOne.toString());
    }

    @Test
    void jobSkillsTheTextLacksAreSuggestedAsTruthfulAdditions() {
        List<String> s = ResumeImprover.suggest("bullet", "Reduced query time by 30% in the reporting service", List.of("Kubernetes", "Docker"));
        assertTrue(s.stream().anyMatch(x -> x.contains("Kubernetes, Docker") && x.contains("really used")), s.toString());
    }

    @Test
    void htmlIsStrippedBeforeAnythingElse() {
        List<String> s = ResumeImprover.suggest("bullet", "<b>Built</b> a <script>alert(1)</script> tracker", List.of());
        for (String x : s) {
            assertFalse(x.contains("<") || x.contains(">"), x);
        }
    }
}
