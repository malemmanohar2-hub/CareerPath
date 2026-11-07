package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.dto.EmailDtos.MailConfig;
import com.campushire.dto.EmailDtos.TestEmailResult;
import com.campushire.entity.User;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailSender;
import com.campushire.repository.UserRepository;
import jakarta.mail.AuthenticationFailedException;
import jakarta.mail.MessagingException;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.stereotype.Service;

/**
 * "Is email actually working?" for the placement officer: a safe view of the mail setup (never the password, masked username)
 * and a synchronous test message whose outcome is returned as data, never as a server error.
 */
@Service
public class MailHealthService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Pattern GMAIL_APP_PASSWORD = Pattern.compile("^[A-Za-z]{16}$");

    private final AppProperties props;
    private final EmailSender sender;
    private final UserRepository users;
    private final AuditService audit;
    private final String host;
    private final int port;
    private final String username;
    private final String password;

    public MailHealthService(AppProperties props, EmailSender sender, UserRepository users, AuditService audit,
                             @Value("${spring.mail.host:}") String host, @Value("${spring.mail.port:587}") int port,
                             @Value("${spring.mail.username:}") String username, @Value("${spring.mail.password:}") String password) {
        this.props = props;
        this.sender = sender;
        this.users = users;
        this.audit = audit;
        this.host = host;
        this.port = port;
        this.username = username == null ? "" : username.trim();
        this.password = password == null ? "" : password;
    }

    public MailConfig config() {
        boolean dev = props.mail().devConsole();
        boolean userSet = !username.isBlank();
        boolean passwordSet = !password.isBlank();
        boolean gmail = host != null && host.toLowerCase().contains("gmail");
        boolean looksValid = gmail ? GMAIL_APP_PASSWORD.matcher(password.replace(" ", "")).matches() : passwordSet;
        boolean ready = !dev && userSet && passwordSet;
        String hint;
        if (dev) {
            hint = "Dev mode is on: emails are printed in the backend log, not delivered.";
        } else if (!userSet) {
            hint = "No mail username is set (MAIL_USERNAME), so nothing can be sent.";
        } else if (!passwordSet) {
            hint = "No mail password is set (MAIL_PASSWORD), so nothing can be sent.";
        } else if (gmail && !looksValid) {
            hint = "A Gmail app password is 16 letters (spaces do not matter). The saved password does not look like one, so Gmail will probably refuse it.";
        } else {
            hint = "Mail is configured. Send a test email to confirm it is delivered.";
        }
        return new MailConfig(dev ? "DEV_CONSOLE" : "SMTP", host, port, mask(username), passwordSet, looksValid, props.mail().from(), ready, hint);
    }

    /** Sends one real message now. Never throws for a mail failure; the audit entry is written either way. */
    public TestEmailResult sendTest(Long adminId, String requestedTo, String ip) {
        String mode = props.mail().devConsole() ? "DEV_CONSOLE" : "SMTP";
        String to = requestedTo == null || requestedTo.isBlank() ? null : requestedTo.trim();
        if (to == null) {
            to = users.findById(adminId).map(User::getEmail).orElseThrow(() -> ApiException.notFound("User not found."));
        } else if (!EMAIL.matcher(to).matches()) {
            throw ApiException.badRequest("Enter a valid email address.", "to");
        }
        audit.log(adminId, "EMAIL_TEST", "EMAIL", null, ip);
        try {
            sender.sendNow(to, "CampusHire test email",
                    "Hello,\n\nThis is a test message from CampusHire. If you can read it, email delivery is working.\n\nRegards,\nCampusHire");
        } catch (Exception e) {
            return new TestEmailResult(false, mode, to, reason(e));
        }
        if (props.mail().devConsole()) {
            return new TestEmailResult(false, mode, to, "Dev mode: printed to the backend log, not delivered.");
        }
        return new TestEmailResult(true, mode, to, "Delivered to " + to + ".");
    }

    /** A short, safe explanation (never the raw exception text, which can echo server banners or addresses). */
    static String reason(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof AuthenticationFailedException || t instanceof MailAuthenticationException) {
                return "Authentication failed — check the mail username and app password.";
            }
            if (t instanceof UnknownHostException) {
                return "The mail server host could not be found — check MAIL_HOST.";
            }
            if (t instanceof ConnectException || t instanceof SocketTimeoutException) {
                return "Could not connect to the mail server — check MAIL_HOST, MAIL_PORT and the network.";
            }
            if (t instanceof IllegalStateException && String.valueOf(t.getMessage()).startsWith("SMTP is not configured")) {
                return "SMTP is not configured — set MAIL_USERNAME and MAIL_PASSWORD.";
            }
        }
        if (e instanceof MessagingException || e.getCause() instanceof MessagingException || e instanceof org.springframework.mail.MailException) {
            return "The mail server refused the message (" + e.getClass().getSimpleName() + ").";
        }
        return "Sending failed (" + e.getClass().getSimpleName() + ").";
    }

    /** "mahesh@gmail.com" -> "ma***@gmail.com". */
    static String mask(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        int at = value.indexOf('@');
        String local = at < 0 ? value : value.substring(0, at);
        String domain = at < 0 ? "" : value.substring(at);
        return local.substring(0, Math.min(2, local.length())) + "***" + domain;
    }
}
