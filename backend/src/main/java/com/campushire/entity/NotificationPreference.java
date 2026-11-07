package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

/** Which optional emails a user wants. No row means both are on. */
@Entity
@Table(name = "notification_preferences")
@Getter @Setter @NoArgsConstructor
public class NotificationPreference {
    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "job_alerts", nullable = false)
    private boolean jobAlerts = true;

    @Column(name = "deadline_reminders", nullable = false)
    private boolean deadlineReminders = true;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public NotificationPreference(Long userId) {
        this.userId = userId;
    }
}
