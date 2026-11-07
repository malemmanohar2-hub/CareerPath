package com.campushire.dto;

import com.campushire.entity.enums.EmailStatus;
import java.time.Instant;
import java.util.Map;

public final class EmailDtos {

    private EmailDtos() {}

    /** One delivery attempt record. The text of the email is never part of this. canRetry is false once delivered or when no text is stored. */
    public record EmailRow(Long id, String toAddress, String template, String subject, EmailStatus status, int attempts,
                           String lastError, Instant nextRetryAt, Instant sentAt, Instant createdAt, boolean canRetry) {}

    /** Count per status; every status is present (zero-filled). */
    public record EmailSummary(Map<String, Long> counts, long total) {}

    /** What the mail setup looks like. The password is never part of this and the username is masked. */
    public record MailConfig(String mode, String host, int port, String username, boolean passwordSet, boolean passwordLooksValid,
                             String from, boolean ready, String hint) {}

    public record TestEmailRequest(@jakarta.validation.constraints.Size(max = 190, message = "Address is too long") String to) {}

    public record TestEmailResult(boolean delivered, String mode, String to, String message) {}
}
