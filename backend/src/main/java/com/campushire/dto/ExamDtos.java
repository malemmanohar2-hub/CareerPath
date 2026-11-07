package com.campushire.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Request and response shapes for online exams. Documented in docs/API_EXAMS.md. */
public final class ExamDtos {

    private ExamDtos() {}

    // ------------------------------------------------------------------ requests

    public record OptionRequest(@NotBlank(message = "Every option needs some text.") @Size(max = 500, message = "An option can have at most 500 characters.") String label,
                                boolean correct) {}

    public record QuestionRequest(@Size(max = 60, message = "A topic can have at most 60 characters.") String topic,
                                  @NotBlank(message = "Every question needs some text.") @Size(max = 4000, message = "A question can have at most 4000 characters.") String prompt,
                                  @NotBlank(message = "Choose a question type.") String kind,
                                  @Min(value = 1, message = "Marks must be between 1 and 20.") @Max(value = 20, message = "Marks must be between 1 and 20.") int marks,
                                  @NotNull(message = "Add the answer options.") @Size(min = 2, max = 6, message = "A question needs between 2 and 6 options.") List<@Valid OptionRequest> options) {}

    public record ExamRequest(@NotNull(message = "Choose the job this exam is for.") Long jobId,
                              @NotBlank(message = "Give the exam a title.") @Size(max = 150, message = "The title can have at most 150 characters.") String title,
                              @Size(max = 5000, message = "The instructions can have at most 5000 characters.") String instructions,
                              @Min(value = 5, message = "The exam must last between 5 and 240 minutes.") @Max(value = 240, message = "The exam must last between 5 and 240 minutes.") int durationMinutes,
                              @NotNull(message = "Set the pass mark.") @DecimalMin(value = "1", message = "The pass mark must be between 1 and 100.") @DecimalMax(value = "100", message = "The pass mark must be between 1 and 100.") BigDecimal passPercent,
                              @NotNull(message = "Set the negative marking (0 for none).") @DecimalMin(value = "0", message = "Negative marking must be between 0 and 1.") @DecimalMax(value = "1", message = "Negative marking must be between 0 and 1.") BigDecimal negativeMarking,
                              boolean shuffle,
                              @NotNull(message = "Set when the exam opens.") Instant opensAt,
                              @NotNull(message = "Set when the exam closes.") Instant closesAt,
                              @Size(max = 100, message = "An exam can have at most 100 questions.") List<@Valid QuestionRequest> questions) {}

    public record WindowRequest(@NotNull(message = "Set the new closing time.") Instant closesAt) {}

    public record DecideRequest(String advanceTo, boolean rejectOthers, @Size(max = 1000, message = "Feedback can have at most 1000 characters.") String feedback) {}

    public record AnswerRequest(@NotNull(message = "Say which question this answer is for.") Long questionId, List<Long> optionIds) {}

    public record ViolationRequest(@NotBlank String type) {}

    // ------------------------------------------------------------------ recruiter / admin responses

    public record ExamStats(long eligible, long assigned, long notStarted, long inProgress, long submitted, long absent, long passed, long failed) {}

    public record ExamSummary(Long id, Long jobId, String jobTitle, String companyName, String title, String status, int durationMinutes,
                              BigDecimal passPercent, BigDecimal negativeMarking, Instant opensAt, Instant closesAt, Instant publishedAt,
                              int questionCount, int totalMarks, ExamStats stats) {}

    public record OptionView(Long id, String label, boolean correct) {}

    public record QuestionView(Long id, int position, String topic, String prompt, String kind, int marks, List<OptionView> options) {}

    public record ExamView(Long id, Long jobId, String jobTitle, String companyName, String title, String status, int durationMinutes,
                           BigDecimal passPercent, BigDecimal negativeMarking, Instant opensAt, Instant closesAt, Instant publishedAt,
                           int questionCount, int totalMarks, ExamStats stats,
                           String instructions, boolean shuffle, List<QuestionView> questions) {}

    public record TopicScore(String topic, BigDecimal earned, int max) {}

    /** Per-topic result of one submitted attempt: marks earned (never below zero), marks available and the percentage. */
    public record TopicFit(String topic, BigDecimal score, int max, BigDecimal percent) {}

    public record ResultRow(Long attemptId, Long applicationId, String studentName, String studentEmail, String department, BigDecimal cgpa,
                            String applicationStatus, String status, BigDecimal score, BigDecimal maxScore, BigDecimal percent, Boolean passed,
                            Instant startedAt, Instant submittedAt, boolean autoSubmitted, Long timeTakenSeconds, int tabSwitches,
                            List<TopicScore> topics, List<TopicFit> topicScores) {}

    public record ResultsSummary(int assigned, int appeared, int absent, int passed, int failed, BigDecimal averagePercent, BigDecimal highestPercent) {}

    public record ExamResults(ExamSummary exam, ResultsSummary summary, List<ResultRow> rows) {}

    public record DecideResult(int advanced, int rejected) {}

    // ------------------------------------------------------------------ student responses

    public record StudentExamRow(Long examId, Long attemptId, Long jobId, String jobTitle, String companyName, String title, int durationMinutes,
                                 int questionCount, int totalMarks, BigDecimal passPercent, Instant opensAt, Instant closesAt, String state,
                                 Instant startedAt, Instant deadlineAt, Instant submittedAt,
                                 BigDecimal score, BigDecimal maxScore, BigDecimal percent, Boolean passed) {}

    public record StudentExamDetail(Long examId, Long attemptId, Long jobId, String jobTitle, String companyName, String title, int durationMinutes,
                                    int questionCount, int totalMarks, BigDecimal passPercent, Instant opensAt, Instant closesAt, String state,
                                    Instant startedAt, Instant deadlineAt, Instant submittedAt,
                                    BigDecimal score, BigDecimal maxScore, BigDecimal percent, Boolean passed,
                                    String instructions, BigDecimal negativeMarking, String applicationStatus) {}

    public record PaperOption(Long id, String label) {}

    public record PaperQuestion(Long id, String topic, String prompt, String kind, int marks, List<PaperOption> options) {}

    public record ExamPaper(Long examId, Long attemptId, String title, int durationMinutes, Instant startedAt, Instant deadlineAt, Instant serverNow,
                            int totalMarks, BigDecimal negativeMarking, List<PaperQuestion> questions, Map<Long, List<Long>> answers) {}

    public record AnswerAck(Instant deadlineAt, Instant serverNow) {}

    public record ViolationAck(int tabSwitches) {}
}
