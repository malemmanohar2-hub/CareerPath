package com.campushire.repository;

import com.campushire.entity.JobRound;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JobRoundRepository extends JpaRepository<JobRound, Long> {
    List<JobRound> findByJobIdInOrderByJobIdAscRoundNoAsc(Collection<Long> jobIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from JobRound r where r.jobId = :jobId")
    void deleteAllForJob(@Param("jobId") Long jobId);
}
