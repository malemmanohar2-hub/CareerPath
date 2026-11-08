package com.campushire.leaderboard;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The ONE place that defines leaderboard points (documented in docs/API_BEST_FIT_LEADERBOARD.md). A pure function of data the server
 * owns, so nothing a browser sends can change it. Practice sessions, streaks and achievements are deliberately not used: they only
 * exist in the student's browser and could be forged.
 *
 * <ul>
 *   <li>Mock interviews: a completed session scoring at least {@value #MIN_INTERVIEW_SCORE} earns {@code round(score x 0.5)}; only the best
 *       {@value #MAX_INTERVIEWS} sessions of the period count, so repeating sessions cannot run the score up.</li>
 *   <li>Employer exams: a submitted attempt earns {@code round(percent x 0.4)} plus {@value #EXAM_PASS_BONUS} when passed; only the best
 *       {@value #MAX_EXAMS} attempts of the period count.</li>
 *   <li>Profile completeness ({@code period=all} only, because it has no timestamp): {@code round(completion x 0.2)}, at most 20.</li>
 * </ul>
 */
public final class LeaderboardPoints {

    public static final int MIN_INTERVIEW_SCORE = 30;
    public static final int MAX_INTERVIEWS = 5;
    public static final int MAX_EXAMS = 10;
    public static final int EXAM_PASS_BONUS = 10;
    public static final int ACE_THRESHOLD = 80;

    public static final String BADGE_INTERVIEW_ACE = "INTERVIEW_ACE";
    public static final String BADGE_EXAM_ACE = "EXAM_ACE";
    public static final String BADGE_ALL_ROUNDER = "ALL_ROUNDER";
    public static final String BADGE_PROFILE_STAR = "PROFILE_STAR";

    private LeaderboardPoints() {}

    /** One submitted employer exam attempt. */
    public record ExamResult(double percent, boolean passed) {}

    /** What the points are computed from. {@code includeProfile} is true for the all-time board only. */
    public record Inputs(List<Integer> interviewScores, List<ExamResult> exams, int profileCompletion, boolean includeProfile) {}

    public record Result(int interviews, int exams, int profile, int total, List<String> badges) {}

    public static Result compute(Inputs in) {
        List<Integer> counted = in.interviewScores().stream().filter(s -> s != null && s >= MIN_INTERVIEW_SCORE)
                .map(s -> Math.min(s, 100)).sorted(Comparator.reverseOrder()).limit(MAX_INTERVIEWS).toList();
        int interviews = counted.stream().mapToInt(LeaderboardPoints::interviewPoints).sum();

        List<ExamResult> countedExams = in.exams().stream().sorted(Comparator.comparingInt(LeaderboardPoints::examPoints).reversed())
                .limit(MAX_EXAMS).toList();
        int exams = countedExams.stream().mapToInt(LeaderboardPoints::examPoints).sum();

        int completion = Math.max(0, Math.min(100, in.profileCompletion()));
        int profile = in.includeProfile() ? (int) Math.round(completion * 0.2) : 0;

        List<String> badges = new ArrayList<>();
        if (counted.stream().anyMatch(s -> s >= ACE_THRESHOLD)) badges.add(BADGE_INTERVIEW_ACE);
        if (countedExams.stream().anyMatch(e -> e.percent() >= ACE_THRESHOLD)) badges.add(BADGE_EXAM_ACE);
        if (interviews > 0 && exams > 0) badges.add(BADGE_ALL_ROUNDER);
        if (in.includeProfile() && completion >= 100) badges.add(BADGE_PROFILE_STAR);
        return new Result(interviews, exams, profile, interviews + exams + profile, List.copyOf(badges));
    }

    static int interviewPoints(int overallScore) {
        return (int) Math.round(overallScore * 0.5);
    }

    static int examPoints(ExamResult e) {
        double pct = Math.max(0, Math.min(100, e.percent()));
        return (int) Math.round(pct * 0.4) + (e.passed() ? EXAM_PASS_BONUS : 0);
    }

    /** Competition ranking for points sorted high to low: equal points share a rank and the next rank skips (1, 1, 3). */
    public static int[] ranks(List<Integer> pointsDescending) {
        int[] ranks = new int[pointsDescending.size()];
        for (int i = 0; i < ranks.length; i++) {
            ranks[i] = i > 0 && pointsDescending.get(i).equals(pointsDescending.get(i - 1)) ? ranks[i - 1] : i + 1;
        }
        return ranks;
    }
}
