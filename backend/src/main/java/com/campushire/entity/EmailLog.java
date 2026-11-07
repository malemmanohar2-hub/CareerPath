package com.campushire.entity;

import com.campushire.entity.enums.EmailStatus;
import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/** Delivery log. The email body (which can contain a token link) is intentionally not stored. */
@Entity
@Table(name = "email_logs")
@Getter @Setter @NoArgsConstructor
public class EmailLog {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "to_address", nullable = false, length = 190)
    private String toAddress;

    @Column(nullable = false, length = 60)
    private String template;

    @Column(nullable = false, length = 200)
    private String subject;

    /** Kept only until the email is delivered, so a failure can be retried. Never set for emails that carry a one-time link. */
    @Column(columnDefinition = "MEDIUMTEXT")
    private String body;

    /** In-app path the email's button opens (e.g. /student/offers); null when there is none. */
    @Column(length = 255)
    private String link;

    @Column(name = "dedupe_key", length = 120)
    private String dedupeKey;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private EmailStatus status = EmailStatus.PENDING;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "last_error", length = 500)
    private String lastError;

    @Column(name = "next_retry_at")
    private Instant nextRetryAt;

    @Column(name = "sent_at")
    private Instant sentAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
