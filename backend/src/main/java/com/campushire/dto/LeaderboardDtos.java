package com.campushire.dto;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;

/** The opt-in leaderboard (contract: docs/API_BEST_FIT_LEADERBOARD.md). A row never carries an id, email, phone or roll number. */
public final class LeaderboardDtos {

    private LeaderboardDtos() {}

    public record OptInRequest(@NotNull(message = "optIn is required") Boolean optIn) {}

    public record OptInView(boolean optIn) {}

    public record Breakdown(int interviews, int exams, int profile) {}

    public record You(Integer rank, int points, int outOf, Breakdown breakdown) {}

    public record Row(int rank, String displayName, String department, int points, List<String> badges, boolean isYou) {}

    public record LeaderboardView(String scope, String period, boolean optedIn, You you, List<Row> top, Instant generatedAt) {}
}
