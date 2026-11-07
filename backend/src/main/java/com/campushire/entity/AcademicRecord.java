package com.campushire.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "academic_records")
@Getter @Setter @NoArgsConstructor
public class AcademicRecord {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "student_id", nullable = false)
    private Long studentId;

    @Column(nullable = false, length = 20)
    private String level;

    @Column(nullable = false, length = 150)
    private String institution;

    @Column(length = 100)
    private String board;

    @Column(name = "semester")
    private Integer semester;

    @Column(nullable = false, precision = 5, scale = 2)
    private BigDecimal score;

    @Column(name = "score_scale", nullable = false, length = 20)
    private String scoreScale = "PERCENTAGE";

    @Column(name = "year_of_pass")
    private Integer yearOfPass;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
