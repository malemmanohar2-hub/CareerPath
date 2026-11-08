package com.campushire.mockinterview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.MockInterviewDtos.FinishResult;
import com.campushire.mockinterview.InterviewResultBuilder.Scored;
import java.util.List;
import org.junit.jupiter.api.Test;

class InterviewResultBuilderTest {

    private static InterviewQuestion q(String type) {
        return new InterviewQuestion("id-" + type, type, null, "Question?", "tip", null, null);
    }

    private static final List<InterviewQuestion> FIVE = List.of(q("HR"), q("TECHNICAL"), q("BEHAVIORAL"), q("TECHNICAL"), q("HR"));

    @Test
    void gradesFollowTheThresholds() {
        assertEquals("EXCELLENT", InterviewResultBuilder.grade(100));
        assertEquals("EXCELLENT", InterviewResultBuilder.grade(80));
        assertEquals("GOOD", InterviewResultBuilder.grade(79));
        assertEquals("GOOD", InterviewResultBuilder.grade(55));
        assertEquals("NEEDS_WORK", InterviewResultBuilder.grade(54));
        assertEquals("NEEDS_WORK", InterviewResultBuilder.grade(0));
    }

    @Test
    void unansweredQuestionsCountAsZeroInTheOverallAndTheCategories() {
        FinishResult r = InterviewResultBuilder.build(7L, FIVE, List.of(new Scored(0, 8, List.of("a")), new Scored(1, 6, List.of("b"))));
        assertEquals(28, r.overallScore()); // (8 + 6) / 50
        assertEquals("NEEDS_WORK", r.grade());
        assertEquals(2, r.answered());
        assertEquals(5, r.total());
        assertEquals("COMPLETED", r.status());
        assertEquals(7L, r.id());
        // HR: (8 + 0) / 2 = 4 -> 40; TECHNICAL: (6 + 0) / 2 = 3 -> 30; BEHAVIORAL: 0
        assertEquals(List.of("HR", "TECHNICAL", "BEHAVIORAL"), r.categoryScores().stream().map(c -> c.category()).toList());
        assertEquals(List.of(40, 30, 0), r.categoryScores().stream().map(c -> c.score()).toList());
        assertTrue(r.summary().contains("28/100"));
        assertTrue(r.summary().contains("3 questions unanswered"), r.summary());
    }

    @Test
    void aPerfectSessionIsExcellent() {
        List<Scored> all = List.of(new Scored(0, 10, List.of()), new Scored(1, 10, List.of()), new Scored(2, 10, List.of()),
                new Scored(3, 9, List.of()), new Scored(4, 10, List.of()));
        FinishResult r = InterviewResultBuilder.build(1L, FIVE, all);
        assertEquals(98, r.overallScore());
        assertEquals("EXCELLENT", r.grade());
        assertTrue(r.summary().startsWith("Excellent work"));
        assertTrue(r.summary().contains("strongest area was"));
        assertEquals(1, r.topTips().size()); // nothing to improve: one generic tip
    }

    @Test
    void topTipsAreTheMostFrequentImprovementsFromTheWeakestAnswersFirstAndCapped() {
        List<Scored> answers = List.of(
                new Scored(0, 8, List.of("common", "rare-a")),
                new Scored(1, 2, List.of("weak-only", "common")),
                new Scored(2, 4, List.of("common", "mid")),
                new Scored(3, 3, List.of("weak-only", "x1")),
                new Scored(4, 9, List.of("x2", "x3")));
        List<String> tips = InterviewResultBuilder.build(1L, FIVE, answers).topTips();
        assertEquals(4, tips.size());
        assertEquals("common", tips.get(0));
        assertEquals("weak-only", tips.get(1));
    }

    @Test
    void anIncompleteSessionGetsTheAnswerEveryQuestionTip() {
        FinishResult r = InterviewResultBuilder.build(1L, FIVE, List.of(new Scored(0, 5, List.of("one"))));
        assertTrue(r.topTips().stream().anyMatch(t -> t.startsWith("Try to answer every question")));
    }

    @Test
    void outOfRangeAndRepeatedIndexesAreIgnoredOrReplaced() {
        FinishResult r = InterviewResultBuilder.build(1L, FIVE, List.of(new Scored(9, 10, List.of()), new Scored(-1, 10, List.of()),
                new Scored(0, 2, List.of()), new Scored(0, 6, List.of())));
        assertEquals(1, r.answered());
        assertEquals(12, r.overallScore());
    }

    @Test
    void aSingleCategorySessionDoesNotNameABestAndWorstArea() {
        List<InterviewQuestion> hr = List.of(q("HR"), q("HR"), q("HR"));
        FinishResult r = InterviewResultBuilder.build(1L, hr, List.of(new Scored(0, 7, List.of()), new Scored(1, 7, List.of()), new Scored(2, 7, List.of())));
        assertEquals(70, r.overallScore());
        assertEquals("GOOD", r.grade());
        assertTrue(!r.summary().contains("strongest area"), r.summary());
    }
}
