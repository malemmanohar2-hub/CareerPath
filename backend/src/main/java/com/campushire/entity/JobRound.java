package com.campushire.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "job_rounds")
@Getter @Setter @NoArgsConstructor
public class JobRound {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "job_id", nullable = false)
    private Long jobId;

    @Column(name = "round_no", nullable = false)
    private int roundNo;

    @Column(name = "round_type", nullable = false, length = 20)
    private String roundType;

    @Column(length = 255)
    private String description;
}
