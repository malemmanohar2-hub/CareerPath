package com.campushire.repository;

import com.campushire.entity.AcademicRecord;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AcademicRecordRepository extends JpaRepository<AcademicRecord, Long> {
    List<AcademicRecord> findByStudentIdOrderByYearOfPassDescIdDesc(Long studentId);

    Optional<AcademicRecord> findByIdAndStudentId(Long id, Long studentId);
}
