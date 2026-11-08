package com.campushire.service;

/**
 * The one job-fit formula. The student's "How well do I match this job?" card ({@link JobMatchService}) and the recruiter's
 * best-fit ranking ({@link BestFitService}) both use it, so a student sees the same number a company sees. Pure and advisory:
 * it never decides eligibility or affects an application.
 */
public final class MatchScore {

    public static final int W_REQUIRED = 70;
    public static final int W_PREFERRED = 20;
    public static final int W_ELIGIBILITY = 10;

    private MatchScore() {}

    /**
     * 70% required coverage + 20% preferred coverage + 10% eligibility (all or nothing), as a 0-100 integer. A component the
     * job does not list is left out and the rest is rescaled, so a job with no listed skills scores on eligibility alone.
     */
    public static int score(int requiredHave, int requiredTotal, int preferredHave, int preferredTotal, boolean eligible) {
        double points = W_ELIGIBILITY * (eligible ? 1 : 0);
        int weights = W_ELIGIBILITY;
        if (requiredTotal > 0) {
            points += W_REQUIRED * (double) requiredHave / requiredTotal;
            weights += W_REQUIRED;
        }
        if (preferredTotal > 0) {
            points += W_PREFERRED * (double) preferredHave / preferredTotal;
            weights += W_PREFERRED;
        }
        return (int) Math.round(points * 100 / weights);
    }

    /** STRONG from 80, GOOD from 60, PARTIAL from 35, else LOW. */
    public static String verdict(int score) {
        return score >= 80 ? "STRONG" : score >= 60 ? "GOOD" : score >= 35 ? "PARTIAL" : "LOW";
    }
}
