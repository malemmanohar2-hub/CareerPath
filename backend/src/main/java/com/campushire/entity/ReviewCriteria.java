package com.campushire.entity;

import com.campushire.entity.enums.ReviewCriterion;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One weighted review criterion of a job. A job's weights add up to 100 (enforced by the service). */
@Entity
@Table(name = "review_criteria")
@Getter @Setter @NoArgsConstructor
public class ReviewCriteria {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "job_id", nullable = false)
    private Long jobId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private ReviewCriterion code;

    @Column(nullable = false)
    private int weight;
}
