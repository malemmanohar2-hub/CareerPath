package com.campushire.mockinterview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** The curated bank (size, spread, quality of every entry) and the picker (no repeats, deterministic, job skills favoured). */
class MockInterviewBankTest {

    private static final MockInterviewBank BANK = new MockInterviewBank(new ObjectMapper());
    private static final MockInterviewPicker PICKER = new MockInterviewPicker(BANK);

    private static Set<String> ids(List<InterviewQuestion> qs) {
        return qs.stream().map(InterviewQuestion::id).collect(Collectors.toSet());
    }

    // ---------------------------------------------------------------- the bank

    @Test
    void theBankLoadsWithoutProblemsAndIsBigEnough() {
        assertTrue(BANK.problems().isEmpty(), BANK.problems().toString());
        assertTrue(BANK.all().size() >= 70, "size " + BANK.all().size());
        assertTrue(BANK.ofType("HR").size() >= 20, "HR " + BANK.ofType("HR").size());
        assertTrue(BANK.ofType("BEHAVIORAL").size() >= 20, "BEHAVIORAL " + BANK.ofType("BEHAVIORAL").size());
        assertTrue(BANK.ofType("TECHNICAL").size() >= 30, "TECHNICAL " + BANK.ofType("TECHNICAL").size());
    }

    @Test
    void technicalQuestionsCoverEverySkillTagAndEveryEntryIsComplete() {
        Set<String> skills = BANK.ofType("TECHNICAL").stream().map(InterviewQuestion::skill).collect(Collectors.toSet());
        assertEquals(MockInterviewBank.SKILLS, skills);
        for (InterviewQuestion q : BANK.all()) {
            assertFalse(q.text().isBlank(), q.id());
            assertTrue(q.tip().length() >= 40, q.id() + " needs a real tip");
            assertTrue(q.text().endsWith("?") || q.text().endsWith("."), q.id());
            if (q.isTechnical()) {
                assertTrue(q.keyPoints().size() >= 3, q.id());
                assertTrue(q.keywords().size() >= 8, q.id() + " keywords " + q.keywords().size());
            }
        }
    }

    @Test
    void aBrokenEntryIsSkippedAndReported() {
        InterviewQuestion ok = new InterviewQuestion("A", "HR", null, "Tell me about yourself?", "A real tip that is long enough.", null, null);
        InterviewQuestion noTip = new InterviewQuestion("B", "HR", null, "Why us?", " ", null, null);
        InterviewQuestion badType = new InterviewQuestion("C", "QUIZ", null, "What?", "tip", null, null);
        InterviewQuestion techNoSkill = new InterviewQuestion("D", "TECHNICAL", null, "What is X?", "tip", List.of("a", "b"), List.of("a", "b", "c", "d"));
        InterviewQuestion dupId = new InterviewQuestion("A", "HR", null, "Another?", "tip", null, null);
        InterviewQuestion dupText = new InterviewQuestion("E", "HR", null, "tell me about yourself?", "tip", null, null);
        MockInterviewBank b = new MockInterviewBank(List.of(ok, noTip, badType, techNoSkill, dupId, dupText));
        assertEquals(1, b.all().size());
        assertEquals(5, b.problems().size(), b.problems().toString());
    }

    // ---------------------------------------------------------------- the picker

    @Test
    void pickedQuestionsNeverRepeatAndMatchTheRequestedKind() {
        for (String kind : new String[] {"HR", "BEHAVIORAL", "TECHNICAL", "MIXED"}) {
            for (int count = 3; count <= 10; count++) {
                for (long seed = 0; seed < 25; seed++) {
                    List<InterviewQuestion> picked = PICKER.pick(kind, count, List.of(), new Random(seed));
                    assertEquals(count, picked.size(), kind + " " + count);
                    assertEquals(count, ids(picked).size(), "repeat in " + kind + " " + count + " seed " + seed);
                    if (!"MIXED".equals(kind)) {
                        assertTrue(picked.stream().allMatch(q -> q.type().equals(kind)), kind);
                    }
                }
            }
        }
    }

    @Test
    void aMixedInterviewHasEveryKindOpensWithHrAndLeansTechnical() {
        for (int count = 3; count <= 10; count++) {
            List<InterviewQuestion> picked = PICKER.pick("MIXED", count, List.of(), new Random(count));
            long hr = picked.stream().filter(q -> q.type().equals("HR")).count();
            long beh = picked.stream().filter(q -> q.type().equals("BEHAVIORAL")).count();
            long tech = picked.stream().filter(q -> q.type().equals("TECHNICAL")).count();
            assertTrue(hr >= 1 && beh >= 1 && tech >= 1, count + ": " + hr + "/" + beh + "/" + tech);
            assertTrue(tech >= hr && tech >= beh, count + ": " + hr + "/" + beh + "/" + tech);
            assertEquals("HR", picked.get(0).type());
        }
    }

    @Test
    void pickingIsDeterministicForTheSameRandomAndVariesWithTheSeed() {
        List<String> a = PICKER.pick("MIXED", 8, List.of("Java"), new Random(7)).stream().map(InterviewQuestion::id).toList();
        List<String> b = PICKER.pick("MIXED", 8, List.of("Java"), new Random(7)).stream().map(InterviewQuestion::id).toList();
        assertEquals(a, b);
        Set<List<String>> different = new HashSet<>();
        for (long seed = 0; seed < 20; seed++) {
            different.add(PICKER.pick("MIXED", 8, List.of(), new Random(seed)).stream().map(InterviewQuestion::id).toList());
        }
        assertTrue(different.size() > 10, "only " + different.size() + " different sets in 20 seeds");
    }

    @Test
    void jobSkillsAreMappedToBankTags() {
        assertEquals(List.of("java", "sql"), MockInterviewPicker.tagsFor(List.of("Java", "MySQL")));
        assertEquals(List.of("spring", "java"), MockInterviewPicker.tagsFor(List.of("Spring Boot")));
        assertEquals(List.of("javascript", "react"), MockInterviewPicker.tagsFor(List.of("JavaScript", "ReactJS")));
        assertEquals(List.of("javascript"), MockInterviewPicker.tagsFor(List.of("Node.js")));
        assertEquals(List.of("dsa", "os"), MockInterviewPicker.tagsFor(List.of("Data Structures", "Operating Systems")));
        assertEquals(List.of("cloud", "git", "html-css"), MockInterviewPicker.tagsFor(List.of("AWS", "GitHub", "CSS")));
        assertTrue(MockInterviewPicker.tagsFor(List.of("Excel", "Communication", "", "Photoshop")).isEmpty());
        assertTrue(MockInterviewPicker.tagsFor(null).isEmpty());
    }

    @Test
    void technicalQuestionsFavourTheJobsRequiredSkills() {
        int favoured = 0;
        int total = 0;
        for (long seed = 0; seed < 40; seed++) {
            List<InterviewQuestion> picked = PICKER.pick("TECHNICAL", 10, List.of("Python", "SQL"), new Random(seed));
            assertEquals(10, ids(picked).size());
            long matching = picked.stream().filter(q -> q.skill().equals("python") || q.skill().equals("sql")).count();
            assertTrue(matching >= 6, "seed " + seed + " matching " + matching); // 70% of 10 = 7, there are 6 such questions in the bank
            favoured += matching;
            total += picked.size();
            assertTrue(picked.stream().anyMatch(q -> q.skill().equals("python")), "python missing, seed " + seed);
            assertTrue(picked.stream().anyMatch(q -> q.skill().equals("sql")), "sql missing, seed " + seed);
        }
        assertTrue(favoured * 100 / total >= 60);
    }

    @Test
    void aJobWithNoKnownSkillsChangesNothingAndASmallInterviewStillWorks() {
        List<InterviewQuestion> picked = PICKER.pick("TECHNICAL", 3, List.of("Communication", "Excel"), new Random(1));
        assertEquals(3, picked.size());
        List<InterviewQuestion> one = PICKER.pick("TECHNICAL", 3, List.of("Java"), new Random(1));
        assertTrue(one.stream().anyMatch(q -> "java".equals(q.skill())));
        assertNotNull(one.get(0).text());
    }
}
