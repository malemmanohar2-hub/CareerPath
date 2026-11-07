package com.campushire.entity;

import com.campushire.entity.enums.JobStatus;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "jobs")
@Getter @Setter @NoArgsConstructor
public class Job {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "company_id", nullable = false)
    private Long companyId;

    @Column(name = "posted_by", nullable = false)
    private Long postedBy;

    /** The placement drive this job belongs to, if the placement office attached it to one. */
    @Column(name = "drive_id")
    private Long driveId;

    @Column(nullable = false, length = 150)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "job_type", nullable = false, length = 20)
    private String jobType = "FULL_TIME";

    @Column(length = 150)
    private String location;

    @Column(name = "work_mode", nullable = false, length = 10)
    private String workMode = "ONSITE";

    @Column(name = "salary_min_lpa", precision = 6, scale = 2)
    private BigDecimal salaryMinLpa;

    @Column(name = "salary_max_lpa", precision = 6, scale = 2)
    private BigDecimal salaryMaxLpa;

    @Column(name = "min_cgpa", nullable = false, precision = 4, scale = 2)
    private BigDecimal minCgpa = BigDecimal.ZERO;

    @Column(name = "max_active_backlogs", nullable = false)
    private int maxActiveBacklogs;

    @Column(name = "graduation_year")
    private Integer graduationYear;

    /** Comma separated department names; null/blank means every department. */
    @Column(name = "allowed_departments", length = 500)
    private String allowedDepartments;

    @Column(nullable = false)
    private int openings = 1;

    @Column(name = "application_deadline", nullable = false)
    private Instant applicationDeadline;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private JobStatus status = JobStatus.DRAFT;

    @Column(name = "published_at")
    private Instant publishedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
