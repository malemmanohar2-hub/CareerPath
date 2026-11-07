package com.campushire.scheduler;

import com.campushire.notification.EmailRetryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Every 5 minutes: try again the emails that failed and are due, and any that were queued but never sent. */
@Component
@RequiredArgsConstructor
@Slf4j
public class EmailRetryJob {

    private final EmailRetryService retries;

    @Scheduled(initialDelayString = "${campushire.mail.retry-initial-delay-ms:90000}",
            fixedDelayString = "${campushire.mail.retry-interval-ms:300000}")
    public void run() {
        try {
            int delivered = retries.retryDue();
            if (delivered > 0) {
                log.info("Re-sent {} email(s) that had failed", delivered);
            }
        } catch (RuntimeException e) {
            log.warn("Email retry run failed: {}", e.getClass().getSimpleName());
        }
    }
}
