package com.campushire.dto;

import java.math.BigDecimal;
import java.util.List;

/** Aptitude practice. Nothing here that is sent before a check carries an answer key or an explanation. */
public final class PracticeDtos {

    private PracticeDtos() {}

    public record TopicInfo(String topic, int total, int medium, int hard, List<String> subtopics) {}

    public record SessionRequest(List<String> topics, Integer count, String difficulty) {}

    public record PracticeOption(String label) {}

    public record PracticeQuestion(String id, String topic, String subtopic, String difficulty, String kind, int marks, String prompt,
                                   List<PracticeOption> options) {}

    public record SessionResponse(List<PracticeQuestion> questions) {}

    public record AnswerIn(String questionId, List<String> selected) {}

    public record CheckRequest(List<AnswerIn> answers) {}

    public record ReviewOption(String label, boolean correct, boolean selected) {}

    public record ReviewItem(String questionId, String topic, String subtopic, String prompt, String kind, int marks,
                             List<ReviewOption> options, boolean correct, boolean skipped, int awarded, String explanation) {}

    public record TopicScore(String topic, int score, int max, BigDecimal percent) {}

    public record CheckResponse(int score, int max, BigDecimal percent, int correctCount, int answered, int total,
                                List<ReviewItem> items, List<TopicScore> byTopic) {}
}
