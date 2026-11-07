package com.campushire.repository;

import com.campushire.dto.AdminDtos.CompanyRow;
import com.campushire.dto.AdminDtos.RecruiterRow;
import com.campushire.dto.AdminDtos.StudentRow;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.UserStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Read-only list queries for the placement office. Declared on StudentProfile's repository type so Spring Data
 * can host them; filters are optional (null = no filter). Search terms arrive already lower-cased with % wildcards.
 */
public interface AdminQueryRepository extends JpaRepository<StudentProfile, Long> {

    @Query(value = "select new com.campushire.dto.AdminDtos$StudentRow(sp.id, u.id, u.fullName, u.email, sp.rollNumber, "
            + "sp.collegeName, sp.department, sp.graduationYear, sp.cgpa, sp.enrollmentStatus, sp.placementStatus, "
            + "sp.profileCompletion, u.status, u.createdAt) from StudentProfile sp join sp.user u "
            + "where (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(sp.rollNumber) like :q) "
            + "and (:enrollment is null or sp.enrollmentStatus = :enrollment) "
            + "and (:status is null or u.status = :status) order by u.createdAt desc",
            countQuery = "select count(sp) from StudentProfile sp join sp.user u "
            + "where (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(sp.rollNumber) like :q) "
            + "and (:enrollment is null or sp.enrollmentStatus = :enrollment) "
            + "and (:status is null or u.status = :status)")
    Page<StudentRow> searchStudents(@Param("q") String q, @Param("enrollment") String enrollment,
                                    @Param("status") UserStatus status, Pageable pageable);

    @Query(value = "select new com.campushire.dto.AdminDtos$RecruiterRow(rp.id, u.id, u.fullName, u.email, u.phone, "
            + "rp.designation, c.id, c.name, c.website, c.emailDomain, c.verificationStatus, u.status, u.emailVerified, "
            + "u.createdAt) from RecruiterProfile rp join rp.user u join rp.company c "
            + "where (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(c.name) like :q) "
            + "and (:status is null or c.verificationStatus = :status) order by u.createdAt desc",
            countQuery = "select count(rp) from RecruiterProfile rp join rp.user u join rp.company c "
            + "where (:q is null or lower(u.fullName) like :q or lower(u.email) like :q or lower(c.name) like :q) "
            + "and (:status is null or c.verificationStatus = :status)")
    Page<RecruiterRow> searchRecruiters(@Param("q") String q, @Param("status") CompanyStatus status, Pageable pageable);

    @Query(value = "select new com.campushire.dto.AdminDtos$CompanyRow(c.id, c.name, c.website, c.emailDomain, c.industry, "
            + "c.verificationStatus, c.reviewRemarks, c.reviewedAt, "
            + "(select count(rp) from RecruiterProfile rp where rp.company = c), "
            + "(select count(d) from CompanyVerification d where d.companyId = c.id), c.createdAt) from Company c "
            + "where (:q is null or lower(c.name) like :q or lower(c.emailDomain) like :q) "
            + "and (:status is null or c.verificationStatus = :status) order by c.createdAt desc",
            countQuery = "select count(c) from Company c "
            + "where (:q is null or lower(c.name) like :q or lower(c.emailDomain) like :q) "
            + "and (:status is null or c.verificationStatus = :status)")
    Page<CompanyRow> searchCompanies(@Param("q") String q, @Param("status") CompanyStatus status, Pageable pageable);

    @Query("select count(sp) from StudentProfile sp where sp.enrollmentStatus = :status")
    long countByEnrollment(@Param("status") String status);

    @Query("select count(sp) from StudentProfile sp where sp.placementStatus = 'PLACED'")
    long countPlaced();

    @Query("select count(c) from Company c where c.verificationStatus = :status")
    long countCompaniesByStatus(@Param("status") CompanyStatus status);

    @Query("select count(rp) from RecruiterProfile rp")
    long countRecruiters();

    @Query("select count(sp) from StudentProfile sp")
    long countStudents();
}
