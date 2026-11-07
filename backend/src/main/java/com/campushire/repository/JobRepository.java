package com.campushire.repository;

import com.campushire.entity.Job;
import com.campushire.entity.enums.JobStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JobRepository extends JpaRepository<Job, Long> {

    String OPEN_FILTERS = "and (:q is null or lower(j.title) like :q or lower(j.location) like :q "
            + "or exists (select c.id from Company c where c.id = j.companyId and lower(c.name) like :q)) "
            + "and (:type is null or j.jobType = :type) and (:mode is null or j.workMode = :mode) "
            + "and (:minSalary is null or j.salaryMaxLpa >= :minSalary) and (:since is null or j.publishedAt >= :since)";

    Optional<Job> findByIdAndCompanyId(Long id, Long companyId);

    @Query(value = "select j from Job j where j.companyId = :companyId and (:status is null or j.status = :status) "
            + "and (:q is null or lower(j.title) like :q) order by j.createdAt desc",
            countQuery = "select count(j) from Job j where j.companyId = :companyId and (:status is null or j.status = :status) "
            + "and (:q is null or lower(j.title) like :q)")
    Page<Job> searchForCompany(@Param("companyId") Long companyId, @Param("status") JobStatus status,
                               @Param("q") String q, Pageable pageable);

    /** Jobs a student may browse: published and still before the deadline. The order comes from the Pageable's Sort. */
    @Query(value = "select j from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :now " + OPEN_FILTERS,
            countQuery = "select count(j) from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :now " + OPEN_FILTERS)
    Page<Job> searchOpen(@Param("q") String q, @Param("type") String type, @Param("mode") String mode,
                         @Param("minSalary") BigDecimal minSalary, @Param("since") Instant since,
                         @Param("now") Instant now, Pageable pageable);

    /** Open jobs of the given approved companies, grouped: [companyId, count]. */
    @Query("select j.companyId, count(j) from Job j where j.companyId in :companyIds "
            + "and j.status = com.campushire.entity.enums.JobStatus.PUBLISHED and j.applicationDeadline > :now group by j.companyId")
    List<Object[]> countOpenByCompany(@Param("companyIds") Collection<Long> companyIds, @Param("now") Instant now);

    @Query("select j from Job j where j.companyId = :companyId and j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :now order by j.applicationDeadline asc")
    List<Job> findOpenForCompany(@Param("companyId") Long companyId, @Param("now") Instant now, Pageable pageable);

    @Query("select j from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :now order by j.applicationDeadline asc")
    List<Job> findAllOpen(@Param("now") Instant now, Pageable pageable);

    @Query(value = "select j from Job j where (:status is null or j.status = :status) "
            + "and (:q is null or lower(j.title) like :q "
            + "or exists (select c.id from Company c where c.id = j.companyId and lower(c.name) like :q)) "
            + "order by j.createdAt desc",
            countQuery = "select count(j) from Job j where (:status is null or j.status = :status) "
            + "and (:q is null or lower(j.title) like :q "
            + "or exists (select c.id from Company c where c.id = j.companyId and lower(c.name) like :q))")
    Page<Job> searchAll(@Param("status") JobStatus status, @Param("q") String q, Pageable pageable);

    @Query("select count(j) from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :now")
    long countOpen(@Param("now") Instant now);

    long countByStatus(JobStatus status);

    @Query("select j.status, count(j) from Job j where j.companyId = :companyId group by j.status")
    List<Object[]> countByStatusForCompany(@Param("companyId") Long companyId);

    /** Published jobs whose deadline falls in (from, until]: the ones about to close. */
    @Query("select j from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED "
            + "and j.applicationDeadline > :from and j.applicationDeadline <= :until order by j.applicationDeadline asc")
    List<Job> findClosingBetween(@Param("from") Instant from, @Param("until") Instant until);
}
