package com.campushire.repository;

import com.campushire.entity.Certification;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CertificationRepository extends JpaRepository<Certification, Long> {
    List<Certification> findByStudentIdOrderByIssueDateDescIdDesc(Long studentId);

    List<Certification> findByStudentIdIn(java.util.Collection<Long> studentIds);

    Optional<Certification> findByIdAndStudentId(Long id, Long studentId);

    long countByStudentId(Long studentId);
}
