package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One uploaded verification document (registration certificate, GST letter, ID card...). */
@Entity
@Table(name = "company_verifications")
@Getter @Setter @NoArgsConstructor
public class CompanyVerification {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "company_id", nullable = false)
    private Long companyId;

    @Column(name = "submitted_by", nullable = false)
    private Long submittedBy;

    @Column(name = "document_type", nullable = false, length = 60)
    private String documentType;

    @Column(name = "document_path", length = 255)
    private String documentPath;

    @Column(name = "original_filename", length = 255)
    private String originalFilename;

    @Column(nullable = false, length = 20)
    private String status = "PENDING";

    @Column(name = "reviewed_by")
    private Long reviewedBy;

    @Column(name = "review_remarks", length = 500)
    private String reviewRemarks;

    @org.hibernate.annotations.CreationTimestamp
    @Column(name = "submitted_at", nullable = false, updatable = false)
    private Instant submittedAt;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;
}
