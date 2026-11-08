package com.campushire.repository;

import com.campushire.entity.MockInterview;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MockInterviewRepository extends JpaRepository<MockInterview, Long> {

    Optional<MockInterview> findByIdAndStudentId(Long id, Long studentId);

    List<MockInterview> findTop20ByStudentIdOrderByCreatedAtDescIdDesc(Long studentId);

    /** Sessions still in progress that were started after {@code since} (older ones have expired from the count). */
    long countByStudentIdAndStatusAndCreatedAtAfter(Long studentId, String status, Instant since);

    @Query("select a.interviewId, count(a) from MockInterviewAnswer a where a.interviewId in :ids group by a.interviewId")
    List<Object[]> countAnswers(@Param("ids") List<Long> ids);
}
