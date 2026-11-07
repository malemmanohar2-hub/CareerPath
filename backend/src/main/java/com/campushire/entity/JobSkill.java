package com.campushire.entity;

import jakarta.persistence.*;
import java.io.Serializable;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "job_skills")
@Getter @Setter @NoArgsConstructor
public class JobSkill {

    @Embeddable
    @Getter @Setter @NoArgsConstructor @EqualsAndHashCode
    public static class Id implements Serializable {
        @Column(name = "job_id")
        private Long jobId;
        @Column(name = "skill_id")
        private Integer skillId;

        public Id(Long jobId, Integer skillId) {
            this.jobId = jobId;
            this.skillId = skillId;
        }
    }

    @EmbeddedId
    private Id id;

    /** true = required, false = preferred. */
    @Column(nullable = false)
    private boolean required = true;

    public JobSkill(Long jobId, Integer skillId, boolean required) {
        this.id = new Id(jobId, skillId);
        this.required = required;
    }
}
