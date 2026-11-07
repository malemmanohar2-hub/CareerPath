package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.EmailDtos.EmailRow;
import com.campushire.dto.EmailDtos.EmailSummary;
import com.campushire.entity.EmailLog;
import com.campushire.entity.enums.EmailStatus;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailRetryService;
import com.campushire.repository.EmailLogRepository;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Placement officer's view of email delivery: what was sent, what failed, and a manual "send again". */
@Service
@RequiredArgsConstructor
public class EmailAdminService {

    private final EmailLogRepository logs;
    private final EmailRetryService retries;
    private final AuditService audit;

    @Transactional(readOnly = true)
    public PageResponse<EmailRow> list(String status, String q, int page, int size) {
        EmailStatus st = null;
        if (status != null && !status.isBlank()) {
            try {
                st = EmailStatus.valueOf(status.toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("Invalid status filter: " + status, "status");
            }
        }
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
        Page<EmailLog> result = logs.search(st, like, PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        return new PageResponse<>(result.getContent().stream().map(EmailAdminService::toRow).toList(), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public EmailSummary summary() {
        Map<EmailStatus, Long> raw = new EnumMap<>(EmailStatus.class);
        for (Object[] row : logs.countByStatus()) {
            raw.put((EmailStatus) row[0], (Long) row[1]);
        }
        Map<String, Long> counts = java.util.Arrays.stream(EmailStatus.values())
                .collect(Collectors.toMap(Enum::name, s -> raw.getOrDefault(s, 0L), (a, b) -> a, java.util.LinkedHashMap::new));
        return new EmailSummary(counts, counts.values().stream().mapToLong(Long::longValue).sum());
    }

    /** Send again now. Not @Transactional: delivery talks to the mail server and saves its own result. */
    public EmailRow retry(Long adminId, Long id) {
        EmailLog entry = retries.retryNow(id);
        audit.log(adminId, "EMAIL_RETRIED", "EMAIL", id, null);
        return toRow(entry);
    }

    static EmailRow toRow(EmailLog e) {
        boolean canRetry = e.getStatus() != EmailStatus.SENT && e.getBody() != null;
        return new EmailRow(e.getId(), e.getToAddress(), e.getTemplate(), e.getSubject(), e.getStatus(), e.getAttempts(),
                e.getLastError(), e.getNextRetryAt(), e.getSentAt(), e.getCreatedAt(), canRetry);
    }
}
