package com.campushire.repository;

import com.campushire.entity.Exam;
import com.campushire.entity.enums.ExamStatus;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ExamRepository extends JpaRepository<Exam, Long> {

    Optional<Exam> findByJobId(Long jobId);

    List<Exam> findAllByOrderByCreatedAtDescIdDesc();

    @Query("select e from Exam e where e.jobId in (select j.id from Job j where j.companyId = :companyId) "
            + "order by e.createdAt desc, e.id desc")
    List<Exam> findForCompany(@Param("companyId") Long companyId);

    /** Published exams whose window has ended and that have not been closed yet. */
    List<Exam> findByStatusAndClosesAtBefore(ExamStatus status, Instant before);
}
