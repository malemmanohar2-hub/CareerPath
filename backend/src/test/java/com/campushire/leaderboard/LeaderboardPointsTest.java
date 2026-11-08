package com.campushire.leaderboard;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.leaderboard.LeaderboardPoints.ExamResult;
import com.campushire.leaderboard.LeaderboardPoints.Inputs;
import com.campushire.leaderboard.LeaderboardPoints.Result;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class LeaderboardPointsTest {

    private static Result of(List<Integer> interviews, List<ExamResult> exams, int completion, boolean includeProfile) {
        return LeaderboardPoints.compute(new Inputs(interviews, exams, completion, includeProfile));
    }

    @Test
    void nothingDoneIsZeroPoints() {
        Result r = of(List.of(), List.of(), 0, false);
        assertEquals(0, r.total());
        assertTrue(r.badges().isEmpty());
    }

    @Test
    void interviewsEarnHalfTheirScoreAndTheBestFiveCount() {
        assertEquals(40, of(List.of(80), List.of(), 0, false).interviews());
        // seven sessions: 90, 80, 70, 60, 50, 40, 30 -> only the best five count: (90+80+70+60+50)/2
        assertEquals(175, of(List.of(30, 40, 50, 60, 70, 80, 90), List.of(), 0, false).interviews());
    }

    @Test
    void repeatingTheSameWeakSessionCannotRunTheScoreUp() {
        assertEquals(0, of(Collections.nCopies(50, 29), List.of(), 0, false).interviews()); // below 30 earns nothing
        assertEquals(5 * 15, of(Collections.nCopies(50, 30), List.of(), 0, false).total()); // capped at five sessions
    }

    @Test
    void examsEarnPercentTimesFourTenthsPlusAPassBonusAndTheBestTenCount() {
        assertEquals(50, of(List.of(), List.of(new ExamResult(100, true)), 0, false).exams());
        assertEquals(24, of(List.of(), List.of(new ExamResult(60, false)), 0, false).exams());
        assertEquals(34, of(List.of(), List.of(new ExamResult(60, true)), 0, false).exams());
        assertEquals(10 * 50, of(List.of(), Collections.nCopies(25, new ExamResult(100, true)), 0, false).exams());
    }

    @Test
    void outOfRangeInputsAreClamped() {
        assertEquals(50, of(List.of(250), List.of(), 0, false).interviews());
        assertEquals(50, of(List.of(), List.of(new ExamResult(900, true)), 0, false).exams());
        assertEquals(0, of(List.of(), List.of(new ExamResult(-50, false)), 0, false).exams());
        assertEquals(20, of(List.of(), List.of(), 500, true).profile());
        assertEquals(0, of(List.of(), List.of(), -5, true).profile());
    }

    @Test
    void profilePointsOnlyCountOnTheAllTimeBoard() {
        assertEquals(20, of(List.of(), List.of(), 100, true).profile());
        assertEquals(10, of(List.of(), List.of(), 50, true).profile());
        assertEquals(0, of(List.of(), List.of(), 100, false).profile());
    }

    @Test
    void totalIsTheSumOfTheThreeParts() {
        Result r = of(List.of(80), List.of(new ExamResult(70, true)), 80, true);
        assertEquals(40, r.interviews());
        assertEquals(38, r.exams());
        assertEquals(16, r.profile());
        assertEquals(94, r.total());
    }

    @Test
    void badgesFollowTheSameNumbers() {
        assertEquals(List.of("INTERVIEW_ACE"), of(List.of(80), List.of(), 0, false).badges());
        assertEquals(List.of(), of(List.of(79), List.of(), 0, false).badges());
        assertEquals(List.of("EXAM_ACE"), of(List.of(), List.of(new ExamResult(85, true)), 0, false).badges());
        assertEquals(List.of("INTERVIEW_ACE", "EXAM_ACE", "ALL_ROUNDER", "PROFILE_STAR"),
                of(List.of(95), List.of(new ExamResult(90, true)), 100, true).badges());
        assertEquals(List.of("ALL_ROUNDER"), of(List.of(50), List.of(new ExamResult(50, false)), 100, false).badges());
        assertEquals(List.of(), of(List.of(), List.of(), 100, false).badges()); // no profile badge on the weekly board
    }

    @Test
    void tiesShareARankAndTheNextRankSkips() {
        assertArrayEquals(new int[] {1, 1, 3, 4, 4, 6}, LeaderboardPoints.ranks(List.of(90, 90, 70, 50, 50, 10)));
        assertArrayEquals(new int[] {}, LeaderboardPoints.ranks(List.of()));
        assertArrayEquals(new int[] {1}, LeaderboardPoints.ranks(List.of(5)));
    }

    @Test
    void displayNameIsFirstNameAndLastInitial() {
        assertEquals("Ananya I.", DisplayName.of("Ananya Iyer"));
        assertEquals("Ananya I.", DisplayName.of("  Ananya   Kumari   iyer "));
        assertEquals("Ravi", DisplayName.of("Ravi"));
        assertEquals("Student", DisplayName.of("  "));
        assertEquals("Student", DisplayName.of(null));
        assertEquals("Zoe É.", DisplayName.of("Zoe émile")); // upper-cases the initial
        assertEquals(24, DisplayName.of("A".repeat(60) + " Bhat").indexOf(' '));
    }
}
