package com.campushire.repository;

import com.campushire.entity.ExamAnswer;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ExamAnswerRepository extends JpaRepository<ExamAnswer, Long> {

    List<ExamAnswer> findByAttemptId(Long attemptId);

    List<ExamAnswer> findByAttemptIdIn(Collection<Long> attemptIds);

    Optional<ExamAnswer> findByAttemptIdAndQuestionId(Long attemptId, Long questionId);

    @Modifying(flushAutomatically = true)
    @Query("delete from ExamAnswer a where a.attemptId = :attemptId")
    void deleteAllByAttempt(@Param("attemptId") Long attemptId);
}
