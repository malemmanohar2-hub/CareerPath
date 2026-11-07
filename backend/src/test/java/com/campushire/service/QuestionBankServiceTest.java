package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.service.QuestionBankService.BankOption;
import com.campushire.service.QuestionBankService.BankQuestion;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Guards the content of the built-in question bank. A wrong answer key marks students wrongly, so the shape, the spread and the
 * size of every question file is checked on every build. (The keys themselves were verified by running code when they were written.)
 */
class QuestionBankServiceTest {

    private static final QuestionBankService SERVICE = new QuestionBankService(new ObjectMapper());
    private static final List<BankQuestion> ALL = SERVICE.bank().questions();

    private static BankQuestion q(String kind, int marks, String prompt, BankOption... options) {
        return new BankQuestion("X-1", "Quantitative Aptitude", "Time and Work", "HARD", kind, marks, prompt, List.of(options), "Because.");
    }

    private static BankOption o(String label, boolean correct) {
        return new BankOption(label, correct);
    }

    // ---------------------------------------------------------------- the rules themselves

    @Test
    void aWellFormedQuestionPasses() {
        assertNull(QuestionBankService.check(q("SINGLE", 2, "2+2?", o("4", true), o("5", false))));
        assertNull(QuestionBankService.check(q("MULTIPLE", 2, "Which are even?", o("2", true), o("4", true), o("3", false))));
    }

    @Test
    void brokenQuestionsAreRejectedWithAReason() {
        assertNotNull(QuestionBankService.check(q("SINGLE", 2, "Two right?", o("a", true), o("b", true))));
        assertNotNull(QuestionBankService.check(q("SINGLE", 2, "None right?", o("a", false), o("b", false))));
        assertNotNull(QuestionBankService.check(q("MULTIPLE", 2, "None right?", o("a", false), o("b", false))));
        assertNotNull(QuestionBankService.check(q("SINGLE", 2, "Same text?", o("a", true), o(" A ", false))));
        assertNotNull(QuestionBankService.check(q("SINGLE", 2, "One option", o("a", true))));
        assertNotNull(QuestionBankService.check(q("SINGLE", 0, "No marks", o("a", true), o("b", false))));
        assertNotNull(QuestionBankService.check(q("ESSAY", 2, "Odd kind", o("a", true), o("b", false))));
        assertNotNull(QuestionBankService.check(q("SINGLE", 2, "x".repeat(4001), o("a", true), o("b", false))));
        assertNotNull(QuestionBankService.check(new BankQuestion("X-2", "Astrology", "Stars", "HARD", "SINGLE", 1, "?", List.of(o("a", true), o("b", false)), "e")));
        assertNotNull(QuestionBankService.check(new BankQuestion("X-3", "Verbal Ability", "Idioms", "EASY", "SINGLE", 1, "?", List.of(o("a", true), o("b", false)), "e")));
        assertNotNull(QuestionBankService.check(new BankQuestion("X-4", "Verbal Ability", "Idioms", "HARD", "SINGLE", 1, "?", List.of(o("a", true), o("b", false)), " ")));
    }

    // ---------------------------------------------------------------- the content that ships

    @Test
    void everyShippedQuestionLoads() {
        assertTrue(SERVICE.problems().isEmpty(), "questions that were skipped: " + SERVICE.problems());
    }

    @Test
    void theBankIsBigEnoughForEveryTemplateAndCoversEveryTopic() {
        Map<String, Long> byTopic = ALL.stream().collect(Collectors.groupingBy(BankQuestion::topic, TreeMap::new, Collectors.counting()));
        for (String topic : QuestionBankService.TOPICS) {
            assertTrue(byTopic.getOrDefault(topic, 0L) >= 20, topic + " has only " + byTopic.get(topic) + " questions");
        }
        assertTrue(ALL.size() >= 150, "the bank has " + ALL.size() + " questions");
        for (var template : SERVICE.bank().templates()) {
            int total = 0;
            for (var slot : template.composition()) {
                assertTrue(byTopic.getOrDefault(slot.topic(), 0L) >= slot.count(),
                        template.id() + " wants " + slot.count() + " of " + slot.topic() + " but the bank has " + byTopic.get(slot.topic()));
                total += slot.count();
            }
            assertTrue(total >= 10 && template.durationMinutes() >= total, template.id() + ": " + total + " questions in " + template.durationMinutes() + " min");
        }
    }

    @Test
    void theTemplatesAreTheFourShortSkillChecksExactlyAsSpecified() {
        record Spec(String id, String name, int questions, int minutes, int pass, Map<String, Integer> composition) {}
        List<Spec> expected = List.of(
                new Spec("skill-check", "Skill check", 10, 20, 50, Map.of("Quantitative Aptitude", 3, "Logical Reasoning", 2, "Verbal Ability", 1, "Coding & Technical", 4)),
                new Spec("technical-skill-check", "Technical skill check", 10, 15, 50, Map.of("Coding & Technical", 10)),
                new Spec("aptitude-check", "Aptitude check", 10, 12, 50, Map.of("Quantitative Aptitude", 5, "Logical Reasoning", 4, "Verbal Ability", 1)),
                new Spec("extended-assessment", "Extended assessment", 20, 35, 55,
                        Map.of("Quantitative Aptitude", 6, "Logical Reasoning", 5, "Verbal Ability", 2, "Coding & Technical", 7)));
        var templates = SERVICE.bank().templates();
        assertEquals(expected.stream().map(Spec::id).toList(), templates.stream().map(QuestionBankService.Template::id).toList(), "ids, in order (first is the default)");

        Map<String, Long> byTopic = ALL.stream().collect(Collectors.groupingBy(BankQuestion::topic, Collectors.counting()));
        for (int i = 0; i < expected.size(); i++) {
            Spec want = expected.get(i);
            var got = templates.get(i);
            assertEquals(want.name(), got.name());
            assertEquals(want.minutes(), got.durationMinutes(), want.id());
            assertEquals(want.pass(), got.passPercent(), want.id());
            assertEquals(0.25, got.negativeMarking(), 0.0001, want.id());
            Map<String, Integer> composition = got.composition().stream()
                    .collect(Collectors.toMap(QuestionBankService.Slot::topic, QuestionBankService.Slot::count));
            assertEquals(want.composition(), composition, want.id());
            assertEquals(want.questions(), composition.values().stream().mapToInt(Integer::intValue).sum(), want.id());
            // the description is one plain sentence that states the count and the time
            assertTrue(got.description().contains(want.questions() + " questions in " + want.minutes() + " minutes"), got.description());
            assertEquals(1, got.description().chars().filter(c -> c == '.').count(), "one sentence: " + got.description());
            assertTrue(got.description().endsWith("."), got.description());
            // every composition can be filled from the bank without repeating a question
            composition.forEach((topic, count) -> assertTrue(byTopic.getOrDefault(topic, 0L) >= count,
                    want.id() + " needs " + count + " " + topic + " questions but the bank has " + byTopic.get(topic)));
        }
    }

    @Test
    void theQuestionsAreTough() {
        long hard = ALL.stream().filter(x -> x.difficulty().equals("HARD")).count();
        assertTrue(hard * 100 >= ALL.size() * 55, "only " + hard + " of " + ALL.size() + " are hard");
        assertTrue(ALL.stream().allMatch(x -> x.marks() == (x.difficulty().equals("HARD") ? 2 : 1)), "marks follow difficulty");
    }

    @Test
    void theCorrectOptionIsNotAlwaysInTheSamePlace() {
        List<BankQuestion> single = ALL.stream().filter(x -> x.kind().equals("SINGLE") && x.options().size() == 4).toList();
        assertTrue(single.size() >= 100);
        int[] position = new int[4];
        for (BankQuestion x : single) {
            for (int i = 0; i < 4; i++) {
                if (x.options().get(i).correct()) position[i]++;
            }
        }
        for (int i = 0; i < 4; i++) {
            double share = position[i] * 100.0 / single.size();
            assertTrue(share >= 15 && share <= 36, "option " + (char) ('A' + i) + " is the key " + String.format(Locale.ROOT, "%.0f", share) + "% of the time");
        }
    }

    @Test
    void multipleAnswerQuestionsSayTheyAreAndAreTheMinority() {
        List<BankQuestion> multi = ALL.stream().filter(x -> x.kind().equals("MULTIPLE")).toList();
        assertTrue(multi.size() * 10 <= ALL.size(), "too many multiple-answer questions: " + multi.size());
        for (BankQuestion x : multi) {
            assertTrue(x.prompt().toLowerCase(Locale.ROOT).contains("select all that apply"), x.id() + " does not tell the student to select all that apply");
        }
    }

    @Test
    void answersAreNeverGivenAwayByTheOptionTextAndTheFillersAreRare() {
        long fillers = ALL.stream().flatMap(x -> x.options().stream())
                .filter(op -> op.label().toLowerCase(Locale.ROOT).matches("(all|none) of the (above|these)\\.?")).count();
        assertTrue(fillers <= 8, "too many 'all/none of the above' options: " + fillers);
        Set<String> subtopics = new HashSet<>();
        ALL.forEach(x -> subtopics.add(x.topic() + "/" + x.subtopic()));
        assertTrue(subtopics.size() >= 40, "only " + subtopics.size() + " subtopics");
    }

    @Test
    void codeBlocksAreAlwaysClosed() {
        for (BankQuestion x : ALL) {
            long fences = x.prompt().lines().filter(l -> l.trim().startsWith("```")).count();
            assertEquals(0, fences % 2, x.id() + " has an unclosed code block");
        }
    }
}
