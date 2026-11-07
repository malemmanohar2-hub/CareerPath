package com.campushire.dto;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;

public final class NotificationDtos {

    private NotificationDtos() {}

    public record NotificationResponse(Long id, String type, String title, String message, String link, boolean read, Instant createdAt) {}

    public record UnreadCount(long count) {}

    /** First event on a new live stream. */
    public record ReadyEvent(long unread) {}

    public record PreferencesResponse(boolean jobAlerts, boolean deadlineReminders) {}

    /** Both flags are required so a typo cannot silently switch something off. */
    public record PreferencesRequest(@NotNull(message = "jobAlerts is required") Boolean jobAlerts,
                                     @NotNull(message = "deadlineReminders is required") Boolean deadlineReminders) {}
}
