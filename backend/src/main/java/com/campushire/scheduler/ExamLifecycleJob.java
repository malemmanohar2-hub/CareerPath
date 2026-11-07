package com.campushire.scheduler;

import com.campushire.service.ExamLifecycleService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Every minute: submit attempts that ran out of time, close exams whose window ended, remind students who have not started. */
@Component
@RequiredArgsConstructor
@Slf4j
public class ExamLifecycleJob {

    private final ExamLifecycleService lifecycle;

    @Scheduled(initialDelayString = "${campushire.exams.lifecycle-initial-delay-ms:30000}",
            fixedDelayString = "${campushire.exams.lifecycle-interval-ms:60000}")
    public void run() {
        try {
            var r = lifecycle.runDue();
            if (r.submitted() + r.closed() + r.reminded() > 0) {
                log.info("Exam lifecycle: {} auto-submitted, {} closed, {} reminded", r.submitted(), r.closed(), r.reminded());
            }
        } catch (RuntimeException e) {
            log.warn("Exam lifecycle run failed: {}", e.getClass().getSimpleName());
        }
    }
}
