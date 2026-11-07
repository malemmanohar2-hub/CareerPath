package com.campushire.service;

import com.campushire.dto.JobDtos.EligibilityResult;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.mapper.JobAssembler;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.StudentSkillRepository;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

/**
 * "A job you can apply for was just posted": emails (and notifies in-app) every active, verified student who is ELIGIBLE for a job that
 * became PUBLISHED and has new-job alerts on. Eligibility is decided by {@link EligibilityService}, exactly as the apply endpoint does.
 * It runs inside the publishing transaction but swallows every failure, so it can never make the publish request fail.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class JobAlertService {

    /** Most recipients one publication can mail, so one posting can never flood the mail queue. */
    static final int MAX_RECIPIENTS = 1000;
    private static final int PAGE = 200;
    private static final int MAX_SCANNED = 5000;

    private final StudentProfileRepository students;
    private final StudentSkillRepository studentSkills;
    private final ApplicationRepository applications;
    private final EligibilityService eligibility;
    private final NotificationPreferenceService preferences;
    private final JobAssembler assembler;
    private final EmailService email;

    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone = "Asia/Kolkata";

    /** Returns how many students were mailed (0 on any failure). */
    public int sendForPublishedJob(Job job) {
        try {
            return send(job);
        } catch (RuntimeException e) {
            log.warn("Job alerts for job {} failed: {}", job.getId(), e.getClass().getSimpleName());
            return 0;
        }
    }

    private int send(Job job) {
        JobResponse r = assembler.toResponse(job, false);
        List<String> required = r.requiredSkills();
        List<String> preferred = r.preferredSkills();
        Instant now = Instant.now();
        int sent = 0;
        int scanned = 0;
        long afterId = 0;
        while (sent < MAX_RECIPIENTS && scanned < MAX_SCANNED) {
            List<StudentProfile> page = students.findActiveVerifiedAfter(afterId, PageRequest.of(0, PAGE));
            if (page.isEmpty()) {
                break;
            }
            afterId = page.get(page.size() - 1).getId();
            scanned += page.size();
            Set<Long> off = preferences.jobAlertsOff(page.stream().map(p -> p.getUser().getId()).toList());
            for (StudentProfile sp : page) {
                if (sent >= MAX_RECIPIENTS) {
                    break;
                }
                User user = sp.getUser();
                if (off.contains(user.getId())) {
                    continue;
                }
                try {
                    if (isCandidate(job, sp, required, preferred, now)) {
                        mail(user, job, r);
                        sent++;
                    }
                } catch (RuntimeException e) {
                    log.warn("Job alert for job {} to user {} skipped: {}", job.getId(), user.getId(), e.getClass().getSimpleName());
                }
            }
        }
        if (sent > 0) {
            log.info("Job {} published: alerted {} student(s)", job.getId(), sent);
        }
        return sent;
    }

    private boolean isCandidate(Job job, StudentProfile sp, List<String> required, List<String> preferred, Instant now) {
        Set<String> have = required.isEmpty() ? Set.of() : studentSkills.findViews(sp.getId()).stream().map(SkillResponse::name)
                .map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        EligibilityResult e = eligibility.evaluate(job, sp, have, required, preferred, now);
        return EligibilityService.ELIGIBLE.equals(e.status()) && !applications.existsByStudentIdAndJobId(sp.getId(), job.getId());
    }

    private void mail(User student, Job job, JobResponse r) {
        String subject = truncate("CampusHire: new job for you - " + r.title() + " at " + r.companyName(), 190);
        String body = "Dear " + student.getFullName() + ",\n\n" + r.companyName() + " has posted \"" + r.title()
                + "\" and you are eligible to apply. The deadline is " + com.campushire.util.TimeFormat.when(r.applicationDeadline(), displayZone)
                + ".\n\nOpen the job in CampusHire to read the details and apply. You can turn these alerts off under your notification settings."
                + "\n\nRegards,\nCampusHire Placement Team";
        email.queue(student, "JOB_ALERT", subject, body, "jobalert:" + job.getId() + ":" + student.getId(), "/student/jobs/" + job.getId());
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
