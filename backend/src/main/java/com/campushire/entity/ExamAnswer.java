package com.campushire.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "exam_answers")
@Getter @Setter @NoArgsConstructor
public class ExamAnswer {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "attempt_id", nullable = false)
    private Long attemptId;

    @Column(name = "question_id", nullable = false)
    private Long questionId;

    /** Selected option ids, comma separated. Empty means the student cleared the answer. */
    @Column(nullable = false, length = 255)
    private String selected = "";

    @Column(precision = 6, scale = 2)
    private BigDecimal awarded;
}
