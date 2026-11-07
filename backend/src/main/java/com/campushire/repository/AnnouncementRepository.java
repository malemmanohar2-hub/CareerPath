package com.campushire.repository;

import com.campushire.entity.Announcement;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AnnouncementRepository extends JpaRepository<Announcement, Long> {

    /** What a person with this audience sees: not expired, addressed to everyone or to them. Pinned first, then newest. */
    @Query("select a from Announcement a where (a.expiresAt is null or a.expiresAt > :now) and (a.audience = 'ALL' or a.audience = :audience) "
            + "order by a.pinned desc, a.createdAt desc, a.id desc")
    List<Announcement> visibleTo(@Param("audience") String audience, @Param("now") Instant now, Pageable pageable);

    /** The placement office sees every current notice, whoever it is addressed to. */
    @Query("select a from Announcement a where (a.expiresAt is null or a.expiresAt > :now) order by a.pinned desc, a.createdAt desc, a.id desc")
    List<Announcement> currentForOffice(@Param("now") Instant now, Pageable pageable);

    @Query("select a from Announcement a order by a.pinned desc, a.createdAt desc, a.id desc")
    Page<Announcement> all(Pageable pageable);
}
