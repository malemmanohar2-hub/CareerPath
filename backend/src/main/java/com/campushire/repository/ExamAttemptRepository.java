package com.campushire.repository;

import com.campushire.entity.ExamAttempt;
import com.campushire.entity.enums.AttemptStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ExamAttemptRepository extends JpaRepository<ExamAttempt, Long> {

    List<ExamAttempt> findByExamIdOrderByIdAsc(Long examId);

    List<ExamAttempt> findByExamIdAndStatus(Long examId, AttemptStatus status);

    Optional<ExamAttempt> findByExamIdAndApplicationId(Long examId, Long applicationId);

    Optional<ExamAttempt> findByExamIdAndStudentId(Long examId, Long studentId);

    List<ExamAttempt> findByStudentId(Long studentId);

    /** Row lock, so a double click on Submit or a save racing the submit cannot grade twice. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from ExamAttempt a where a.id = :id")
    Optional<ExamAttempt> lockById(@Param("id") Long id);

    List<ExamAttempt> findByStatusAndDeadlineAtBefore(AttemptStatus status, Instant before);

    /** [examId, status, passed, count]. */
    @Query("select a.examId, a.status, a.passed, count(a) from ExamAttempt a where a.examId in :ids group by a.examId, a.status, a.passed")
    List<Object[]> stats(@Param("ids") Collection<Long> ids);

    /** Attempts nobody has started, in exams that are open right now, that have not been reminded yet. */
    @Query("select a from ExamAttempt a, Exam e where a.examId = e.id and e.status = com.campushire.entity.enums.ExamStatus.PUBLISHED "
            + "and a.status = com.campushire.entity.enums.AttemptStatus.NOT_STARTED and a.reminderSent = false "
            + "and e.opensAt <= :now and e.closesAt > :now")
    List<ExamAttempt> remindable(@Param("now") Instant now);
}
