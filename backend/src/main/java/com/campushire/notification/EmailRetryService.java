package com.campushire.notification;

import com.campushire.entity.EmailLog;
import com.campushire.entity.enums.EmailStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.EmailLogRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

/** Retries emails that failed (or were queued but never sent, e.g. the server stopped mid-send). */
@Service
@RequiredArgsConstructor
public class EmailRetryService {

    /** A PENDING email older than this was almost certainly lost before sending. */
    private static final Duration STALE_PENDING = Duration.ofMinutes(10);
    private static final int BATCH = 50;

    private final EmailLogRepository logs;
    private final EmailSender sender;

    /** Sends everything that is due. Returns how many were delivered. Not one big transaction: each email is saved on its own. */
    public int retryDue() {
        Instant now = Instant.now();
        List<EmailLog> due = logs.findDue(now, now.minus(STALE_PENDING), PageRequest.of(0, BATCH));
        int delivered = 0;
        for (EmailLog entry : due) {
            if (sender.retry(entry)) {
                delivered++;
            }
        }
        return delivered;
    }

    /** Admin pressed "Send again". Only possible while the text is still stored. */
    public EmailLog retryNow(Long id) {
        EmailLog entry = logs.findById(id).orElseThrow(() -> ApiException.notFound("Email not found."));
        if (entry.getStatus() == EmailStatus.SENT) {
            throw ApiException.conflict("This email was already delivered.", null);
        }
        if (entry.getBody() == null) {
            throw ApiException.conflict("This email carried a one-time link, so its text is not stored. Ask the person to request a new link.", null);
        }
        sender.retry(entry);
        return entry;
    }
}
