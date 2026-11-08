package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/** One mock interview session of one student. The questions are stored as JSON so the session never changes under the student. */
@Entity
@Table(name = "mock_interviews")
@Getter @Setter @NoArgsConstructor
public class MockInterview {
    public static final String IN_PROGRESS = "IN_PROGRESS";
    public static final String COMPLETED = "COMPLETED";

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "student_id", nullable = false, updatable = false)
    private Long studentId;

    @Column(nullable = false, length = 20, updatable = false)
    private String kind;

    @Column(name = "job_id", updatable = false)
    private Long jobId;

    @Column(name = "job_title", length = 200, updatable = false)
    private String jobTitle;

    @Column(nullable = false, length = 10, updatable = false)
    private String mode = "BASIC";

    @Column(nullable = false, length = 20)
    private String status = IN_PROGRESS;

    @Column(name = "question_count", nullable = false, updatable = false)
    private int questionCount;

    @Column(name = "questions_json", nullable = false, updatable = false, columnDefinition = "LONGTEXT")
    private String questionsJson;

    @Column(name = "overall_score")
    private Integer overallScore;

    @Column(name = "result_json", columnDefinition = "LONGTEXT")
    private String resultJson;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "finished_at")
    private Instant finishedAt;
}
