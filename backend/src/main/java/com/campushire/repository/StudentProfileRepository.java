package com.campushire.repository;

import com.campushire.entity.StudentProfile;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudentProfileRepository extends JpaRepository<StudentProfile, Long> {
    Optional<StudentProfile> findByUserId(Long userId);

    boolean existsByCollegeNameIgnoreCaseAndRollNumberIgnoreCase(String collegeName, String rollNumber);

    /** Profiles of ACTIVE users whose enrolment the placement office verified, in id order (for paging through them). */
    @Query("select sp from StudentProfile sp join fetch sp.user u where u.status = com.campushire.entity.enums.UserStatus.ACTIVE "
            + "and sp.enrollmentStatus = 'VERIFIED' and sp.id > :afterId order by sp.id")
    List<StudentProfile> findActiveVerifiedAfter(@Param("afterId") Long afterId, Pageable pageable);

    /** Profiles with the given ids, with their users loaded. */
    @Query("select sp from StudentProfile sp join fetch sp.user where sp.id in :ids")
    List<StudentProfile> findAllWithUser(@Param("ids") java.util.Collection<Long> ids);
}
