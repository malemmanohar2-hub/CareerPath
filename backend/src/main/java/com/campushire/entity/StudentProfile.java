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
@Table(name = "student_profiles")
@Getter @Setter @NoArgsConstructor
public class StudentProfile {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(name = "roll_number", nullable = false, length = 40)
    private String rollNumber;

    @Column(name = "college_name", nullable = false, length = 150)
    private String collegeName;

    @Column(length = 150)
    private String university;

    @Column(nullable = false, length = 100)
    private String department;

    @Column(name = "academic_year")
    private Integer academicYear;

    @Column(name = "graduation_year")
    private Integer graduationYear;

    @Column(precision = 4, scale = 2)
    private BigDecimal cgpa;

    @Column(name = "active_backlogs", nullable = false)
    private int activeBacklogs;

    @Column(name = "backlog_history", nullable = false)
    private int backlogHistory;

    @Column(length = 255)
    private String address;

    @Column(name = "photo_path", length = 255)
    private String photoPath;

    @Column(name = "github_url", length = 255)
    private String githubUrl;

    @Column(name = "linkedin_url", length = 255)
    private String linkedinUrl;

    @Column(columnDefinition = "TEXT")
    private String summary;

    @Column(columnDefinition = "TEXT")
    private String achievements;

    @Column(name = "enrollment_status", nullable = false, length = 20)
    private String enrollmentStatus = "UNVERIFIED";

    @Column(name = "placement_status", nullable = false, length = 20)
    private String placementStatus = "NOT_PLACED";

    @Column(name = "enrollment_remarks", length = 255)
    private String enrollmentRemarks;

    @Column(name = "enrollment_reviewed_at")
    private Instant enrollmentReviewedAt;

    @Column(name = "profile_completion", nullable = false)
    private int profileCompletion;

    /** Whether companies may find this student in candidate search. Students can switch it off at any time. */
    @Column(nullable = false)
    private boolean searchable = true;

    /** Whether this student shows on the leaderboard. Off until the student switches it on; they can leave at any time. */
    @Column(name = "leaderboard_opt_in", nullable = false)
    private boolean leaderboardOptIn = false;

    /** When the student last joined the leaderboard; null while they are not on it. */
    @Column(name = "leaderboard_opted_at")
    private Instant leaderboardOptedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
