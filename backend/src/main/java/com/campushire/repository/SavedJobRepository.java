package com.campushire.repository;

import com.campushire.entity.SavedJob;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SavedJobRepository extends JpaRepository<SavedJob, Long> {

    boolean existsByStudentIdAndJobId(Long studentId, Long jobId);

    List<SavedJob> findByStudentIdOrderBySavedAtDescIdDesc(Long studentId);

    long countByStudentId(Long studentId);

    @Query("select s.jobId from SavedJob s where s.studentId = :studentId and s.jobId in :jobIds")
    Set<Long> findSavedJobIds(@Param("studentId") Long studentId, @Param("jobIds") Collection<Long> jobIds);

    @Modifying
    @Query("delete from SavedJob s where s.studentId = :studentId and s.jobId = :jobId")
    int deleteByStudentAndJob(@Param("studentId") Long studentId, @Param("jobId") Long jobId);

    /** Students who bookmarked the job and have no application for it (any status). */
    @Query("select s.studentId from SavedJob s where s.jobId = :jobId and not exists "
            + "(select a.id from Application a where a.studentId = s.studentId and a.jobId = :jobId)")
    List<Long> findStudentIdsSavedNotApplied(@Param("jobId") Long jobId);
}
