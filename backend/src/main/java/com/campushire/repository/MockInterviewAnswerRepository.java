package com.campushire.repository;

import com.campushire.entity.MockInterviewAnswer;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MockInterviewAnswerRepository extends JpaRepository<MockInterviewAnswer, Long> {

    List<MockInterviewAnswer> findByInterviewIdOrderByQuestionIndexAsc(Long interviewId);

    Optional<MockInterviewAnswer> findByInterviewIdAndQuestionIndex(Long interviewId, int questionIndex);

    long countByInterviewId(Long interviewId);

    @Modifying
    @Query("delete from MockInterviewAnswer a where a.interviewId = :interviewId")
    int deleteByInterview(@Param("interviewId") Long interviewId);
}
