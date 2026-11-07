package com.campushire.repository;

import com.campushire.entity.PlacementDrive;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PlacementDriveRepository extends JpaRepository<PlacementDrive, Long> {

    List<PlacementDrive> findAllByOrderByStartDateDescIdDesc();

    /** Drives that are planned or ongoing and have not ended yet: what students and recruiters care about. */
    @Query("select d from PlacementDrive d where d.status in ('PLANNED','ONGOING') and d.endDate >= :today order by d.startDate asc")
    List<PlacementDrive> upcoming(@Param("today") LocalDate today);

    @Query("select d from PlacementDrive d where d.endDate >= :from and d.startDate <= :to and d.status <> 'CANCELLED' order by d.startDate asc")
    List<PlacementDrive> overlapping(@Param("from") LocalDate from, @Param("to") LocalDate to);
}
