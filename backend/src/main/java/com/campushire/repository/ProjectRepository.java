package com.campushire.repository;

import com.campushire.entity.Project;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectRepository extends JpaRepository<Project, Long> {
    List<Project> findByStudentIdOrderByCreatedAtDesc(Long studentId);

    List<Project> findByStudentIdIn(java.util.Collection<Long> studentIds);

    /** Ownership-safe lookup: another student's id simply "does not exist". */
    Optional<Project> findByIdAndStudentId(Long id, Long studentId);

    long countByStudentId(Long studentId);
}
