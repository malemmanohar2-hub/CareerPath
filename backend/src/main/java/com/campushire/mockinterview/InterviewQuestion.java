package com.campushire.mockinterview;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.util.List;

/**
 * One question of the mock-interview bank. {@code type} is HR, BEHAVIORAL or TECHNICAL (it is also the category the student sees);
 * {@code skill}, {@code keyPoints} and {@code keywords} only exist for technical questions. A session stores its questions in this
 * same shape (as JSON) so it never changes if the bank does.
 */
public record InterviewQuestion(String id, String type, String skill, String text, String tip, List<String> keyPoints,
                                List<String> keywords) {

    public static final String HR = "HR";
    public static final String BEHAVIORAL = "BEHAVIORAL";
    public static final String TECHNICAL = "TECHNICAL";

    public InterviewQuestion {
        keyPoints = keyPoints == null ? List.of() : List.copyOf(keyPoints);
        keywords = keywords == null ? List.of() : List.copyOf(keywords);
    }

    @JsonIgnore
    public boolean isTechnical() {
        return TECHNICAL.equals(type);
    }

    @JsonIgnore
    public boolean isBehavioral() {
        return BEHAVIORAL.equals(type);
    }
}
