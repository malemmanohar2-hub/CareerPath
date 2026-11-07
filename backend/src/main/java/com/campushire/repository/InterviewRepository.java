package com.campushire.repository;

import com.campushire.entity.Interview;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewRepository extends JpaRepository<Interview, Long> {

    /** Interviews of one student that are still live and overlap [start, end). Used to block double-booking. */
    @Query("select count(i) from Interview i where i.applicationId in (select a.id from Application a where a.studentId = :studentId) "
            + "and i.status in (com.campushire.entity.enums.InterviewStatus.SCHEDULED, com.campushire.entity.enums.InterviewStatus.RESCHEDULED, "
            + "com.campushire.entity.enums.InterviewStatus.RESCHEDULE_REQUESTED) "
            + "and i.scheduledStart < :end and i.scheduledEnd > :start and i.id <> :excludeId")
    long countOverlapping(@Param("studentId") Long studentId, @Param("start") Instant start, @Param("end") Instant end,
                          @Param("excludeId") Long excludeId);

    @Query("select i from Interview i where i.applicationId in (select a.id from Application a where a.studentId = :studentId) "
            + "and i.scheduledStart >= :from and i.scheduledStart < :to order by i.scheduledStart asc")
    List<Interview> findForStudent(@Param("studentId") Long studentId, @Param("from") Instant from, @Param("to") Instant to, Pageable pageable);

    @Query("select i from Interview i where i.applicationId in "
            + "(select a.id from Application a, Job j where a.jobId = j.id and j.companyId = :companyId) "
            + "and i.scheduledStart >= :from and i.scheduledStart < :to order by i.scheduledStart asc")
    List<Interview> findForCompany(@Param("companyId") Long companyId, @Param("from") Instant from, @Param("to") Instant to, Pageable pageable);

    @Query("select count(i) from Interview i where i.applicationId in (select a.id from Application a where a.studentId = :studentId) and i.scheduledStart >= :now "
            + "and i.status in (com.campushire.entity.enums.InterviewStatus.SCHEDULED, com.campushire.entity.enums.InterviewStatus.RESCHEDULED, com.campushire.entity.enums.InterviewStatus.RESCHEDULE_REQUESTED)")
    long countUpcomingForStudent(@Param("studentId") Long studentId, @Param("now") Instant now);

    @Query("select i from Interview i where i.scheduledStart >= :from and i.scheduledStart < :to order by i.scheduledStart asc")
    List<Interview> findAllBetween(@Param("from") Instant from, @Param("to") Instant to, Pageable pageable);

    /** Live interviews starting inside the reminder window whose reminder has not gone out yet. */
    @Query("select i from Interview i where i.status in (com.campushire.entity.enums.InterviewStatus.SCHEDULED, "
            + "com.campushire.entity.enums.InterviewStatus.RESCHEDULED) and i.reminderSent = false "
            + "and i.scheduledStart > :now and i.scheduledStart <= :until")
    List<Interview> findDueForReminder(@Param("now") Instant now, @Param("until") Instant until);
}
