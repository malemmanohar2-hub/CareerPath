package com.campushire.repository;

import com.campushire.entity.ExamQuestion;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ExamQuestionRepository extends JpaRepository<ExamQuestion, Long> {

    List<ExamQuestion> findByExamIdOrderByPositionAscIdAsc(Long examId);

    List<ExamQuestion> findByExamIdIn(Collection<Long> examIds);

    /** [examId, question count, total marks] per exam. */
    @Query("select q.examId, count(q), coalesce(sum(q.marks), 0) from ExamQuestion q where q.examId in :ids group by q.examId")
    List<Object[]> totals(@Param("ids") Collection<Long> ids);

    @Modifying(flushAutomatically = true)
    @Query("delete from ExamQuestion q where q.examId = :examId")
    void deleteAllByExam(@Param("examId") Long examId);
}
