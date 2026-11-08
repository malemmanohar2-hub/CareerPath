package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/** A student's answer to one question of a mock interview, with the feedback (JSON) it received. Never logged. */
@Entity
@Table(name = "mock_interview_answers")
@Getter @Setter @NoArgsConstructor
public class MockInterviewAnswer {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "interview_id", nullable = false, updatable = false)
    private Long interviewId;

    @Column(name = "question_index", nullable = false, updatable = false)
    private int questionIndex;

    @Column(name = "question_text", nullable = false, length = 500)
    private String questionText;

    @Column(nullable = false, length = 20)
    private String category;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String answer;

    @Column(nullable = false)
    private int score;

    @Column(name = "feedback_json", nullable = false, columnDefinition = "TEXT")
    private String feedbackJson;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    // toString is deliberately not generated: an answer must never end up in a log line by accident.
}
