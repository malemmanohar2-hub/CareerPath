package com.campushire.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Best-fit candidates for a job (contract: docs/API_BEST_FIT_LEADERBOARD.md). Nothing here identifies a student beyond what candidate search shows. */
public final class BestFitDtos {

    private BestFitDtos() {}

    public static final int DEFAULT_LIMIT = 25;
    public static final int MAX_LIMIT = 50;

    public record BestFitItem(Long profileId, String name, String department, Integer graduationYear, BigDecimal cgpa,
                              int score, String verdict, List<String> matchedSkills, List<String> missingSkills,
                              boolean eligible, boolean alreadyApplied, boolean alreadyInvited) {

        public BestFitItem withFlags(boolean applied, boolean invited) {
            return new BestFitItem(profileId, name, department, graduationYear, cgpa, score, verdict, matchedSkills, missingSkills,
                    eligible, applied, invited);
        }
    }

    public record BestFitResponse(Long jobId, String jobTitle, Instant generatedAt, int scanned, List<BestFitItem> items) {}
}
