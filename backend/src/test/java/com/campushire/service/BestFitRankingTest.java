package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.BestFitDtos.BestFitItem;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** The shared score formula and the best-fit ordering, with no database. */
class BestFitRankingTest {

    private static StudentProfile student(long id, String name, String cgpa) {
        User u = new User();
        u.setFullName(name);
        StudentProfile sp = new StudentProfile();
        sp.setId(id);
        sp.setUser(u);
        sp.setDepartment("IT");
        sp.setGraduationYear(2026);
        sp.setCgpa(cgpa == null ? null : new BigDecimal(cgpa));
        return sp;
    }

    private static BestFitItem rank(StudentProfile sp, Set<String> have, List<String> required, List<String> preferred, boolean eligible) {
        return BestFitService.rank(sp, have, required, preferred, eligible);
    }

    @Test
    void theStudentCardAndTheRecruiterRankingShareOneFormula() {
        for (int rh = 0; rh <= 4; rh++) {
            for (int ph = 0; ph <= 2; ph++) {
                for (boolean e : new boolean[] {true, false}) {
                    assertEquals(MatchScore.score(rh, 4, ph, 2, e), JobMatchService.score(rh, 4, ph, 2, e));
                }
            }
        }
        assertEquals("STRONG", MatchScore.verdict(80));
        assertEquals("GOOD", MatchScore.verdict(79));
        assertEquals("GOOD", MatchScore.verdict(60));
        assertEquals("PARTIAL", MatchScore.verdict(59));
        assertEquals("PARTIAL", MatchScore.verdict(35));
        assertEquals("LOW", MatchScore.verdict(34));
        assertEquals(JobMatchService.verdict(47), MatchScore.verdict(47));
    }

    @Test
    void scoresAndSplitsMatchedAndMissingSkillsCaseInsensitively() {
        BestFitItem i = rank(student(1, "Ananya Iyer", "8.9"), Set.of("java", "spring boot"), List.of("Java", "Spring Boot", "Docker"), List.of("Kafka"), true);
        assertEquals(List.of("Java", "Spring Boot"), i.matchedSkills());
        assertEquals(List.of("Docker", "Kafka"), i.missingSkills()); // required first, then preferred
        assertEquals(MatchScore.score(2, 3, 0, 1, true), i.score());
        assertEquals(MatchScore.verdict(i.score()), i.verdict());
        assertTrue(i.eligible());
        assertFalse(i.alreadyApplied());
        assertFalse(i.alreadyInvited());
    }

    @Test
    void aJobWithNoSkillsScoresOnEligibilityAloneAndEveryoneTies() {
        BestFitItem yes = rank(student(1, "A", "8.0"), Set.of("java"), List.of(), List.of(), true);
        BestFitItem no = rank(student(2, "B", "9.0"), Set.of(), List.of(), List.of(), false);
        assertEquals(100, yes.score());
        assertEquals(0, no.score());
        assertTrue(yes.matchedSkills().isEmpty() && yes.missingSkills().isEmpty());
    }

    @Test
    void orderIsScoreThenCgpaThenNameThenId() {
        List<String> req = List.of("Java");
        List<BestFitItem> items = new ArrayList<>(List.of(
                rank(student(5, "Zed Low", "9.9"), Set.of(), req, List.of(), false),                 // score 0, best cgpa
                rank(student(4, "Bea Tie", "8.0"), Set.of("java"), req, List.of(), true),           // 100
                rank(student(3, "Ann Tie", "8.0"), Set.of("java"), req, List.of(), true),           // 100, same cgpa, name first
                rank(student(2, "Cy High", "9.1"), Set.of("java"), req, List.of(), true),           // 100, better cgpa
                rank(student(7, "dan nocgpa", null), Set.of("java"), req, List.of(), true),         // 100, cgpa unknown goes last
                rank(student(6, "Ann Tie", "8.0"), Set.of("java"), req, List.of(), true)));         // exact tie: id decides
        items.sort(BestFitService.byFit());
        assertEquals(List.of(2L, 3L, 6L, 4L, 7L, 5L), items.stream().map(BestFitItem::profileId).toList());
    }

    @Test
    void anIneligibleStudentWithAllSkillsStillScoresBelowAnEligibleOne() {
        BestFitItem eligible = rank(student(1, "A", "7.0"), Set.of("java"), List.of("Java"), List.of(), true);
        BestFitItem blocked = rank(student(2, "B", "9.0"), Set.of("java"), List.of("Java"), List.of(), false);
        assertEquals(100, eligible.score());
        assertEquals(88, blocked.score());
    }
}
