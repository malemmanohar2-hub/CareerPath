package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.EmailLog;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.NotificationPreferenceRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.DeadlineReminderService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Live stream access, notification preferences, JOB_ALERT / JOB_DEADLINE mails and the admin mail health check. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class LiveFeaturesIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";
    private static final String DEPT = "Information Technology";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;
    @Autowired ResumeRepository resumes;
    @Autowired EmailLogRepository emailLogs;
    @Autowired AuditLogRepository audits;
    @Autowired NotificationPreferenceRepository preferenceRepo;
    @Autowired DeadlineReminderService deadlineReminders;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- helpers

    private ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions send(MockHttpServletRequestBuilder b, Account who, Object body) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions act(MockHttpServletRequestBuilder b, Account who) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()));
    }

    private JsonNode body(ResultActions r) throws Exception {
        return mapper.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private Account login(String email) throws Exception {
        Cookie c = json(post("/api/auth/login"), Map.of("email", email, "password", PW))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
        return new Account(c, email, users.findByEmailIgnoreCase(email).orElseThrow().getId());
    }

    private void activate(String email) {
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
    }

    private Account newAdmin() throws Exception {
        String email = "admin" + UUID.randomUUID().toString().substring(0, 8) + "@campushire.test";
        User u = new User();
        u.setRole(roles.findByName(RoleName.ADMIN).orElseThrow());
        u.setEmail(email);
        u.setFullName("Test Officer");
        u.setPasswordHash(encoder.encode(PW));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        return login(email);
    }

    private Account newRecruiter() throws Exception {
        String domain = "corp" + UUID.randomUUID().toString().substring(0, 6) + ".com";
        String email = "hr@" + domain;
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Ravi Kumar");
        reg.put("companyName", "Corp " + domain);
        reg.put("designation", "Talent Lead");
        reg.put("email", email);
        reg.put("companyWebsite", "https://" + domain);
        reg.put("phone", "9123456780");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/recruiter"), reg).andExpect(status().isCreated());
        activate(email);
        Company c = recruiterProfiles.findByUserId(users.findByEmailIgnoreCase(email).orElseThrow().getId()).orElseThrow().getCompany();
        c.setVerificationStatus(CompanyStatus.APPROVED);
        companies.saveAndFlush(c);
        return login(email);
    }

    /** A verified student with Java and Spring Boot; the CGPA decides whether the standard job fits (it needs 7.5). */
    private Account newStudent(double cgpa) throws Exception {
        String email = "s" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Asha Rao");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", DEPT);
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
        activate(email);
        Account a = login(email);

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("fullName", "Asha Rao");
        profile.put("department", DEPT);
        profile.put("academicYear", 4);
        profile.put("graduationYear", 2026);
        profile.put("cgpa", cgpa);
        profile.put("activeBacklogs", 0);
        profile.put("backlogHistory", 0);
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        send(put("/api/students/skills"), a, Map.of("skills", List.of("Java", "Spring Boot").stream()
                .map(s -> Map.of("name", s, "proficiency", "INTERMEDIATE")).toList())).andExpect(status().isOk());
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setEnrollmentStatus("VERIFIED");
        studentProfiles.saveAndFlush(sp);
        Resume r = new Resume();
        r.setStudentId(sp.getId());
        r.setVersionNo(1);
        r.setOriginalFilename("cv.pdf");
        r.setStorageKey("test/" + UUID.randomUUID() + ".pdf");
        r.setSizeBytes(10);
        r.setSha256(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
        r.setActive(true);
        resumes.saveAndFlush(r);
        return a;
    }

    private long createJob(Account recruiter, String title, Instant deadline, boolean publish) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "Build and run backend services.");
        m.put("jobType", "FULL_TIME");
        m.put("location", "Hyderabad");
        m.put("workMode", "HYBRID");
        m.put("salaryMinLpa", 6);
        m.put("salaryMaxLpa", 12);
        m.put("minCgpa", 7.5);
        m.put("maxActiveBacklogs", 0);
        m.put("graduationYear", 2026);
        m.put("allowedDepartments", List.of(DEPT));
        m.put("openings", 5);
        m.put("applicationDeadline", deadline);
        m.put("requiredSkills", List.of("Java", "Spring Boot"));
        m.put("preferredSkills", List.of());
        m.put("rounds", List.of(Map.of("roundType", "ASSESSMENT", "description", "Online test")));
        long id = body(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated())).get("id").asLong();
        if (publish) {
            setJobStatus(recruiter, id, "PUBLISHED");
        }
        return id;
    }

    private void setJobStatus(Account recruiter, long jobId, String status) throws Exception {
        send(patch("/api/recruiters/jobs/" + jobId + "/status"), recruiter, Map.of("status", status)).andExpect(status().isOk());
    }

    private List<EmailLog> mails(String template, String to) {
        return emailLogs.findAll().stream().filter(e -> template.equals(e.getTemplate()) && to.equalsIgnoreCase(e.getToAddress())).toList();
    }

    private void setPreferences(Account who, boolean jobAlerts, boolean deadlineReminders) throws Exception {
        send(put("/api/notifications/preferences"), who, Map.of("jobAlerts", jobAlerts, "deadlineReminders", deadlineReminders))
                .andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- live stream access

    @Test
    void theStreamNeedsALoginAndOpensForEveryRole() throws Exception {
        mvc.perform(get("/api/notifications/stream")).andExpect(status().isUnauthorized());
        for (Account who : new Account[] {newStudent(8.0), newRecruiter(), newAdmin()}) {
            MvcResult r = mvc.perform(get("/api/notifications/stream").cookie(who.cookie()).accept(MediaType.TEXT_EVENT_STREAM))
                    .andExpect(request().asyncStarted()).andReturn();
            assertTrue(r.getResponse().getContentType().startsWith("text/event-stream"));
            assertEquals("no", r.getResponse().getHeader("X-Accel-Buffering"));
            String sent = r.getResponse().getContentAsString();
            assertTrue(sent.contains("event:ready"), sent);
            assertTrue(sent.contains("\"unread\":0"), sent);
        }
    }

    // ---------------------------------------------------------------- preferences

    @Test
    void preferencesDefaultToOnAndPersistForAnyRole() throws Exception {
        for (Account who : new Account[] {newStudent(8.0), newRecruiter(), newAdmin()}) {
            mvc.perform(get("/api/notifications/preferences").cookie(who.cookie())).andExpect(status().isOk())
                    .andExpect(jsonPath("$.jobAlerts").value(true)).andExpect(jsonPath("$.deadlineReminders").value(true));
            assertTrue(preferenceRepo.findById(who.userId()).isEmpty(), "reading creates no row");
            send(put("/api/notifications/preferences"), who, Map.of("jobAlerts", false, "deadlineReminders", true)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.jobAlerts").value(false)).andExpect(jsonPath("$.deadlineReminders").value(true));
            mvc.perform(get("/api/notifications/preferences").cookie(who.cookie()))
                    .andExpect(jsonPath("$.jobAlerts").value(false)).andExpect(jsonPath("$.deadlineReminders").value(true));
            assertFalse(preferenceRepo.findById(who.userId()).orElseThrow().isJobAlerts());
            // a second save updates the same row
            setPreferences(who, true, false);
            mvc.perform(get("/api/notifications/preferences").cookie(who.cookie()))
                    .andExpect(jsonPath("$.jobAlerts").value(true)).andExpect(jsonPath("$.deadlineReminders").value(false));
        }
    }

    @Test
    void preferencesAreOwnPerUserAndValidated() throws Exception {
        Account a = newStudent(8.0);
        Account b = newStudent(8.0);
        setPreferences(a, false, false);
        mvc.perform(get("/api/notifications/preferences").cookie(b.cookie()))
                .andExpect(jsonPath("$.jobAlerts").value(true)).andExpect(jsonPath("$.deadlineReminders").value(true));
        send(put("/api/notifications/preferences"), a, Map.of("jobAlerts", false)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/notifications/preferences")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/notifications/preferences").contentType(MediaType.APPLICATION_JSON)
                .content("{\"jobAlerts\":true,\"deadlineReminders\":true}").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/notifications/preferences").cookie(a.cookie()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"jobAlerts\":true,\"deadlineReminders\":true}")).andExpect(status().isForbidden()); // CSRF still applies
    }

    // ---------------------------------------------------------------- JOB_ALERT

    @Test
    void anAlertGoesToEligibleStudentsWithAlertsOnOnlyAndOnlyOncePerJob() throws Exception {
        Account recruiter = newRecruiter();
        Account eligible = newStudent(8.4);
        Account optedOut = newStudent(8.4);
        Account notEligible = newStudent(6.0); // below the job's 7.5 CGPA
        setPreferences(optedOut, false, true);

        long jobId = createJob(recruiter, "Backend Engineer", Instant.now().plus(30, ChronoUnit.DAYS), false);
        assertEquals(0, mails("JOB_ALERT", eligible.email()).size(), "a draft alerts nobody");
        setJobStatus(recruiter, jobId, "PUBLISHED");

        List<EmailLog> mine = mails("JOB_ALERT", eligible.email());
        assertEquals(1, mine.size());
        assertEquals("jobalert:" + jobId + ":" + eligible.userId(), mine.get(0).getDedupeKey());
        assertEquals("/student/jobs/" + jobId, mine.get(0).getLink());
        assertTrue(mine.get(0).getSubject().contains("Backend Engineer"));
        assertEquals(0, mails("JOB_ALERT", optedOut.email()).size());
        assertEquals(0, mails("JOB_ALERT", notEligible.email()).size());
        assertEquals(0, mails("JOB_ALERT", recruiter.email()).size());

        // mirrored in-app, with the explicit link
        mvc.perform(get("/api/notifications").cookie(eligible.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.type=='JOB_ALERT')].link", hasItem("/student/jobs/" + jobId)));
        mvc.perform(get("/api/notifications").cookie(optedOut.cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='JOB_ALERT')]").isEmpty());

        // close and reopen: nobody is mailed twice
        setJobStatus(recruiter, jobId, "CLOSED");
        setJobStatus(recruiter, jobId, "PUBLISHED");
        assertEquals(1, mails("JOB_ALERT", eligible.email()).size());
        mvc.perform(get("/api/notifications").cookie(eligible.cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='JOB_ALERT')].link", hasItem("/student/jobs/" + jobId)));
    }

    @Test
    void aStudentWhoSwitchesAlertsBackOnIsAlertedForTheNextJob() throws Exception {
        Account recruiter = newRecruiter();
        Account student = newStudent(8.4);
        setPreferences(student, false, true);
        long first = createJob(recruiter, "First role", Instant.now().plus(20, ChronoUnit.DAYS), true);
        assertEquals(0, mails("JOB_ALERT", student.email()).size());
        setPreferences(student, true, true);
        long second = createJob(recruiter, "Second role", Instant.now().plus(20, ChronoUnit.DAYS), true);
        assertEquals(1, mails("JOB_ALERT", student.email()).size());
        assertEquals("jobalert:" + second + ":" + student.userId(), mails("JOB_ALERT", student.email()).get(0).getDedupeKey());
        assertTrue(first != second);
    }

    // ---------------------------------------------------------------- JOB_DEADLINE

    @Test
    void theDeadlineReminderGoesOnlyToSavedNotAppliedStudentsWithinADayAndOnlyOnce() throws Exception {
        Account recruiter = newRecruiter();
        Account saver = newStudent(8.4);
        Account applied = newStudent(8.4);
        Account muted = newStudent(8.4);
        Account notSaved = newStudent(8.4);
        long soon = createJob(recruiter, "Closing tomorrow", Instant.now().plus(10, ChronoUnit.HOURS), true);
        long later = createJob(recruiter, "Closing next month", Instant.now().plus(5, ChronoUnit.DAYS), true);
        setPreferences(muted, true, false);

        for (Account s : new Account[] {saver, applied, muted}) {
            act(put("/api/students/jobs/" + soon + "/save"), s).andExpect(status().is2xxSuccessful());
        }
        act(put("/api/students/jobs/" + later + "/save"), saver).andExpect(status().is2xxSuccessful());
        send(post("/api/applications"), applied, Map.of("jobId", soon)).andExpect(status().isCreated());

        int queued = deadlineReminders.sendDueReminders();
        assertEquals(1, queued);
        List<EmailLog> mine = mails("JOB_DEADLINE", saver.email());
        assertEquals(1, mine.size());
        assertEquals("deadline:" + soon + ":" + saver.userId(), mine.get(0).getDedupeKey());
        assertEquals("/student/jobs/" + soon, mine.get(0).getLink());
        assertEquals(0, mails("JOB_DEADLINE", applied.email()).size());
        assertEquals(0, mails("JOB_DEADLINE", muted.email()).size());
        assertEquals(0, mails("JOB_DEADLINE", notSaved.email()).size());
        mvc.perform(get("/api/notifications").cookie(saver.cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='JOB_DEADLINE')].link", hasItem("/student/jobs/" + soon)));

        // the hourly job runs again: nothing new
        deadlineReminders.sendDueReminders();
        assertEquals(1, mails("JOB_DEADLINE", saver.email()).size());
    }

    @Test
    void aClosedJobGetsNoDeadlineReminder() throws Exception {
        Account recruiter = newRecruiter();
        Account saver = newStudent(8.4);
        long soon = createJob(recruiter, "Closing tomorrow", Instant.now().plus(6, ChronoUnit.HOURS), true);
        act(put("/api/students/jobs/" + soon + "/save"), saver).andExpect(status().is2xxSuccessful());
        setJobStatus(recruiter, soon, "CLOSED");
        deadlineReminders.sendDueReminders();
        assertEquals(0, mails("JOB_DEADLINE", saver.email()).size());
    }

    // ---------------------------------------------------------------- mail health (admin)

    @Test
    void theMailConfigNeverLeaksThePasswordAndMasksTheUsername() throws Exception {
        Account admin = newAdmin();
        String res = mvc.perform(get("/api/admin/emails/config").cookie(admin.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("DEV_CONSOLE")) // the test profile prints mail instead of sending it
                .andExpect(jsonPath("$.ready").value(false))
                .andExpect(jsonPath("$.hint", containsString("Dev mode")))
                .andExpect(jsonPath("$.from").isString())
                .andExpect(jsonPath("$.port").isNumber())
                .andExpect(jsonPath("$.passwordSet").isBoolean())
                .andExpect(jsonPath("$.passwordLooksValid").isBoolean())
                .andExpect(jsonPath("$.password").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        JsonNode n = mapper.readTree(res);
        String username = n.get("username").asText();
        assertTrue(username.isEmpty() || username.contains("***"), "the username is masked: " + username);
        assertFalse(res.toLowerCase().contains("password\":\""), "no password text in the response");
    }

    @Test
    void aTestEmailInDevModeIsPrintedNotDeliveredAndNeverFails() throws Exception {
        Account admin = newAdmin();
        mvc.perform(post("/api/admin/emails/test").cookie(admin.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.delivered").value(false)).andExpect(jsonPath("$.mode").value("DEV_CONSOLE"))
                .andExpect(jsonPath("$.to").value(admin.email())) // defaults to the admin's own address
                .andExpect(jsonPath("$.message").value("Dev mode: printed to the backend log, not delivered."));
        send(post("/api/admin/emails/test"), admin, Map.of("to", "someone@example.com")).andExpect(status().isOk())
                .andExpect(jsonPath("$.to").value("someone@example.com")).andExpect(jsonPath("$.delivered").value(false));
        mvc.perform(post("/api/admin/emails/test").cookie(admin.cookie()).with(csrf())).andExpect(status().isOk()); // no body at all
        send(post("/api/admin/emails/test"), admin, Map.of("to", "not-an-address")).andExpect(status().isBadRequest());
        assertTrue(audits.findAll().stream().anyMatch(a -> "EMAIL_TEST".equals(a.getAction()) && admin.userId().equals(a.getActorId())));
    }

    @Test
    void onlyTheOfficerCanUseTheMailHealthEndpoints() throws Exception {
        Account student = newStudent(8.0);
        Account recruiter = newRecruiter();
        for (Account who : new Account[] {student, recruiter}) {
            mvc.perform(get("/api/admin/emails/config").cookie(who.cookie())).andExpect(status().isForbidden());
            send(post("/api/admin/emails/test"), who, Map.of()).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/emails/config")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/emails/test").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        assertFalse(audits.findAll().stream().anyMatch(a -> "EMAIL_TEST".equals(a.getAction()) && student.userId().equals(a.getActorId())));
    }
}
