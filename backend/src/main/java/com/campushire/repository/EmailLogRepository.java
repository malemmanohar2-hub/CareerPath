package com.campushire.repository;

import com.campushire.entity.EmailLog;
import com.campushire.entity.enums.EmailStatus;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EmailLogRepository extends JpaRepository<EmailLog, Long> {

    boolean existsByToAddressAndDedupeKey(String toAddress, String dedupeKey);

    /** Emails to send now: failed ones whose wait is over, and queued ones that were never sent. Only if the text is still stored. */
    @Query("select e from EmailLog e where e.body is not null and ("
            + "(e.status = com.campushire.entity.enums.EmailStatus.FAILED and e.nextRetryAt <= :now) or "
            + "(e.status = com.campushire.entity.enums.EmailStatus.PENDING and e.createdAt < :stale)) order by e.id")
    List<EmailLog> findDue(@Param("now") Instant now, @Param("stale") Instant stale, Pageable pageable);

    @Query("select e from EmailLog e where (:status is null or e.status = :status) "
            + "and (:q is null or lower(e.toAddress) like :q or lower(e.subject) like :q) order by e.createdAt desc, e.id desc")
    Page<EmailLog> search(@Param("status") EmailStatus status, @Param("q") String q, Pageable pageable);

    @Query("select e.status, count(e) from EmailLog e group by e.status")
    List<Object[]> countByStatus();
}
