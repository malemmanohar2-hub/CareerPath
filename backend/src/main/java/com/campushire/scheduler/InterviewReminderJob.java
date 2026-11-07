package com.campushire.scheduler;

import com.campushire.service.InterviewService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Every 15 minutes: remind students and recruiters about interviews starting within 24 hours (once per interview). */
@Component
@RequiredArgsConstructor
@Slf4j
public class InterviewReminderJob {

    private final InterviewService interviews;

    @Scheduled(initialDelayString = "${campushire.interviews.reminder-initial-delay-ms:60000}",
            fixedDelayString = "${campushire.interviews.reminder-interval-ms:900000}")
    public void run() {
        try {
            int sent = interviews.sendDueReminders();
            if (sent > 0) {
                log.info("Sent interview reminders for {} interview(s)", sent);
            }
        } catch (RuntimeException e) {
            log.warn("Interview reminder run failed: {}", e.getClass().getSimpleName());
        }
    }
}
