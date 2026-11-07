package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/** The verifiable proof of one accepted offer. The random code is the only thing a public link carries. */
@Entity
@Table(name = "placement_credentials")
@Getter @Setter @NoArgsConstructor
public class PlacementCredential {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 24, updatable = false)
    private String code;

    @Column(name = "offer_id", nullable = false, updatable = false)
    private Long offerId;

    @Column(name = "student_id", nullable = false, updatable = false)
    private Long studentId;

    @CreationTimestamp
    @Column(name = "issued_at", nullable = false, updatable = false)
    private Instant issuedAt;
}
