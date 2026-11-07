package com.campushire.notification;

/** Published after an email_logs row is written. {@link EmailSender} delivers it once the transaction commits. */
public record EmailQueuedEvent(Long emailLogId, String to, String subject, String body, String link) {}
