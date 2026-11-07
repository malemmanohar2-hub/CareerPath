package com.campushire.service;

import com.campushire.entity.AuditLog;
import com.campushire.repository.AuditLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository repository;

    /** Records who did what. Callers must never pass secrets or personal data beyond ids. */
    public void log(Long actorId, String action, String entityType, Long entityId, String ip) {
        AuditLog entry = new AuditLog();
        entry.setActorId(actorId);
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setIpAddress(ip);
        repository.save(entry);
    }
}
