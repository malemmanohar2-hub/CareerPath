package com.campushire.repository;

import com.campushire.entity.ReviewCriteria;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReviewCriteriaRepository extends JpaRepository<ReviewCriteria, Long> {

    List<ReviewCriteria> findByJobId(Long jobId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from ReviewCriteria rc where rc.jobId = :jobId")
    void deleteAllForJob(@Param("jobId") Long jobId);
}
