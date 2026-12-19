package com.campushire.notification;

import com.campushire.entity.EmailLog;
import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.repository.EmailLogRepository;
import com.campushire.service.NotificationService;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Entry point for sending email. It writes an email_logs row (with a dedupe key so the same event can never
 * email the same person twice), publishes an event that {@link EmailSender} delivers asynchronously after commit,
 * and mirrors the message as an in-app notification (except secrets-bearing mails such as verification / reset).
 */
@Service
@RequiredArgsConstructor
public class EmailService {

    /** Templates that carry tokens or are purely transactional: never mirrored into the notification centre. */
    private static final Set<String> NO_IN_APP = Set.of("VERIFY_EMAIL", "PASSWORD_RESET", "PASSWORD_RESET_OTP");

    private final EmailLogRepository logs;
    private final ApplicationEventPublisher events;
    private final NotificationService notifications;

    @Transactional
    public void queue(User user, String template, String subject, String body, String dedupeKey) {
        queue(user, template, subject, body, dedupeKey, null);
    }

    /** Same, with an explicit link for the button and the notification (e.g. /student/jobs/12); null falls back to the template's default. */
    @Transactional
    public void queue(User user, String template, String subject, String body, String dedupeKey, String explicitLink) {
        if (dedupeKey != null && logs.existsByToAddressAndDedupeKey(user.getEmail(), dedupeKey)) {
            return; // already sent/queued for this event
        }
        String link = explicitLink != null ? explicitLink : linkFor(template, user.getRole().getName());
        EmailLog log = new EmailLog();
        log.setUserId(user.getId());
        log.setToAddress(user.getEmail());
        log.setTemplate(template);
        log.setSubject(subject);
        log.setDedupeKey(dedupeKey);
        log.setLink(link);
        // The text is kept only so a failed send can be retried, and is wiped once delivered. Emails that carry a
        // one-time link are never stored: they are not retried (the person can request a fresh link instead).
        if (!NO_IN_APP.contains(template)) {
            log.setBody(body);
        }
        logs.save(log);
        events.publishEvent(new EmailQueuedEvent(log.getId(), user.getEmail(), subject, body, link));

        if (!NO_IN_APP.contains(template)) {
            notifications.create(user.getId(), template, subject, summary(body), link, dedupeKey);
        }
    }

    /** The first real paragraph after the greeting, as a short plain-text preview. */
    static String summary(String body) {
        String[] parts = body.split("\n\n");
        String text = parts.length > 1 ? parts[1] : parts[0];
        text = text.replace('\n', ' ').trim();
        return text.length() > 220 ? text.substring(0, 217) + "..." : text;
    }

    /** Where clicking the notification should take the recipient. */
    static String linkFor(String template, RoleName role) {
        if (template.startsWith("INTERVIEW_")) {
            return switch (role) {
                case STUDENT -> "/student/interviews";
                case RECRUITER -> "/recruiter/interviews";
                case ADMIN -> "/admin/interviews";
            };
        }
        if (template.startsWith("EXAM_")) {
            return switch (role) {
                case STUDENT -> "/student/exams";
                case RECRUITER -> "/recruiter/exams";
                case ADMIN -> "/admin/exams";
            };
        }
        if (template.equals("JOB_INVITATION")) return "/student/jobs";
        if (template.startsWith("OFFER_")) {
            return switch (role) {
                case STUDENT -> "/student/offers";
                case RECRUITER -> "/recruiter/offers";
                case ADMIN -> "/admin/offers";
            };
        }
        if (template.equals("NEW_COMPANY_REGISTRATION") || template.equals("COMPANY_REVIEW_NEEDED")) return "/admin/recruiters";
        if (template.equals("JOB_PUBLISHED")) return "/admin/jobs";
        if (template.equals("NEW_APPLICATION")) return "/recruiter/applications";
        if (template.startsWith("APPLICATION_")) return "/student/applications";
        if (template.startsWith("COMPANY_")) return "/recruiter/company";
        if (template.startsWith("ENROLLMENT_")) return "/student";
        return null;
    }
}
