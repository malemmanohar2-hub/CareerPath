package com.campushire.service;

import com.campushire.entity.Application;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What happens to an exam over time: attempts that run out of time are submitted, exams whose window ended are closed
 * (absentees recorded and told, recruiters given a summary) and students who have not started get one reminder.
 */
@Service
@RequiredArgsConstructor
public class ExamLifecycleService {

    private static final Duration MAX_REMINDER_LEAD = Duration.ofHours(24);

    private final ExamRepository exams;
    private final ExamAttemptRepository attempts;
    private final ApplicationRepository applications;
    private final ExamAttemptService attemptService;
    private final ExamMailer mailer;

    public record RunResult(int submitted, int closed, int reminded) {}

    /** One pass, called by the scheduler every minute. */
    @Transactional
    public RunResult runDue() {
        Instant now = Instant.now();
        int submitted = 0;
        for (ExamAttempt a : attempts.findByStatusAndDeadlineAtBefore(AttemptStatus.IN_PROGRESS, now)) {
            attemptService.submit(a.getId(), true);
            submitted++;
        }
        int closed = 0;
        for (Exam e : exams.findByStatusAndClosesAtBefore(ExamStatus.PUBLISHED, now)) {
            close(e);
            closed++;
        }
        int reminded = 0;
        Map<Long, Exam> byId = new HashMap<>();
        for (ExamAttempt a : attempts.remindable(now)) {
            Exam e = byId.computeIfAbsent(a.getExamId(), id -> exams.findById(id).orElseThrow());
            // 24 hours before it closes, or halfway through a short window, whichever is later.
            Duration window = Duration.between(e.getOpensAt(), e.getClosesAt());
            Duration lead = window.dividedBy(2).compareTo(MAX_REMINDER_LEAD) < 0 ? window.dividedBy(2) : MAX_REMINDER_LEAD;
            if (!now.isBefore(e.getClosesAt().minus(lead))) {
                mailer.reminder(e, a);
                a.setReminderSent(true);
                reminded++;
            }
        }
        return new RunResult(submitted, closed, reminded);
    }

    /** Ends an exam: in-progress attempts are submitted, candidates who never started are marked absent. */
    @Transactional
    public void close(Exam exam) {
        for (ExamAttempt a : attempts.findByExamIdAndStatus(exam.getId(), AttemptStatus.IN_PROGRESS)) {
            attemptService.submit(a.getId(), true);
        }
        for (ExamAttempt a : attempts.findByExamIdAndStatus(exam.getId(), AttemptStatus.NOT_STARTED)) {
            a.setStatus(AttemptStatus.ABSENT);
            Application app = applications.findById(a.getApplicationId()).orElse(null);
            // Someone who was rejected or withdrew in the meantime is not told they "missed" anything.
            if (app != null && ExamAssignmentService.ELIGIBLE.contains(app.getStatus())) {
                mailer.missed(exam, a);
            }
        }
        exam.setStatus(ExamStatus.CLOSED);
        attempts.flush();

        long appeared = 0, absent = 0, passed = 0, failed = 0;
        List<ExamAttempt> all = attempts.findByExamIdOrderByIdAsc(exam.getId());
        for (ExamAttempt a : all) {
            switch (a.getStatus()) {
                case SUBMITTED -> {
                    appeared++;
                    if (Boolean.TRUE.equals(a.getPassed())) passed++; else failed++;
                }
                case ABSENT -> absent++;
                default -> { }
            }
        }
        mailer.summary(exam, appeared, absent, passed, failed);
    }
}
