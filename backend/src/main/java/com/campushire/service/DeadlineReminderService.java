package com.campushire.service;

import com.campushire.entity.Company;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.UserStatus;
import com.campushire.notification.EmailService;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.SavedJobRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.util.TimeFormat;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "This job you saved closes soon": one reminder per student and job, for published jobs whose deadline is within 24 hours,
 * to students who saved the job, have not applied and have deadline reminders on. The dedupe key makes the hourly run safe to repeat.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class DeadlineReminderService {

    static final Duration WINDOW = Duration.ofHours(24);

    private final JobRepository jobs;
    private final SavedJobRepository savedJobs;
    private final StudentProfileRepository students;
    private final CompanyRepository companies;
    private final NotificationPreferenceService preferences;
    private final EmailService email;

    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone = "Asia/Kolkata";

    /** Returns how many reminders were queued (already-sent ones are skipped by the dedupe key). */
    @Transactional
    public int sendDueReminders() {
        Instant now = Instant.now();
        int count = 0;
        for (Job job : jobs.findClosingBetween(now, now.plus(WINDOW))) {
            List<Long> studentIds = savedJobs.findStudentIdsSavedNotApplied(job.getId());
            if (studentIds.isEmpty()) {
                continue;
            }
            List<StudentProfile> profiles = students.findAllWithUser(studentIds);
            Set<Long> off = preferences.deadlineRemindersOff(profiles.stream().map(p -> p.getUser().getId()).toList());
            String company = companies.findById(job.getCompanyId()).map(Company::getName).orElse("the company");
            for (StudentProfile sp : profiles) {
                User user = sp.getUser();
                if (user.getStatus() != UserStatus.ACTIVE || off.contains(user.getId())) {
                    continue;
                }
                try {
                    remind(user, job, company, now);
                    count++;
                } catch (RuntimeException e) {
                    log.warn("Deadline reminder for job {} to user {} skipped: {}", job.getId(), user.getId(), e.getClass().getSimpleName());
                }
            }
        }
        return count;
    }

    private void remind(User student, Job job, String company, Instant now) {
        long hours = Math.max(1, Duration.between(now, job.getApplicationDeadline()).plusMinutes(59).toHours());
        String subject = truncate("Closing soon: " + job.getTitle() + " at " + company, 190);
        String body = "Dear " + student.getFullName() + ",\n\nApplications for \"" + job.getTitle() + "\" at " + company + " close on "
                + TimeFormat.when(job.getApplicationDeadline(), displayZone) + " (in about " + hours + (hours == 1 ? " hour" : " hours")
                + "). You saved this job but have not applied yet."
                + "\n\nOpen the job in CampusHire to apply before it closes. You can turn these reminders off under your notification settings."
                + "\n\nRegards,\nCampusHire Placement Team";
        email.queue(student, "JOB_DEADLINE", subject, body, "deadline:" + job.getId() + ":" + student.getId(), "/student/jobs/" + job.getId());
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
