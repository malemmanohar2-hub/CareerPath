package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.EmailLog;
import com.campushire.entity.User;
import com.campushire.entity.enums.EmailStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.notification.EmailRetryService;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Phase 8: email delivery monitoring, manual re-send, and what is (and is not) kept for retrying. Mail is in dev-console mode here. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class EmailDeliveryIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired EmailLogRepository logs;
    @Autowired EmailRetryService retries;
    @Autowired AuditLogRepository audits;

    record Account(Cookie cookie, Long userId) {}

    private ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private Account login(String email) throws Exception {
        Cookie c = json(post("/api/auth/login"), Map.of("email", email, "password", PW)).andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
        return new Account(c, users.findByEmailIgnoreCase(email).orElseThrow().getId());
    }

    private Account newUser(RoleName role) throws Exception {
        String email = role.name().toLowerCase() + UUID.randomUUID().toString().substring(0, 8) + "@campushire.test";
        User u = new User();
        u.setRole(roles.findByName(role).orElseThrow());
        u.setEmail(email);
        u.setFullName("Test " + role);
        u.setPasswordHash(encoder.encode(PW));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        return login(email);
    }

    private EmailLog row(EmailStatus status, int attempts, String body, Instant nextRetryAt, String to) {
        EmailLog e = new EmailLog();
        e.setToAddress(to);
        e.setTemplate("APPLICATION_SHORTLISTED");
        e.setSubject("Subject for " + to);
        e.setStatus(status);
        e.setAttempts(attempts);
        e.setBody(body);
        e.setNextRetryAt(nextRetryAt);
        e.setLastError(status == EmailStatus.SENT ? null : "SMTP is not configured");
        return logs.saveAndFlush(e);
    }

    private String unique() {
        return "x" + UUID.randomUUID().toString().substring(0, 8) + "@delivery.test";
    }

    // ---------------------------------------------------------------- monitoring

    @Test
    void theOfficerSeesDeliveryStatusAndNeverTheEmailText() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        String to = unique();
        row(EmailStatus.FAILED, 2, "Dear X, your secret details", Instant.now().plus(1, ChronoUnit.HOURS), to);
        String body = mvc.perform(get("/api/admin/emails").param("q", to).cookie(admin.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].toAddress").value(to))
                .andExpect(jsonPath("$.items[0].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].attempts").value(2))
                .andExpect(jsonPath("$.items[0].lastError").value("SMTP is not configured"))
                .andExpect(jsonPath("$.items[0].canRetry").value(true))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains("secret details"), "the email text must never be returned");
        assertFalse(body.contains("\"body\""));
    }

    @Test
    void theListCanBeFilteredByStatusAndSearchedAndPaged() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        String tag = UUID.randomUUID().toString().substring(0, 8);
        for (int i = 0; i < 3; i++) {
            row(EmailStatus.SENT, 1, null, null, "a" + i + tag + "@delivery.test");
        }
        row(EmailStatus.DEAD, 5, null, null, "dead" + tag + "@delivery.test");
        mvc.perform(get("/api/admin/emails").param("q", tag).cookie(admin.cookie())).andExpect(jsonPath("$.totalElements").value(4));
        mvc.perform(get("/api/admin/emails").param("q", tag).param("status", "DEAD").cookie(admin.cookie()))
                .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].canRetry").value(false)); // no text stored
        mvc.perform(get("/api/admin/emails").param("q", tag).param("status", "sent").param("size", "2").cookie(admin.cookie()))
                .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.totalPages").value(2));
        mvc.perform(get("/api/admin/emails").param("status", "WHATEVER").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/emails").param("q", "%").cookie(admin.cookie())).andExpect(status().isOk());
    }

    @Test
    void theSummaryCountsEveryStatusIncludingZeros() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        row(EmailStatus.FAILED, 1, "x", Instant.now().plus(1, ChronoUnit.HOURS), unique());
        mvc.perform(get("/api/admin/emails/summary").cookie(admin.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.PENDING").exists())
                .andExpect(jsonPath("$.counts.SENT").exists())
                .andExpect(jsonPath("$.counts.DEAD").exists())
                .andExpect(jsonPath("$.counts.FAILED").value(greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.total").value(greaterThanOrEqualTo(1)));
    }

    @Test
    void onlyTheOfficerCanUseTheEmailEndpoints() throws Exception {
        Account student = newUser(RoleName.STUDENT);
        Account recruiter = newUser(RoleName.RECRUITER);
        EmailLog e = row(EmailStatus.FAILED, 1, "x", Instant.now(), unique());
        for (Account who : new Account[] {student, recruiter}) {
            mvc.perform(get("/api/admin/emails").cookie(who.cookie())).andExpect(status().isForbidden());
            mvc.perform(get("/api/admin/emails/summary").cookie(who.cookie())).andExpect(status().isForbidden());
            mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(who.cookie()).with(csrf())).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/emails")).andExpect(status().isUnauthorized());
        assertEquals(EmailStatus.FAILED, logs.findById(e.getId()).orElseThrow().getStatus()); // untouched
    }

    // ---------------------------------------------------------------- manual re-send

    @Test
    void theOfficerCanSendAFailedEmailAgainAndTheTextIsWipedOnceDelivered() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        EmailLog e = row(EmailStatus.FAILED, 2, "Dear X, the text", Instant.now().plus(2, ChronoUnit.HOURS), unique());
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(admin.cookie()).with(csrf())).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SENT")).andExpect(jsonPath("$.attempts").value(3)).andExpect(jsonPath("$.canRetry").value(false));
        EmailLog after = logs.findById(e.getId()).orElseThrow();
        assertEquals(EmailStatus.SENT, after.getStatus());
        assertNull(after.getBody(), "delivered emails keep no text");
        assertNull(after.getNextRetryAt());
        assertNotNull(after.getSentAt());
        assertTrue(audits.findAll().stream().anyMatch(a -> "EMAIL_RETRIED".equals(a.getAction()) && e.getId().equals(a.getEntityId())));
    }

    @Test
    void aGivenUpEmailCanStillBeRevivedWhileItsTextIsStored() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        EmailLog e = row(EmailStatus.DEAD, 5, "Dear X", null, unique());
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(admin.cookie()).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SENT"));
    }

    @Test
    void anEmailThatWasAlreadyDeliveredCannotBeSentTwice() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        EmailLog e = row(EmailStatus.SENT, 1, null, null, unique());
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(admin.cookie()).with(csrf())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("already delivered")));
        assertEquals(1, logs.findById(e.getId()).orElseThrow().getAttempts());
    }

    @Test
    void anEmailWithNoStoredTextCannotBeSentAgainAndSaysWhy() throws Exception {
        Account admin = newUser(RoleName.ADMIN);
        EmailLog e = row(EmailStatus.DEAD, 1, null, null, unique());
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(admin.cookie()).with(csrf())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("one-time link")));
        mvc.perform(post("/api/admin/emails/999999999/retry").cookie(admin.cookie()).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(post("/api/admin/emails/" + e.getId() + "/retry").cookie(admin.cookie())).andExpect(status().isForbidden()); // no CSRF token
    }

    // ---------------------------------------------------------------- the scheduled retry

    @Test
    void theScheduledRetrySendsWhatIsDueAndLeavesTheRest() throws Exception {
        EmailLog due = row(EmailStatus.FAILED, 1, "text", Instant.now().minus(1, ChronoUnit.MINUTES), unique());
        EmailLog notYet = row(EmailStatus.FAILED, 1, "text", Instant.now().plus(1, ChronoUnit.HOURS), unique());
        EmailLog dead = row(EmailStatus.DEAD, 5, "text", null, unique());
        EmailLog noText = row(EmailStatus.FAILED, 1, null, Instant.now().minus(1, ChronoUnit.MINUTES), unique());
        EmailLog fresh = row(EmailStatus.PENDING, 0, "text", null, unique()); // just queued, still being sent normally

        assertTrue(retries.retryDue() >= 1);
        assertEquals(EmailStatus.SENT, logs.findById(due.getId()).orElseThrow().getStatus());
        assertNull(logs.findById(due.getId()).orElseThrow().getBody());
        assertEquals(EmailStatus.FAILED, logs.findById(notYet.getId()).orElseThrow().getStatus());
        assertEquals(1, logs.findById(notYet.getId()).orElseThrow().getAttempts());
        assertEquals(EmailStatus.DEAD, logs.findById(dead.getId()).orElseThrow().getStatus());
        assertEquals(1, logs.findById(noText.getId()).orElseThrow().getAttempts());
        assertEquals(EmailStatus.PENDING, logs.findById(fresh.getId()).orElseThrow().getStatus());
    }

    @Test
    void runningTheRetryTwiceDoesNotSendTheSameEmailTwice() throws Exception {
        EmailLog due = row(EmailStatus.FAILED, 1, "text", Instant.now().minus(1, ChronoUnit.MINUTES), unique());
        retries.retryDue();
        int attemptsAfterFirst = logs.findById(due.getId()).orElseThrow().getAttempts();
        retries.retryDue();
        assertEquals(attemptsAfterFirst, logs.findById(due.getId()).orElseThrow().getAttempts());
    }

    // ---------------------------------------------------------------- what is stored for retrying

    @Test
    void emailsCarryingAOneTimeLinkAreNeverStored() throws Exception {
        String email = "newbie" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "New Student");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "Information Technology");
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
        User registered = users.findByEmailIgnoreCase(email).orElseThrow(); // reset links only go to active accounts
        registered.setStatus(UserStatus.ACTIVE);
        registered.setEmailVerified(true);
        users.saveAndFlush(registered);
        json(post("/api/auth/forgot-password"), Map.of("email", email)).andExpect(status().isOk());
        json(post("/api/auth/forgot-password/otp"), Map.of("identifier", email)).andExpect(status().isOk());

        var mine = logs.findAll().stream().filter(l -> email.equals(l.getToAddress())).toList();
        assertTrue(mine.stream().anyMatch(l -> "PASSWORD_RESET".equals(l.getTemplate())));
        assertTrue(mine.stream().anyMatch(l -> "PASSWORD_RESET_OTP".equals(l.getTemplate())));
        mine.forEach(l -> assertNull(l.getBody(), l.getTemplate() + " carries a one-time secret, so its text must not be stored"));
        mine.forEach(l -> assertNull(l.getLink()));
    }

    @Test
    void ordinaryEmailsKeepTheirTextAndPageUntilDeliveredSoTheyCanBeRetried() throws Exception {
        Account student = newUser(RoleName.STUDENT);
        User u = users.findById(student.userId()).orElseThrow();
        // queue through the real service
        var emailService = mvcContextEmailService();
        emailService.queue(u, "APPLICATION_SHORTLISTED", "You were shortlisted", "Dear Test,\n\nYou were shortlisted.", "t:" + UUID.randomUUID());
        var log = logs.findAll().stream().filter(l -> u.getEmail().equals(l.getToAddress()) && "APPLICATION_SHORTLISTED".equals(l.getTemplate())).findFirst().orElseThrow();
        // the test transaction never commits, so delivery has not happened yet: the text is still there for a retry
        assertEquals("Dear Test,\n\nYou were shortlisted.", log.getBody());
        assertEquals("/student/applications", log.getLink());
        assertEquals(EmailStatus.PENDING, log.getStatus());
    }

    @Autowired com.campushire.notification.EmailService emailServiceBean;

    private com.campushire.notification.EmailService mvcContextEmailService() {
        return emailServiceBean;
    }
}
