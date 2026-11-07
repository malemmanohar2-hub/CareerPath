package com.campushire.service;

import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.Job;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.util.TimeFormat;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Every email the exam module sends, in one place. Each message is keyed by (exam, attempt, event) so a repeated
 * action can never email the same person twice. All of them are mirrored into the in-app notification centre.
 */
@Component
@RequiredArgsConstructor
public class ExamMailer {

    private static final String SIGN_OFF = "\n\nRegards,\nCampusHire Placement Team";

    /** Zone used only to *display* times; storage stays in UTC. */
    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone;

    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final StudentProfileRepository students;
    private final UserRepository users;
    private final RecruiterProfileRepository recruiters;
    private final EmailService email;

    private record Ctx(User student, Job job, Company company) {}

    private String when(Instant t) {
        return TimeFormat.when(t, displayZone);
    }

    private Ctx ctx(ExamAttempt a) {
        Application app = applications.findById(a.getApplicationId()).orElseThrow();
        Job job = jobs.findById(app.getJobId()).orElseThrow();
        Company company = companies.findById(job.getCompanyId()).orElseThrow();
        StudentProfile sp = students.findById(a.getStudentId()).orElseThrow();
        return new Ctx(users.findById(sp.getUser().getId()).orElseThrow(), job, company);
    }

    private static String key(Exam e, ExamAttempt a, String event) {
        return "exam:" + e.getId() + ":" + event + ":" + a.getId();
    }

    private static String fmt(java.math.BigDecimal n) {
        return n.stripTrailingZeros().toPlainString();
    }

    /** Sent the moment a shortlisted candidate is given the exam. */
    public void assigned(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        email.queue(c.student(), "EXAM_ASSIGNED", "Online assessment: " + c.job().getTitle() + " at " + c.company().getName(),
                "Dear " + c.student().getFullName() + ",\n\nYou have been shortlisted for the " + c.job().getTitle() + " position at "
                        + c.company().getName() + ". The next round is an online assessment: \"" + e.getTitle() + "\".\n\n"
                        + "Opens: " + when(e.getOpensAt()) + "\nCloses: " + when(e.getClosesAt()) + "\n"
                        + "Time allowed: " + e.getDurationMinutes() + " minutes once you start (the clock cannot be paused)\n"
                        + "Pass mark: " + fmt(e.getPassPercent()) + "%\n\n"
                        + "Every shortlisted candidate is expected to take this assessment. If you do not start it before it closes you will be "
                        + "marked absent and your application may not move forward.\n\n"
                        + "Log in to CampusHire and open Online Exams to read the instructions and begin." + SIGN_OFF,
                key(e, a, "assigned"));
    }

    /** One reminder for a candidate who has not started and whose window is closing. */
    public void reminder(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        email.queue(c.student(), "EXAM_REMINDER", "Reminder: take your online assessment - " + c.job().getTitle(),
                "Dear " + c.student().getFullName() + ",\n\nYou have not started the online assessment \"" + e.getTitle() + "\" for the "
                        + c.job().getTitle() + " position at " + c.company().getName() + ". It closes on " + when(e.getClosesAt())
                        + ". After that you will be marked absent.\n\nLog in to CampusHire and open Online Exams to begin." + SIGN_OFF,
                key(e, a, "reminder"));
    }

    public void submitted(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        boolean passed = Boolean.TRUE.equals(a.getPassed());
        email.queue(c.student(), "EXAM_SUBMITTED", "Assessment submitted: " + c.job().getTitle(),
                "Dear " + c.student().getFullName() + ",\n\nYour online assessment \"" + e.getTitle() + "\" for the " + c.job().getTitle()
                        + " position at " + c.company().getName() + " has been submitted"
                        + (a.isAutoSubmitted() ? " automatically because the time ran out" : "") + ".\n\n"
                        + "Score: " + fmt(a.getScore()) + " out of " + fmt(a.getMaxScore()) + " (" + fmt(a.getPercent()) + "%)\n"
                        + "Pass mark: " + fmt(e.getPassPercent()) + "%\n"
                        + "Result: " + (passed ? "Qualified" : "Not qualified") + "\n\n"
                        + "The recruiter will contact you about the next step." + SIGN_OFF,
                key(e, a, "submitted"));
    }

    public void missed(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        email.queue(c.student(), "EXAM_MISSED", "You missed the online assessment: " + c.job().getTitle(),
                "Dear " + c.student().getFullName() + ",\n\nThe online assessment \"" + e.getTitle() + "\" for the " + c.job().getTitle()
                        + " position at " + c.company().getName() + " closed on " + when(e.getClosesAt())
                        + " and you did not take it, so you have been marked absent.\n\n"
                        + "If you think this is a mistake, please contact the recruiter or the placement office." + SIGN_OFF,
                key(e, a, "missed"));
    }

    public void reset(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        email.queue(c.student(), "EXAM_RESET", "You can retake the online assessment: " + c.job().getTitle(),
                "Dear " + c.student().getFullName() + ",\n\nThe recruiter has reset your attempt at the online assessment \"" + e.getTitle()
                        + "\" for the " + c.job().getTitle() + " position, so you can take it again. It closes on " + when(e.getClosesAt())
                        + ".\n\nLog in to CampusHire and open Online Exams to begin." + SIGN_OFF,
                key(e, a, "reset:" + Instant.now().toEpochMilli()));
    }

    public void windowChanged(Exam e, ExamAttempt a) {
        Ctx c = ctx(a);
        email.queue(c.student(), "EXAM_WINDOW_CHANGED", "Online assessment closing time changed: " + c.job().getTitle(),
                "Dear " + c.student().getFullName() + ",\n\nThe online assessment \"" + e.getTitle() + "\" for the " + c.job().getTitle()
                        + " position now closes on " + when(e.getClosesAt()) + "." + SIGN_OFF,
                key(e, a, "window:" + e.getClosesAt().toEpochMilli()));
    }

    /** Tells the company's recruiters how the exam went once it has closed. */
    public void summary(Exam e, long appeared, long absent, long passed, long failed) {
        Job job = jobs.findById(e.getJobId()).orElseThrow();
        for (RecruiterProfile rp : recruiters.findByCompanyId(job.getCompanyId())) {
            User recruiter = users.findById(rp.getUser().getId()).orElse(null);
            if (recruiter == null) {
                continue;
            }
            email.queue(recruiter, "EXAM_SUMMARY", "Online assessment closed: " + job.getTitle(),
                    "Dear " + recruiter.getFullName() + ",\n\nThe online assessment \"" + e.getTitle() + "\" for " + job.getTitle()
                            + " has closed. " + appeared + " candidate(s) took it (" + passed + " qualified, " + failed + " did not), and "
                            + absent + " did not appear.\n\nOpen Online Exams in CampusHire to see the results and decide who moves forward."
                            + SIGN_OFF,
                    "exam:" + e.getId() + ":summary:" + recruiter.getId());
        }
    }
}
