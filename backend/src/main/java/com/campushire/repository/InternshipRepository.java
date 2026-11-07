package com.campushire.repository;

import com.campushire.entity.Internship;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InternshipRepository extends JpaRepository<Internship, Long> {
    List<Internship> findByStudentIdOrderByStartDateDescIdDesc(Long studentId);

    List<Internship> findByStudentIdIn(java.util.Collection<Long> studentIds);

    Optional<Internship> findByIdAndStudentId(Long id, Long studentId);

    long countByStudentId(Long studentId);
}
