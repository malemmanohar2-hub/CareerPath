package com.campushire.scheduler;

import com.campushire.service.DeadlineReminderService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Every hour: remind students who saved a job, have not applied and whose deadline is within 24 hours (once per student and job). */
@Component
@RequiredArgsConstructor
@Slf4j
public class DeadlineReminderJob {

    private final DeadlineReminderService reminders;

    @Scheduled(initialDelayString = "${campushire.deadlines.reminder-initial-delay-ms:120000}",
            fixedDelayString = "${campushire.deadlines.reminder-interval-ms:3600000}")
    public void run() {
        try {
            int sent = reminders.sendDueReminders();
            if (sent > 0) {
                log.info("Queued {} job deadline reminder(s)", sent);
            }
        } catch (RuntimeException e) {
            log.warn("Deadline reminder run failed: {}", e.getClass().getSimpleName());
        }
    }
}
