package com.campushire.entity;

import com.campushire.entity.enums.ReviewCriterion;
import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * A recruiter's manual score for one criterion of one application, with the reason they gave. Automatic scores are
 * computed on demand from the current profile and are not stored, so they can never be stale.
 */
@Entity
@Table(name = "application_scores")
@Getter @Setter @NoArgsConstructor
public class ApplicationScore {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "application_id", nullable = false)
    private Long applicationId;

    @Enumerated(EnumType.STRING)
    @Column(name = "criterion_code", nullable = false, length = 40)
    private ReviewCriterion criterion;

    @Column(name = "manual_score")
    private Integer manualScore;

    @Column(name = "manual_reason", length = 500)
    private String manualReason;

    @Column(name = "updated_by")
    private Long updatedBy;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
