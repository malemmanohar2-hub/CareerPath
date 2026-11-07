package com.campushire.entity;

import jakarta.persistence.*;
import java.io.Serializable;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "student_skills")
@Getter @Setter @NoArgsConstructor
public class StudentSkill {

    @Embeddable
    @Getter @Setter @NoArgsConstructor @EqualsAndHashCode
    public static class Id implements Serializable {
        @Column(name = "student_id")
        private Long studentId;
        @Column(name = "skill_id")
        private Integer skillId;

        public Id(Long studentId, Integer skillId) {
            this.studentId = studentId;
            this.skillId = skillId;
        }
    }

    @EmbeddedId
    private Id id;

    @Column(nullable = false, length = 20)
    private String proficiency = "INTERMEDIATE";

    public StudentSkill(Long studentId, Integer skillId, String proficiency) {
        this.id = new Id(studentId, skillId);
        this.proficiency = proficiency;
    }
}
