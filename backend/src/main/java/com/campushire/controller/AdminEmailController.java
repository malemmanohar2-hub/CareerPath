package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.EmailDtos.EmailRow;
import com.campushire.dto.EmailDtos.EmailSummary;
import com.campushire.dto.EmailDtos.MailConfig;
import com.campushire.dto.EmailDtos.TestEmailRequest;
import com.campushire.dto.EmailDtos.TestEmailResult;
import com.campushire.security.AuthUser;
import com.campushire.service.EmailAdminService;
import com.campushire.service.MailHealthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN only (URL rule). Email delivery monitoring; email text is never returned. */
@RestController
@RequestMapping("/api/admin/emails")
@RequiredArgsConstructor
public class AdminEmailController {

    private final EmailAdminService emails;
    private final MailHealthService mailHealth;

    @GetMapping
    public PageResponse<EmailRow> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                       @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return emails.list(status, q, page, size);
    }

    @GetMapping("/summary")
    public EmailSummary summary() {
        return emails.summary();
    }

    @PostMapping("/{id}/retry")
    public EmailRow retry(@AuthenticationPrincipal AuthUser me, @PathVariable Long id) {
        return emails.retry(me.id(), id);
    }

    /** The mail setup, without the password and with the username masked. */
    @GetMapping("/config")
    public MailConfig config() {
        return mailHealth.config();
    }

    /** Sends one real message now. A delivery failure is reported in the body, not as an error status. */
    @PostMapping("/test")
    public TestEmailResult test(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody(required = false) TestEmailRequest body,
                                HttpServletRequest request) {
        return mailHealth.sendTest(me.id(), body == null ? null : body.to(), request.getRemoteAddr());
    }
}
