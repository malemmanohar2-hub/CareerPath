package com.campushire.service;

import com.campushire.dto.NotificationDtos.PreferencesRequest;
import com.campushire.dto.NotificationDtos.PreferencesResponse;
import com.campushire.entity.NotificationPreference;
import com.campushire.repository.NotificationPreferenceRepository;
import java.util.Collection;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Which optional emails a person wants. A missing row means both are on. */
@Service
@RequiredArgsConstructor
public class NotificationPreferenceService {

    private final NotificationPreferenceRepository preferences;

    @Transactional(readOnly = true)
    public PreferencesResponse get(Long userId) {
        return preferences.findById(userId).map(p -> new PreferencesResponse(p.isJobAlerts(), p.isDeadlineReminders()))
                .orElse(new PreferencesResponse(true, true));
    }

    @Transactional
    public PreferencesResponse update(Long userId, PreferencesRequest r) {
        NotificationPreference p = preferences.findById(userId).orElseGet(() -> new NotificationPreference(userId));
        p.setJobAlerts(r.jobAlerts());
        p.setDeadlineReminders(r.deadlineReminders());
        preferences.saveAndFlush(p);
        return new PreferencesResponse(p.isJobAlerts(), p.isDeadlineReminders());
    }

    /** Of the given users, those who do NOT want new-job alerts. */
    @Transactional(readOnly = true)
    public Set<Long> jobAlertsOff(Collection<Long> userIds) {
        return userIds.isEmpty() ? Set.of() : preferences.findJobAlertsOff(userIds);
    }

    /** Of the given users, those who do NOT want deadline reminders. */
    @Transactional(readOnly = true)
    public Set<Long> deadlineRemindersOff(Collection<Long> userIds) {
        return userIds.isEmpty() ? Set.of() : preferences.findDeadlineRemindersOff(userIds);
    }
}
