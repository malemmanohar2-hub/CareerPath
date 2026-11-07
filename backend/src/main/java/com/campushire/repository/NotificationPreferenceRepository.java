package com.campushire.repository;

import com.campushire.entity.NotificationPreference;
import java.util.Collection;
import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationPreferenceRepository extends JpaRepository<NotificationPreference, Long> {

    /** Users (among the given ids) who switched new-job alerts off. */
    @Query("select p.userId from NotificationPreference p where p.userId in :ids and p.jobAlerts = false")
    Set<Long> findJobAlertsOff(@Param("ids") Collection<Long> ids);

    /** Users (among the given ids) who switched deadline reminders off. */
    @Query("select p.userId from NotificationPreference p where p.userId in :ids and p.deadlineReminders = false")
    Set<Long> findDeadlineRemindersOff(@Param("ids") Collection<Long> ids);
}
