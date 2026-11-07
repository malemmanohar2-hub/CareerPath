package com.campushire.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "exam_questions")
@Getter @Setter @NoArgsConstructor
public class ExamQuestion {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "exam_id", nullable = false)
    private Long examId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false, length = 60)
    private String topic = "General";

    @Column(nullable = false, columnDefinition = "TEXT")
    private String prompt;

    /** SINGLE or MULTIPLE. */
    @Column(nullable = false, length = 10)
    private String kind = "SINGLE";

    @Column(nullable = false)
    private int marks = 1;
}
