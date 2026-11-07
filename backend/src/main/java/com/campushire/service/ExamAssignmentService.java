package com.campushire.service;

import com.campushire.entity.Application;
import com.campushire.entity.ApplicationHistory;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.repository.ApplicationHistoryRepository;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamRepository;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hands the exam to every candidate who is shortlisted for the job: when the exam is published, and again whenever
 * someone is shortlisted later while it is open. This is what guarantees that each eligible student gets the exam.
 * Deliberately independent of {@link ApplicationService} (which calls it) so the two cannot depend on each other.
 */
@Service
@RequiredArgsConstructor
public class ExamAssignmentService {

    /** Applications in these stages are owed the exam. */
    public static final Set<ApplicationStatus> ELIGIBLE = EnumSet.of(ApplicationStatus.SHORTLISTED, ApplicationStatus.ASSESSMENT);

    private final ExamRepository exams;
    private final ExamAttemptRepository attempts;
    private final ApplicationRepository applications;
    private final ApplicationHistoryRepository history;
    private final ExamMailer mailer;

    /** Called right after a recruiter shortlists an application. A no-op when the job has no open exam. */
    @Transactional
    public void onShortlisted(Application app, Long actorUserId) {
        Exam exam = exams.findByJobId(app.getJobId()).orElse(null);
        if (exam == null || exam.getStatus() != ExamStatus.PUBLISHED || !exam.getClosesAt().isAfter(Instant.now())) {
            return;
        }
        assign(exam, app, actorUserId);
    }

    /** Called when the exam is published: everyone currently eligible. Returns how many were newly assigned. */
    @Transactional
    public int assignAll(Exam exam, Long actorUserId) {
        int assigned = 0;
        for (Application app : applications.findByJobIdAndStatusIn(exam.getJobId(), ELIGIBLE)) {
            if (assign(exam, app, actorUserId)) {
                assigned++;
            }
        }
        return assigned;
    }

    private boolean assign(Exam exam, Application app, Long actorUserId) {
        if (attempts.findByExamIdAndApplicationId(exam.getId(), app.getId()).isPresent()) {
            return false;
        }
        ExamAttempt attempt = new ExamAttempt();
        attempt.setExamId(exam.getId());
        attempt.setApplicationId(app.getId());
        attempt.setStudentId(app.getStudentId());
        attempt.setSeed(ThreadLocalRandom.current().nextLong());
        attempt = attempts.saveAndFlush(attempt);

        if (app.getStatus() == ApplicationStatus.SHORTLISTED) {
            app.setStatus(ApplicationStatus.ASSESSMENT);
            ApplicationHistory h = new ApplicationHistory();
            h.setApplicationId(app.getId());
            h.setFromStatus(ApplicationStatus.SHORTLISTED.name());
            h.setToStatus(ApplicationStatus.ASSESSMENT.name());
            h.setChangedBy(actorUserId);
            h.setRemarks("Online assessment assigned");
            history.save(h);
        }
        mailer.assigned(exam, attempt);
        return true;
    }
}
