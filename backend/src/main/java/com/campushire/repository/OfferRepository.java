package com.campushire.repository;

import com.campushire.dto.OfferDtos.OfferView;
import com.campushire.entity.Offer;
import com.campushire.entity.enums.OfferStatus;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OfferRepository extends JpaRepository<Offer, Long> {

    boolean existsByApplicationId(Long applicationId);

    Optional<Offer> findByApplicationId(Long applicationId);

    List<Offer> findByStatusAndValidUntilBefore(OfferStatus status, Instant cutoff);

    String VIEW = "select new com.campushire.dto.OfferDtos$OfferView(o.id, a.id, j.title, c.name, u.fullName, u.email, o.packageLpa, "
            + "o.designation, o.joiningDate, o.location, o.terms, o.status, o.validUntil, o.publishedAt, o.respondedAt, o.createdAt, a.status) "
            + "from Offer o, Application a, Job j, Company c, StudentProfile sp, User u "
            + "where o.applicationId = a.id and a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u ";
    String COUNT = "select count(o) from Offer o, Application a, Job j, StudentProfile sp, User u, Company c "
            + "where o.applicationId = a.id and a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u ";

    @Query(value = VIEW + "and o.id = :id")
    Optional<OfferView> viewById(@Param("id") Long id);

    @Query(value = VIEW + "and j.companyId = :companyId and (:status is null or o.status = :status) order by o.createdAt desc",
            countQuery = COUNT + "and j.companyId = :companyId and (:status is null or o.status = :status)")
    Page<OfferView> forCompany(@Param("companyId") Long companyId, @Param("status") OfferStatus status, Pageable pageable);

    /** A student never sees drafts. */
    @Query(VIEW + "and a.studentId = :studentId and o.status <> com.campushire.entity.enums.OfferStatus.DRAFT order by o.createdAt desc")
    List<OfferView> forStudent(@Param("studentId") Long studentId);

    @Query(value = VIEW + "and (:status is null or o.status = :status) and (:q is null or lower(u.fullName) like :q or lower(c.name) like :q or lower(j.title) like :q) "
            + "order by o.createdAt desc",
            countQuery = COUNT + "and (:status is null or o.status = :status) and (:q is null or lower(u.fullName) like :q or lower(c.name) like :q or lower(j.title) like :q)")
    Page<OfferView> all(@Param("status") OfferStatus status, @Param("q") String q, Pageable pageable);

    @Query("select o.applicationId from Offer o where o.applicationId in :applicationIds")
    List<Long> applicationsWithOffers(@Param("applicationIds") java.util.Collection<Long> applicationIds);

    /** Published offers still open for an answer (deadline not passed). */
    @Query("select count(o) from Offer o where o.applicationId in (select a.id from Application a where a.studentId = :studentId) "
            + "and o.status = com.campushire.entity.enums.OfferStatus.PUBLISHED and (o.validUntil is null or o.validUntil > :now)")
    long countOpenForStudent(@Param("studentId") Long studentId, @Param("now") Instant now);

    @Query("select count(o) from Offer o where o.applicationId in (select a.id from Application a where a.studentId = :studentId) "
            + "and o.status = com.campushire.entity.enums.OfferStatus.ACCEPTED")
    long countAcceptedForStudent(@Param("studentId") Long studentId);

    /** Offers a student may know about (everything except private drafts). */
    @Query("select o.applicationId from Offer o where o.applicationId in :applicationIds and o.status <> com.campushire.entity.enums.OfferStatus.DRAFT")
    List<Long> applicationsWithVisibleOffers(@Param("applicationIds") java.util.Collection<Long> applicationIds);
}
