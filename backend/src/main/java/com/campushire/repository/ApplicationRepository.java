package com.campushire.repository;

import com.campushire.entity.Application;
import com.campushire.entity.enums.ApplicationStatus;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ApplicationRepository extends JpaRepository<Application, Long> {

    boolean existsByStudentIdAndJobId(Long studentId, Long jobId);

    Optional<Application> findByStudentIdAndJobId(Long studentId, Long jobId);

    Optional<Application> findByIdAndStudentId(Long id, Long studentId);

    List<Application> findByStudentIdOrderByAppliedAtDesc(Long studentId);

    List<Application> findByStudentIdAndJobIdIn(Long studentId, Collection<Long> jobIds);

    long countByJobId(Long jobId);

    long countByJobIdAndStatusIn(Long jobId, Collection<com.campushire.entity.enums.ApplicationStatus> statuses);

    List<Application> findByJobIdAndStatusIn(Long jobId, Collection<com.campushire.entity.enums.ApplicationStatus> statuses);

    long countByStudentId(Long studentId);

    long countByStudentIdAndStatus(Long studentId, ApplicationStatus status);

    /** Applications still in play: everything except those that ended (rejected, withdrawn, offer accepted or declined). */
    @Query("select count(a) from Application a where a.studentId = :studentId and a.status not in ("
            + "com.campushire.entity.enums.ApplicationStatus.REJECTED, com.campushire.entity.enums.ApplicationStatus.WITHDRAWN, "
            + "com.campushire.entity.enums.ApplicationStatus.OFFER_ACCEPTED, com.campushire.entity.enums.ApplicationStatus.OFFER_DECLINED)")
    long countActiveByStudent(@Param("studentId") Long studentId);

    @Query(value = "select new com.campushire.dto.ApplicationDtos$RecruiterAppProjection(a.id, j.id, j.title, u.fullName, u.email, "
            + "sp.department, sp.cgpa, sp.graduationYear, a.status, a.appliedAt, r.versionNo) "
            + "from Application a, Job j, StudentProfile sp, User u, Resume r "
            + "where a.jobId = j.id and j.companyId = :companyId and a.studentId = sp.id and sp.user = u and a.resumeId = r.id "
            + "and (:jobId is null or j.id = :jobId) and (:status is null or a.status = :status) "
            + "and (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(j.title) like :q) "
            + "order by a.appliedAt desc",
            countQuery = "select count(a) from Application a, Job j, StudentProfile sp, User u, Resume r "
            + "where a.jobId = j.id and j.companyId = :companyId and a.studentId = sp.id and sp.user = u and a.resumeId = r.id "
            + "and (:jobId is null or j.id = :jobId) and (:status is null or a.status = :status) "
            + "and (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(j.title) like :q)")
    org.springframework.data.domain.Page<com.campushire.dto.ApplicationDtos.RecruiterAppProjection> searchForCompany(
            @Param("companyId") Long companyId, @Param("jobId") Long jobId, @Param("status") ApplicationStatus status,
            @Param("q") String q, org.springframework.data.domain.Pageable pageable);

    @Query("select a.status, count(a) from Application a "
            + "where a.jobId in (select j.id from Job j where j.companyId = :companyId) group by a.status")
    List<Object[]> countByStatusForCompany(@Param("companyId") Long companyId);

    @Query("select a.jobId, count(a) from Application a where a.jobId in :jobIds group by a.jobId")
    List<Object[]> countsByJob(@Param("jobIds") Collection<Long> jobIds);

    /** Of the given students, the ids of those who applied for the job (one query, for the best-fit flags). */
    @Query("select a.studentId from Application a where a.jobId = :jobId and a.studentId in :studentIds")
    List<Long> findAppliedStudentIds(@Param("jobId") Long jobId,
                                     @Param("studentIds") Collection<Long> studentIds);
}
