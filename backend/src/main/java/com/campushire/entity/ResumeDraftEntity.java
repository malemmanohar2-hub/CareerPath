package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

/** A student's editable resume-builder draft (JSON). One row per student. */
@Entity
@Table(name = "resume_drafts")
@Getter @Setter @NoArgsConstructor
public class ResumeDraftEntity {
    @Id
    @Column(name = "student_id")
    private Long studentId;

    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String content;

    @Column(nullable = false, length = 20)
    private String template = "classic";

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public ResumeDraftEntity(Long studentId) {
        this.studentId = studentId;
    }
}
