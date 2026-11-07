package com.campushire.entity;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One stored override of a system setting. Only keys the application knows about are ever read. */
@Entity
@Table(name = "system_settings")
@Getter @Setter @NoArgsConstructor
public class SystemSetting {
    @Id
    @Column(name = "setting_key", length = 80)
    private String key;

    @Column(name = "setting_value", nullable = false, length = 500)
    private String value;

    @Column(name = "updated_at", insertable = false, updatable = false)
    private Instant updatedAt;
}
