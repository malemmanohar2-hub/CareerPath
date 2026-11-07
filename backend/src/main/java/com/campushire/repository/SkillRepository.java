package com.campushire.repository;

import com.campushire.entity.Skill;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SkillRepository extends JpaRepository<Skill, Integer> {
    Optional<Skill> findByNameIgnoreCase(String name);

    List<Skill> findTop20ByNameContainingIgnoreCaseOrderByNameAsc(String fragment);
}
