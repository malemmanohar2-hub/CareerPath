package com.campushire.repository;

import com.campushire.entity.CompanyVerification;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CompanyVerificationRepository extends JpaRepository<CompanyVerification, Long> {
    List<CompanyVerification> findByCompanyIdOrderBySubmittedAtDescIdDesc(Long companyId);

    Optional<CompanyVerification> findByIdAndCompanyId(Long id, Long companyId);

    long countByCompanyId(Long companyId);

    /** Applies a company decision to every document still awaiting review. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update CompanyVerification d set d.status = :status, d.reviewedBy = :reviewer, d.reviewRemarks = :remarks, "
            + "d.reviewedAt = :now where d.companyId = :companyId and d.status = 'PENDING'")
    int reviewPending(@Param("companyId") Long companyId, @Param("status") String status,
                      @Param("reviewer") Long reviewer, @Param("remarks") String remarks, @Param("now") Instant now);
}
