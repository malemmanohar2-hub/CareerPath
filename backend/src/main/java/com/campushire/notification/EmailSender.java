package com.campushire.notification;

import com.campushire.config.AppProperties;
import com.campushire.entity.EmailLog;
import com.campushire.entity.enums.EmailStatus;
import com.campushire.repository.EmailLogRepository;
import jakarta.mail.internet.MimeMessage;
import java.time.Duration;
import java.time.Instant;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Delivers emails and records the outcome in email_logs. A failure is not the end: the email is retried with a growing
 * delay (5 min, 15 min, 1 h, 4 h) up to {@link #MAX_ATTEMPTS} attempts, after which it is marked DEAD for an admin to look at.
 * Emails whose body was never stored (they carry a one-time link) cannot be retried and go straight to DEAD.
 */
@Component
@Slf4j
public class EmailSender {

    public static final int MAX_ATTEMPTS = 5;

    private final JavaMailSender mailSender;
    private final AppProperties props;
    private final EmailLogRepository logs;
    private final String smtpUser;

    public EmailSender(JavaMailSender mailSender, AppProperties props, EmailLogRepository logs,
                       @Value("${spring.mail.username:}") String smtpUser) {
        this.mailSender = mailSender;
        this.props = props;
        this.logs = logs;
        this.smtpUser = smtpUser;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onQueued(EmailQueuedEvent event) {
        EmailLog entry = logs.findById(event.emailLogId()).orElse(null);
        if (entry == null || entry.getStatus() == EmailStatus.SENT) {
            return;
        }
        deliver(entry, event.to(), event.subject(), event.body(), event.link());
    }

    /** Sends a stored email again. Returns true if it was delivered this time. */
    public boolean retry(EmailLog entry) {
        if (entry.getBody() == null) {
            entry.setStatus(EmailStatus.DEAD);
            entry.setNextRetryAt(null);
            entry.setLastError("The email text is not stored (it carried a one-time link), so it cannot be re-sent.");
            logs.save(entry);
            return false;
        }
        return deliver(entry, entry.getToAddress(), entry.getSubject(), entry.getBody(), entry.getLink());
    }

    /**
     * Sends one message right now, on the caller's thread, without touching email_logs (used by the admin "send a test email" check).
     * In dev-console mode it only prints to the log. Throws whatever the mail server (or a missing configuration) throws.
     */
    public void sendNow(String to, String subject, String body) throws Exception {
        send(to, subject, body, null);
    }

    private boolean deliver(EmailLog entry, String to, String subject, String body, String link) {
        entry.setAttempts(entry.getAttempts() + 1);
        boolean delivered = false;
        try {
            send(to, subject, body, link);
            delivered = true;
            entry.setStatus(EmailStatus.SENT);
            entry.setSentAt(Instant.now());
            entry.setNextRetryAt(null);
            entry.setBody(null); // delivered: the text is no longer needed
            entry.setLastError(props.mail().devConsole() ? "DEV_CONSOLE: printed to log, not delivered" : null);
        } catch (Exception e) {
            // Log the class only; never the body (it can contain personal details).
            log.warn("Email {} failed (attempt {}): {}", entry.getId(), entry.getAttempts(), e.getClass().getSimpleName());
            String msg = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            entry.setLastError(msg.length() > 450 ? msg.substring(0, 450) : msg);
            EmailStatus next = failureStatus(entry.getAttempts(), entry.getBody() != null);
            entry.setStatus(next);
            entry.setNextRetryAt(next == EmailStatus.FAILED ? Instant.now().plus(backoff(entry.getAttempts())) : null);
        }
        logs.save(entry);
        return delivered;
    }

    private void send(String to, String subject, String body, String link) throws Exception {
        if (props.mail().devConsole()) {
            // Local development only: lets you click the link without an SMTP account.
            log.info("[DEV MAIL] to={} subject={}\n{}", to, subject, body);
            return;
        }
        if (smtpUser == null || smtpUser.isBlank()) {
            throw new IllegalStateException("SMTP is not configured (MAIL_USERNAME / MAIL_PASSWORD)");
        }
        String button = link == null ? null : props.frontendUrl() + link;
        MimeMessage msg = mailSender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(msg, true, "UTF-8");
        helper.setFrom(props.mail().from());
        helper.setTo(to);
        helper.setSubject(subject);
        helper.setText(body, EmailLayout.html(subject, body, button)); // plain text + HTML alternative
        mailSender.send(msg);
    }

    /** Delay before the next attempt, given how many attempts have been made so far. */
    public static Duration backoff(int attemptsMade) {
        return switch (attemptsMade) {
            case 1 -> Duration.ofMinutes(5);
            case 2 -> Duration.ofMinutes(15);
            case 3 -> Duration.ofHours(1);
            default -> Duration.ofHours(4);
        };
    }

    /** FAILED means "will be retried"; DEAD means "give up". */
    public static EmailStatus failureStatus(int attemptsMade, boolean bodyStored) {
        return !bodyStored || attemptsMade >= MAX_ATTEMPTS ? EmailStatus.DEAD : EmailStatus.FAILED;
    }
}
