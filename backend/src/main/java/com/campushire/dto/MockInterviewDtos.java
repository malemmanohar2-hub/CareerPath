package com.campushire.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

/** The mock interview coach (contract: docs/API_MOCK_INTERVIEW.md). Validation messages are fixed texts and never echo input. */
public final class MockInterviewDtos {

    private MockInterviewDtos() {}

    public static final int MIN_QUESTIONS = 3;
    public static final int MAX_QUESTIONS = 10;
    public static final int DEFAULT_QUESTIONS = 5;
    public static final int MAX_ANSWER_CHARS = 3000;

    public record StartRequest(
            @NotBlank(message = "Choose a kind of interview.")
            @Pattern(regexp = "HR|BEHAVIORAL|TECHNICAL|MIXED", message = "kind must be HR, BEHAVIORAL, TECHNICAL or MIXED") String kind,
            Long jobId,
            @Min(value = MIN_QUESTIONS, message = "count must be between 3 and 10")
            @Max(value = MAX_QUESTIONS, message = "count must be between 3 and 10") Integer count) {}

    public record AnswerRequest(
            @NotNull(message = "index is required") @Min(value = 0, message = "index is out of range") Integer index,
            @NotBlank(message = "Write an answer first.")
            @Size(max = MAX_ANSWER_CHARS, message = "An answer can have at most 3000 characters.") String answer) {}

    /** What the student sees of a question. Model-answer points are only sent with the feedback. */
    public record QuestionView(int index, String text, String category, String skill, String tip) {}

    public record SessionStart(Long id, String kind, Long jobId, String jobTitle, String mode, String status,
                               List<QuestionView> questions, Instant createdAt) {}

    public record AnswerFeedback(int index, int score, List<String> strengths, List<String> improvements, String sampleAnswer, String mode) {}

    public record CategoryScore(String category, int score) {}

    public record FinishResult(Long id, String status, int overallScore, String grade, String summary,
                               List<CategoryScore> categoryScores, List<String> topTips, int answered, int total) {}

    public record HistoryItem(Long id, String kind, String jobTitle, Integer overallScore, String status, int answered, int total,
                              Instant createdAt) {}

    public record AnswerView(int index, String answer, int score, List<String> strengths, List<String> improvements,
                             String sampleAnswer, String mode) {}

    public record SessionDetail(Long id, String kind, Long jobId, String jobTitle, String mode, String status,
                                List<QuestionView> questions, List<AnswerView> answers, FinishResult result,
                                Instant createdAt, Instant finishedAt) {}
}
