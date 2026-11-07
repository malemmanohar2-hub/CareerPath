package com.campushire.repository;

import com.campushire.entity.Resume;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ResumeRepository extends JpaRepository<Resume, Long> {
    List<Resume> findByStudentIdOrderByVersionNoDesc(Long studentId);

    Optional<Resume> findByIdAndStudentId(Long id, Long studentId);

    Optional<Resume> findFirstByStudentIdOrderByVersionNoDesc(Long studentId);

    Optional<Resume> findFirstByStudentIdAndActiveTrue(Long studentId);

    long countByStudentId(Long studentId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Resume r set r.active = false where r.studentId = :studentId")
    void deactivateAll(@Param("studentId") Long studentId);
}
