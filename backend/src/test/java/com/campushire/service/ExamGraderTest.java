package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.service.ExamGrader.Question;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ExamGraderTest {

    private static final BigDecimal NONE = BigDecimal.ZERO;
    private static final BigDecimal HALF = new BigDecimal("0.50");

    private static BigDecimal n(String v) {
        return new BigDecimal(v);
    }

    @Test
    void fullMarksOnlyForTheExactCorrectSet() {
        Question single = new Question(1, 2, Set.of(10L));
        Question multi = new Question(2, 3, Set.of(20L, 21L));
        assertEquals(n("2.00"), ExamGrader.marksFor(single, Set.of(10L), NONE));
        assertEquals(n("3.00"), ExamGrader.marksFor(multi, Set.of(21L, 20L), NONE));
        // Half right is not right: there is no partial credit.
        assertEquals(n("0.00"), ExamGrader.marksFor(multi, Set.of(20L), NONE));
        assertEquals(n("0.00"), ExamGrader.marksFor(multi, Set.of(20L, 21L, 22L), NONE));
    }

    @Test
    void aWrongAnswerCostsAFractionOfTheMarksAndABlankCostsNothing() {
        Question q = new Question(1, 4, Set.of(10L));
        assertEquals(n("-2.00"), ExamGrader.marksFor(q, Set.of(11L), HALF));
        assertEquals(n("-1.00"), ExamGrader.marksFor(q, Set.of(11L), new BigDecimal("0.25")));
        assertEquals(n("0.00"), ExamGrader.marksFor(q, Set.of(), HALF));
        assertEquals(n("0.00"), ExamGrader.marksFor(q, null, HALF));
        assertEquals(n("0.00"), ExamGrader.marksFor(q, Set.of(11L), NONE));
    }

    @Test
    void theTotalNeverGoesBelowZeroAndThePercentIsOfTheMaximum() {
        List<Question> qs = List.of(new Question(1, 2, Set.of(10L)), new Question(2, 3, Set.of(20L)), new Question(3, 1, Set.of(30L)));

        var mixed = ExamGrader.grade(qs, Map.of(1L, Set.of(10L), 2L, Set.of(21L)), HALF); // +2, -1.5, blank
        assertEquals(n("0.50"), mixed.score());
        assertEquals(n("6.00"), mixed.max());
        assertEquals(n("8.33"), mixed.percent());

        var allWrong = ExamGrader.grade(qs, Map.of(1L, Set.of(11L), 2L, Set.of(21L), 3L, Set.of(31L)), BigDecimal.ONE);
        assertEquals(n("0.00"), allWrong.score(), "a bad paper scores zero, not a negative number");
        assertEquals(n("0.00"), allWrong.percent());

        var perfect = ExamGrader.grade(qs, Map.of(1L, Set.of(10L), 2L, Set.of(20L), 3L, Set.of(30L)), HALF);
        assertEquals(n("100.00"), perfect.percent());
        assertEquals(n("3.00"), perfect.perQuestion().get(2L));
    }

    @Test
    void anExamWithNoQuestionsScoresZeroWithoutDividingByZero() {
        var g = ExamGrader.grade(List.of(), Map.of(), NONE);
        assertEquals(n("0.00"), g.percent());
    }

    @Test
    void shuffleIsRepeatableForTheSameSeedAndKeepsEveryItem() {
        List<Integer> items = List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);
        assertEquals(ExamGrader.shuffled(items, 42L), ExamGrader.shuffled(items, 42L));
        assertEquals(new HashSet<>(items), new HashSet<>(ExamGrader.shuffled(items, 7L)));
        assertTrue(items.equals(List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)), "the input list is left alone");
        assertNotEquals(ExamGrader.shuffled(items, 1L), ExamGrader.shuffled(items, 2L));
    }

    @Test
    void savedSelectionsRoundTripAndTolerateGarbage() {
        assertEquals("7,12", ExamGrader.join(Set.of(12L, 7L)));
        assertEquals(Set.of(7L, 12L), ExamGrader.parse("12, 7"));
        assertEquals(Set.of(), ExamGrader.parse(""));
        assertEquals(Set.of(), ExamGrader.parse(null));
        assertEquals(Set.of(5L), ExamGrader.parse("5,x,,"));
    }
}
