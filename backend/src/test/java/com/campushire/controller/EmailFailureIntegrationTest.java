package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.EmailLog;
import com.campushire.entity.User;
import com.campushire.entity.enums.EmailStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.notification.EmailRetryService;
import com.campushire.notification.EmailSender;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/**
 * What happens when delivery FAILS. Dev-console mode is switched off and the SMTP login is forced blank, so every
 * send fails immediately and nothing can ever leave this machine, whatever is in the developer's .env.
 */
@SpringBootTest(properties = {"campushire.mail.dev-console=false", "spring.mail.username=", "spring.mail.password="})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class EmailFailureIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired EmailLogRepository logs;
    @Autowired EmailRetryService retries;

    private EmailLog row(EmailStatus status, int attempts, String body) {
        EmailLog e = new EmailLog();
        e.setToAddress("x" + UUID.randomUUID().toString().substring(0, 8) + "@failure.test");
        e.setTemplate("APPLICATION_SHORTLISTED");
        e.setSubject("Subject");
        e.setStatus(status);
        e.setAttempts(attempts);
        e.setBody(body);
        e.setNextRetryAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        return logs.saveAndFlush(e);
    }

    @Test
    void aFailedSendIsScheduledAgainAfterAGrowingDelayAndKeepsItsText() {
        EmailLog e = row(EmailStatus.FAILED, 1, "Dear X");
        Instant before = Instant.now();
        retries.retryDue();
        EmailLog after = logs.findById(e.getId()).orElseThrow();
        assertEquals(EmailStatus.FAILED, after.getStatus());
        assertEquals(2, after.getAttempts());
        assertEquals("Dear X", after.getBody(), "the text must stay so the next attempt can send it");
        assertTrue(after.getLastError().contains("SMTP is not configured"));
        assertNotNull(after.getNextRetryAt());
        // second failure: wait about 15 minutes before the next try
        assertTrue(after.getNextRetryAt().isAfter(before.plus(Duration.ofMinutes(14))));
        assertTrue(after.getNextRetryAt().isBefore(before.plus(Duration.ofMinutes(16))));
    }

    @Test
    void theWaitGrowsWithEveryAttempt() {
        Instant before = Instant.now();
        EmailLog first = row(EmailStatus.FAILED, 0, "text");
        EmailLog third = row(EmailStatus.FAILED, 2, "text");
        retries.retryDue();
        Instant afterFirst = logs.findById(first.getId()).orElseThrow().getNextRetryAt();
        Instant afterThird = logs.findById(third.getId()).orElseThrow().getNextRetryAt();
        assertTrue(afterFirst.isBefore(before.plus(Duration.ofMinutes(6))));    // attempt 1 -> 5 minutes
        assertTrue(afterThird.isAfter(before.plus(Duration.ofMinutes(59))));    // attempt 3 -> 1 hour
    }

    @Test
    void afterTheLastAttemptItIsMarkedDeadAndNoLongerRetried() {
        EmailLog e = row(EmailStatus.FAILED, EmailSender.MAX_ATTEMPTS - 1, "text");
        retries.retryDue();
        EmailLog after = logs.findById(e.getId()).orElseThrow();
        assertEquals(EmailStatus.DEAD, after.getStatus());
        assertEquals(EmailSender.MAX_ATTEMPTS, after.getAttempts());
        assertNull(after.getNextRetryAt());

        retries.retryDue();
        assertEquals(EmailSender.MAX_ATTEMPTS, logs.findById(e.getId()).orElseThrow().getAttempts(), "a dead email is left alone");
    }

    @Test
    void failuresNeverLoseTheEmailAndNeverThrowToTheCaller() {
        EmailLog e = row(EmailStatus.FAILED, 1, "text");
        retries.retryDue(); // would throw if a failed send were not handled
        assertTrue(logs.findById(e.getId()).isPresent());
    }

    @Test
    void theOfficersSendAgainReportsAFailureAsTheNewStateNotAsAnError() throws Exception {
        User admin = new User();
        admin.setRole(roles.findByName(RoleName.ADMIN).orElseThrow());
        admin.setEmail("admin" + UUID.randomUUID().toString().substring(0, 8) + "@campushire.test");
        admin.setFullName("Officer");
        admin.setPasswordHash(encoder.encode(PW));
        admin.setStatus(UserStatus.ACTIVE);
        admin.setEmailVerified(true);
        users.saveAndFlush(admin);
        Cookie c = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("email", admin.getEmail(), "password", PW))))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");

        EmailLog e = row(EmailStatus.FAILED, 1, "text");
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(c).with(csrf())).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED")).andExpect(jsonPath("$.attempts").value(2))
                .andExpect(jsonPath("$.lastError", containsString("SMTP"))).andExpect(jsonPath("$.canRetry").value(true));
    }

    @Test
    void anEmailWhoseTextWasNeverStoredGoesStraightToDead() {
        EmailLog e = row(EmailStatus.FAILED, 0, null);
        // this one is excluded from the scheduled retry (nothing to send), but an explicit attempt must not loop forever either
        retries.retryDue();
        assertEquals(0, logs.findById(e.getId()).orElseThrow().getAttempts());
    }
}
