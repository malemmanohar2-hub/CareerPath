package com.campushire.repository;

import com.campushire.entity.Company;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CompanyRepository extends JpaRepository<Company, Long> {
    Optional<Company> findByNameIgnoreCase(String name);

    /** Companies a student may browse: approved ones only, matched on name or industry. */
    @Query(value = "select c from Company c where c.verificationStatus = com.campushire.entity.enums.CompanyStatus.APPROVED "
            + "and (:q is null or lower(c.name) like :q or lower(c.industry) like :q) order by c.name asc",
            countQuery = "select count(c) from Company c where c.verificationStatus = com.campushire.entity.enums.CompanyStatus.APPROVED "
            + "and (:q is null or lower(c.name) like :q or lower(c.industry) like :q)")
    Page<Company> searchApproved(@Param("q") String q, Pageable pageable);
}
