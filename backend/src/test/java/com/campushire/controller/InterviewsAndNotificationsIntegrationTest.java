package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Interview;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.InterviewStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.InterviewRepository;
import com.campushire.repository.NotificationRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.InterviewService;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class InterviewsAndNotificationsIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";
    private static final String DEPT = "Information Technology";
    private static final String LINK = "https://meet.example.com/abc";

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
    @Autowired NotificationRepository notifications;
    @Autowired InterviewRepository interviewRepo;
    @Autowired InterviewService interviewService;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- helpers

    private ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions send(MockHttpServletRequestBuilder b, Account who, Object body) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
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

    /** Switches the optional mails (new-job alerts, deadline reminders) off, so a test about application notifications sees only those. */
    private Account quiet(Account who) throws Exception {
        send(put("/api/notifications/preferences"), who, Map.of("jobAlerts", false, "deadlineReminders", false)).andExpect(status().isOk());
        return who;
    }

    private Account newStudent(String name) throws Exception {
        String email = "s" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", name);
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
        profile.put("fullName", name);
        profile.put("department", DEPT);
        profile.put("academicYear", 4);
        profile.put("graduationYear", 2026);
        profile.put("cgpa", 8.4);
        profile.put("activeBacklogs", 0);
        profile.put("backlogHistory", 0);
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        send(put("/api/students/skills"), a, Map.of("skills", List.of(Map.of("name", "Java", "proficiency", "ADVANCED")))).andExpect(status().isOk());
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

    private long createPublishedJob(Account recruiter, String title) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "Build services.");
        m.put("jobType", "FULL_TIME");
        m.put("location", "Hyderabad");
        m.put("workMode", "HYBRID");
        m.put("minCgpa", 7.0);
        m.put("maxActiveBacklogs", 0);
        m.put("openings", 3);
        m.put("applicationDeadline", Instant.now().plus(30, ChronoUnit.DAYS));
        m.put("requiredSkills", List.of("Java"));
        long id = mapper.readTree(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private long apply(Account student, long jobId) throws Exception {
        return mapper.readTree(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private void shortlist(Account recruiter, long appId) throws Exception {
        send(patch("/api/applications/" + appId + "/status"), recruiter, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());
    }

    private Map<String, Object> slot(long appId, int hoursFromNow, int hours) {
        Instant start = Instant.now().plus(hoursFromNow, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MINUTES);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("applicationId", appId);
        m.put("roundType", "TECHNICAL");
        m.put("scheduledStart", start);
        m.put("scheduledEnd", start.plus(hours, ChronoUnit.HOURS));
        m.put("mode", "ONLINE");
        m.put("meetingLink", LINK);
        m.put("instructions", "Keep your ID ready.");
        return m;
    }

    private long schedule(Account recruiter, Map<String, Object> body) throws Exception {
        return mapper.readTree(send(post("/api/interviews"), recruiter, body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    /** Recruiter + shortlisted student + application, ready for scheduling. */
    private record Setup(Account recruiter, Account student, long appId) {}

    private Setup setup() throws Exception {
        Account r = newRecruiter();
        Account s = quiet(newStudent("Asha Rao"));
        long appId = apply(s, createPublishedJob(r, "Backend Engineer"));
        shortlist(r, appId);
        return new Setup(r, s, appId);
    }

    private long notificationCount(Account who, String type) {
        return notifications.findAll().stream().filter(n -> n.getUserId().equals(who.userId()) && n.getType().equals(type)).count();
    }

    // ---------------------------------------------------------------- notifications

    @Test
    void applyingNotifiesBothSidesWithALinkAndVerificationMailsStayOutOfTheCentre() throws Exception {
        Account r = newRecruiter();
        Account s = quiet(newStudent("Notify Me"));
        // registration sent a verification email, which must NOT appear as an in-app notification
        mvc.perform(get("/api/notifications").cookie(s.cookie())).andExpect(jsonPath("$.items", empty()));
        long appId = apply(s, createPublishedJob(r, "Notified Role"));

        mvc.perform(get("/api/notifications").cookie(s.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].type").value("APPLICATION_RECEIVED"))
                .andExpect(jsonPath("$.items[0].link").value("/student/applications"))
                .andExpect(jsonPath("$.items[0].read").value(false))
                .andExpect(jsonPath("$.items[0].message", not(containsString("Dear"))));
        mvc.perform(get("/api/notifications").cookie(r.cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='NEW_APPLICATION')].link").value(hasItem("/recruiter/applications")));
        shortlist(r, appId);
        mvc.perform(get("/api/notifications").cookie(s.cookie())).andExpect(jsonPath("$.items[0].title").value("Congratulations! You have been shortlisted."));
    }

    @Test
    void unreadCountReadAndReadAllWorkAndAreScopedToTheOwner() throws Exception {
        Setup x = setup();
        Account other = newStudent("Someone Else");

        mvc.perform(get("/api/notifications/unread-count").cookie(x.student().cookie())).andExpect(jsonPath("$.count").value(2)); // received + shortlisted
        long id = mapper.readTree(mvc.perform(get("/api/notifications").cookie(x.student().cookie())).andReturn().getResponse().getContentAsString())
                .get("items").get(0).get("id").asLong();

        mvc.perform(patch("/api/notifications/" + id + "/read").cookie(other.cookie()).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(patch("/api/notifications/" + id + "/read").cookie(x.student().cookie()).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("$.read").value(true));
        mvc.perform(get("/api/notifications/unread-count").cookie(x.student().cookie())).andExpect(jsonPath("$.count").value(1));
        mvc.perform(get("/api/notifications").param("unreadOnly", "true").cookie(x.student().cookie())).andExpect(jsonPath("$.items", hasSize(1)));

        mvc.perform(post("/api/notifications/read-all").cookie(x.student().cookie()).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/notifications/unread-count").cookie(x.student().cookie())).andExpect(jsonPath("$.count").value(0));
        mvc.perform(get("/api/notifications/unread-count").cookie(other.cookie())).andExpect(jsonPath("$.count").value(0)); // untouched
        mvc.perform(get("/api/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/notifications/read-all").cookie(x.student().cookie())).andExpect(status().isForbidden()); // CSRF
    }

    @Test
    void aRepeatedEventNeverCreatesASecondNotification() throws Exception {
        Setup x = setup();
        long before = notificationCount(x.student(), "APPLICATION_SHORTLISTED");
        send(patch("/api/applications/" + x.appId() + "/status"), x.recruiter(), Map.of("status", "SHORTLISTED")).andExpect(status().isConflict());
        assertEquals(1, before);
        assertEquals(before, notificationCount(x.student(), "APPLICATION_SHORTLISTED"));
    }

    @Test
    void notificationPaginationIsCapped() throws Exception {
        Setup x = setup();
        mvc.perform(get("/api/notifications").param("size", "1").param("page", "0").cookie(x.student().cookie()))
                .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.totalElements").value(2)).andExpect(jsonPath("$.totalPages").value(2));
        mvc.perform(get("/api/notifications").param("size", "9999").cookie(x.student().cookie())).andExpect(jsonPath("$.size").value(50));
    }

    // ---------------------------------------------------------------- scheduling

    @Test
    void recruiterSchedulesAnInterviewAndTheStudentIsToldEverywhere() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));

        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("TECHNICAL_INTERVIEW")); // auto-advanced
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.student().email()) && e.getTemplate().equals("INTERVIEW_SCHEDULED")));
        mvc.perform(get("/api/notifications").cookie(x.student().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='INTERVIEW_SCHEDULED')].link").value(hasItem("/student/interviews")));
        // times are shown in the campus zone (IST by default), never as a confusing bare UTC time
        mvc.perform(get("/api/notifications").cookie(x.student().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='INTERVIEW_SCHEDULED')].message").value(hasItem(containsString(" IST"))));

        mvc.perform(get("/api/interviews/me").cookie(x.student().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].meetingLink").value(LINK)).andExpect(jsonPath("$[0].status").value("SCHEDULED"))
                .andExpect(jsonPath("$[0].jobTitle").value("Backend Engineer"))
                .andExpect(jsonPath("$[0].studentDepartment").doesNotExist());
        mvc.perform(get("/api/interviews/me").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$[0].studentName").value("Asha Rao")).andExpect(jsonPath("$[0].studentDepartment").value(DEPT));
    }

    @Test
    void groupDiscussionDoesNotChangeTheApplicationStage() throws Exception {
        Setup x = setup();
        Map<String, Object> body = slot(x.appId(), 48, 1);
        body.put("roundType", "GROUP_DISCUSSION");
        body.put("mode", "ONSITE");
        body.put("location", "Seminar Hall 2");
        schedule(x.recruiter(), body);
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("SHORTLISTED"));
    }

    @Test
    void schedulingInputIsValidated() throws Exception {
        Setup x = setup();
        Map<String, Object> b = slot(x.appId(), -2, 1);
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("scheduledStart"));

        b = slot(x.appId(), 24, 1);
        b.put("scheduledEnd", b.get("scheduledStart"));
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("scheduledEnd"));

        send(post("/api/interviews"), x.recruiter(), slot(x.appId(), 24, 9)).andExpect(status().isBadRequest());           // longer than 8 hours

        b = slot(x.appId(), 24, 1);
        b.put("mode", "ONSITE");
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("location"));

        b = slot(x.appId(), 24, 1);
        b.put("roundType", "KARAOKE");
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest());

        b = slot(x.appId(), 24, 1);
        b.put("instructions", "<script>x</script>");
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest());

        b = slot(x.appId(), 24, 1);
        b.put("meetingLink", "javascript:alert(1)");
        send(post("/api/interviews"), x.recruiter(), b).andExpect(status().isBadRequest());
        assertEquals(0, interviewRepo.findAll().stream().filter(i -> i.getApplicationId() == x.appId()).count());
    }

    @Test
    void onlyShortlistedCandidatesOfYourOwnCompanyCanBeScheduledByTheRightRole() throws Exception {
        Account r = newRecruiter();
        Account other = newRecruiter();
        Account s = newStudent("Not Yet");
        long appId = apply(s, createPublishedJob(r, "Gated"));

        send(post("/api/interviews"), r, slot(appId, 24, 1)).andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("shortlisted")));
        shortlist(r, appId);
        send(post("/api/interviews"), other, slot(appId, 24, 1)).andExpect(status().isNotFound());
        send(post("/api/interviews"), s, slot(appId, 24, 1)).andExpect(status().isForbidden());
        send(post("/api/interviews"), newAdmin(), slot(appId, 24, 1)).andExpect(status().isForbidden());
        mvc.perform(post("/api/interviews").cookie(r.cookie()).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(slot(appId, 24, 1)))).andExpect(status().isForbidden()); // no CSRF
        send(post("/api/interviews"), r, slot(999999999L, 24, 1)).andExpect(status().isNotFound());

        send(patch("/api/applications/" + appId + "/status"), r, Map.of("status", "REJECTED", "remarks", "No longer needed")).andExpect(status().isOk());
        send(post("/api/interviews"), r, slot(appId, 24, 1)).andExpect(status().isConflict());
    }

    @Test
    void aCandidateCannotBeDoubleBookedButBackToBackSlotsAreFine() throws Exception {
        Setup x = setup();
        schedule(x.recruiter(), slot(x.appId(), 48, 2));
        Map<String, Object> overlapping = slot(x.appId(), 49, 1);
        overlapping.put("roundType", "HR");
        send(post("/api/interviews"), x.recruiter(), overlapping).andExpect(status().isConflict()).andExpect(jsonPath("$.fieldErrors[0].field").value("scheduledStart"));
        Map<String, Object> backToBack = slot(x.appId(), 50, 1);
        backToBack.put("roundType", "HR");
        schedule(x.recruiter(), backToBack);
    }

    // ---------------------------------------------------------------- rescheduling / cancelling

    @Test
    void changingTheTimeMarksItRescheduledAndEmailsTheStudent() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        Map<String, Object> upd = new LinkedHashMap<>(slot(x.appId(), 72, 1));
        upd.remove("applicationId");
        upd.remove("roundType");
        send(put("/api/interviews/" + id), x.recruiter(), upd).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESCHEDULED"));
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.student().email())
                && e.getTemplate().equals("INTERVIEW_RESCHEDULED") && e.getSubject().startsWith("Interview rescheduled")));

        // the same time again, with a new link: details update only, status stays
        upd.put("meetingLink", "https://meet.example.com/new");
        send(put("/api/interviews/" + id), x.recruiter(), upd).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESCHEDULED"))
                .andExpect(jsonPath("$.meetingLink").value("https://meet.example.com/new"));
    }

    @Test
    void updatesAreOwnedByTheCompanyAndBlockedWhenCancelledOrClashing() throws Exception {
        Setup x = setup();
        Account other = newRecruiter();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        Map<String, Object> upd = new LinkedHashMap<>(slot(x.appId(), 60, 1));
        upd.remove("applicationId");
        upd.remove("roundType");
        send(put("/api/interviews/" + id), other, upd).andExpect(status().isNotFound());
        send(put("/api/interviews/" + id), x.student(), upd).andExpect(status().isForbidden());
        Map<String, Object> past = new LinkedHashMap<>(upd);
        past.put("scheduledStart", Instant.now().minus(1, ChronoUnit.HOURS));
        past.put("scheduledEnd", Instant.now().plus(1, ChronoUnit.HOURS));
        send(put("/api/interviews/" + id), x.recruiter(), past).andExpect(status().isBadRequest());

        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "CANCELLED")).andExpect(status().isOk());
        send(put("/api/interviews/" + id), x.recruiter(), upd).andExpect(status().isConflict());
    }

    @Test
    void cancellingTellsTheStudentOnceAndCannotRepeat() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "CANCELLED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "CANCELLED")).andExpect(status().isConflict());
        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "COMPLETED")).andExpect(status().isConflict());
        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "SCHEDULED")).andExpect(status().isBadRequest());
        assertEquals(1, emailLogs.findAll().stream().filter(e -> e.getToAddress().equals(x.student().email()) && e.getTemplate().equals("INTERVIEW_CANCELLED")).count());
    }

    @Test
    void studentCanRequestARescheduleAndTheRecruiterIsAlerted() throws Exception {
        Setup x = setup();
        Account intruder = newStudent("Intruder");
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));

        send(post("/api/interviews/" + id + "/reschedule-request"), x.student(), Map.of("reason", "x")).andExpect(status().isBadRequest());  // too short
        send(post("/api/interviews/" + id + "/reschedule-request"), intruder, Map.of("reason", "Exam clash that day")).andExpect(status().isNotFound());
        send(post("/api/interviews/" + id + "/reschedule-request"), x.recruiter(), Map.of("reason", "Exam clash that day")).andExpect(status().isForbidden());

        send(post("/api/interviews/" + id + "/reschedule-request"), x.student(), Map.of("reason", "Exam clash that day"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESCHEDULE_REQUESTED")).andExpect(jsonPath("$.rescheduleReason").value("Exam clash that day"));
        send(post("/api/interviews/" + id + "/reschedule-request"), x.student(), Map.of("reason", "Asking again")).andExpect(status().isConflict());
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.recruiter().email()) && e.getTemplate().equals("INTERVIEW_RESCHEDULE_REQUEST")));
        mvc.perform(get("/api/notifications").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='INTERVIEW_RESCHEDULE_REQUEST')].link").value(hasItem("/recruiter/interviews")));

        // the recruiter answers by moving the slot, which clears the request
        Map<String, Object> upd = new LinkedHashMap<>(slot(x.appId(), 96, 1));
        upd.remove("applicationId");
        upd.remove("roundType");
        send(put("/api/interviews/" + id), x.recruiter(), upd).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESCHEDULED")).andExpect(jsonPath("$.rescheduleReason").doesNotExist());
    }

    // ---------------------------------------------------------------- feedback

    private long pastInterview(Setup x) {
        Interview i = new Interview();
        i.setApplicationId(x.appId());
        i.setRoundType("TECHNICAL");
        i.setScheduledStart(Instant.now().minus(3, ChronoUnit.HOURS));
        i.setScheduledEnd(Instant.now().minus(2, ChronoUnit.HOURS));
        i.setMode("ONLINE");
        i.setMeetingLink(LINK);
        i.setScheduledBy(x.recruiter().userId());
        return interviewRepo.saveAndFlush(i).getId();
    }

    @Test
    void feedbackIsRecruiterOnlyOneAndDoneAndNeverShownToStudents() throws Exception {
        Setup x = setup();
        long future = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        Map<String, Object> fb = Map.of("rating", 4, "strengths", "Clear thinker", "improvements", "System design depth", "result", "PASS");
        send(post("/api/interviews/" + future + "/feedback"), x.recruiter(), fb).andExpect(status().isConflict()); // has not started yet

        long past = pastInterview(x);
        send(post("/api/interviews/" + past + "/feedback"), x.recruiter(), Map.of("rating", 0, "result", "PASS")).andExpect(status().isBadRequest());
        send(post("/api/interviews/" + past + "/feedback"), x.recruiter(), Map.of("rating", 6, "result", "PASS")).andExpect(status().isBadRequest());
        send(post("/api/interviews/" + past + "/feedback"), x.recruiter(), Map.of("rating", 3, "result", "MAYBE")).andExpect(status().isBadRequest());
        send(post("/api/interviews/" + past + "/feedback"), x.student(), fb).andExpect(status().isForbidden());
        send(post("/api/interviews/" + past + "/feedback"), newRecruiter(), fb).andExpect(status().isNotFound());

        send(post("/api/interviews/" + past + "/feedback"), x.recruiter(), fb).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("COMPLETED")).andExpect(jsonPath("$.feedback[0].result").value("PASS"));
        send(post("/api/interviews/" + past + "/feedback"), x.recruiter(), fb).andExpect(status().isConflict()); // one per reviewer

        mvc.perform(get("/api/interviews/me").cookie(x.student().cookie())).andExpect(content().string(not(containsString("Clear thinker"))))
                .andExpect(jsonPath("$[?(@.id==" + past + ")].feedback[0]").doesNotExist());
        mvc.perform(get("/api/interviews/me").cookie(x.recruiter().cookie())).andExpect(content().string(containsString("Clear thinker")));
    }

    // ---------------------------------------------------------------- listing + calendar window

    @Test
    void listingIsScopedPerRoleAndSupportsACalendarWindow() throws Exception {
        Setup x = setup();
        Account otherStudent = newStudent("Other Student");
        Account otherRecruiter = newRecruiter();
        Account admin = newAdmin();
        schedule(x.recruiter(), slot(x.appId(), 48, 1));

        mvc.perform(get("/api/interviews/me").cookie(otherStudent.cookie())).andExpect(jsonPath("$", empty()));
        mvc.perform(get("/api/interviews/me").cookie(otherRecruiter.cookie())).andExpect(jsonPath("$", empty()));
        mvc.perform(get("/api/interviews/me").cookie(admin.cookie())).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.applicationId==" + x.appId() + ")]", hasSize(1)));
        mvc.perform(get("/api/interviews/me")).andExpect(status().isUnauthorized());

        String farFrom = Instant.now().plus(100, ChronoUnit.DAYS).toString();
        String farTo = Instant.now().plus(130, ChronoUnit.DAYS).toString();
        mvc.perform(get("/api/interviews/me").param("from", farFrom).param("to", farTo).cookie(x.student().cookie())).andExpect(jsonPath("$", empty()));
        mvc.perform(get("/api/interviews/me").param("from", Instant.now().toString()).param("to", Instant.now().plus(5, ChronoUnit.DAYS).toString()).cookie(x.student().cookie()))
                .andExpect(jsonPath("$", hasSize(1)));
    }

    // ---------------------------------------------------------------- reminders

    @Test
    void remindersGoOnceToStudentAndRecruitersAndOnlyForInterviewsInTheNext24Hours() throws Exception {
        Setup x = setup();
        long soon = schedule(x.recruiter(), slot(x.appId(), 2, 1));
        Setup far = setup();
        schedule(far.recruiter(), slot(far.appId(), 24 * 5, 1));

        int sent = interviewService.sendDueReminders();
        assertTrue(sent >= 1);
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.student().email()) && e.getTemplate().equals("INTERVIEW_REMINDER")));
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.recruiter().email()) && e.getTemplate().equals("INTERVIEW_REMINDER")));
        assertTrue(emailLogs.findAll().stream().noneMatch(e -> e.getToAddress().equals(far.student().email()) && e.getTemplate().equals("INTERVIEW_REMINDER")));
        assertTrue(interviewRepo.findById(soon).orElseThrow().isReminderSent());
        assertEquals(1, notificationCount(x.student(), "INTERVIEW_REMINDER"));

        interviewService.sendDueReminders(); // nothing new for this interview
        assertEquals(1, notificationCount(x.student(), "INTERVIEW_REMINDER"));
    }

    @Test
    void cancelledInterviewsGetNoReminder() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 2, 1));
        send(patch("/api/interviews/" + id + "/status"), x.recruiter(), Map.of("status", "CANCELLED")).andExpect(status().isOk());
        interviewService.sendDueReminders();
        assertEquals(0, notificationCount(x.student(), "INTERVIEW_REMINDER"));
        assertEquals(InterviewStatus.CANCELLED, interviewRepo.findById(id).orElseThrow().getStatus());
    }

    // ---------------------------------------------------------------- recruiter applicant list

    @Test
    void recruiterSeesOnlyTheirApplicantsWithFiltersAndTheMovesAllowedNow() throws Exception {
        Setup x = setup();
        Account other = newRecruiter();
        Account second = newStudent("Zara Khan");
        long job2 = createPublishedJob(x.recruiter(), "Data Analyst");
        long app2 = apply(second, job2);
        apply(newStudent("Elsewhere"), createPublishedJob(other, "Other Co Role"));

        mvc.perform(get("/api/recruiters/applications").cookie(x.recruiter().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[?(@.applicationId==" + x.appId() + ")].status").value(hasItem("SHORTLISTED")))
                .andExpect(jsonPath("$.items[?(@.applicationId==" + x.appId() + ")].allowedActions[0]").value(hasItem("ASSESSMENT")))
                .andExpect(jsonPath("$.items[?(@.applicationId==" + app2 + ")].allowedActions[0]").value(hasItem("UNDER_REVIEW")))
                .andExpect(jsonPath("$.items[0].studentEmail").exists()).andExpect(content().string(not(containsString("Elsewhere"))));

        mvc.perform(get("/api/recruiters/applications").param("status", "SHORTLISTED").cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(1)));
        mvc.perform(get("/api/recruiters/applications").param("jobId", String.valueOf(job2)).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(1)));
        mvc.perform(get("/api/recruiters/applications").param("q", "zara").cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(1)));
        mvc.perform(get("/api/recruiters/applications").param("q", "%").cookie(x.recruiter().cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/recruiters/applications").param("status", "BOGUS").cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/recruiters/applications").param("size", "5000").cookie(x.recruiter().cookie())).andExpect(jsonPath("$.size").value(100));
        mvc.perform(get("/api/recruiters/applications").cookie(x.student().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/applications").cookie(newAdmin().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/applications")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- in-app video call

    private Map<String, Object> noLink(Map<String, Object> m) {
        m.remove("meetingLink");
        return m;
    }

    private String mailBody(Account to, String template) {
        return emailLogs.findAll().stream().filter(e -> e.getToAddress().equals(to.email()) && e.getTemplate().equals(template))
                .map(e -> e.getBody()).findFirst().orElseThrow();
    }

    @Test
    void anOnlineInterviewNeedsNoMeetingLinkAndTheMailsPointToTheInAppCall() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), noLink(slot(x.appId(), 48, 1)));
        assertTrue(mailBody(x.student(), "INTERVIEW_SCHEDULED").contains("Join the video call from CampusHire: ")
                && mailBody(x.student(), "INTERVIEW_SCHEDULED").contains("/call/" + id));
        mvc.perform(get("/api/interviews/me").cookie(x.student().cookie())).andExpect(jsonPath("$[0].meetingLink").doesNotExist());

        // a malformed link is still rejected when one is given
        Map<String, Object> bad = new LinkedHashMap<>(slot(x.appId(), 72, 1));
        bad.remove("applicationId");
        bad.remove("roundType");
        bad.put("meetingLink", "ftp://nope");
        send(put("/api/interviews/" + id), x.recruiter(), bad).andExpect(status().isBadRequest());

        // rescheduling without a link still points to the call
        Map<String, Object> upd = noLink(new LinkedHashMap<>(slot(x.appId(), 72, 1)));
        upd.remove("applicationId");
        upd.remove("roundType");
        send(put("/api/interviews/" + id), x.recruiter(), upd).andExpect(status().isOk());
        assertTrue(mailBody(x.student(), "INTERVIEW_RESCHEDULED").contains("/call/" + id));

        // the reminders (student and recruiter) do too
        Setup soon = setup();
        long soonId = schedule(soon.recruiter(), noLink(slot(soon.appId(), 2, 1)));
        interviewService.sendDueReminders();
        assertTrue(mailBody(soon.student(), "INTERVIEW_REMINDER").contains("/call/" + soonId));
        assertTrue(mailBody(soon.recruiter(), "INTERVIEW_REMINDER").contains("/call/" + soonId));
    }

    @Test
    void anExternalMeetingLinkMeansTheMailDoesNotAddTheCallLine() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        String body = mailBody(x.student(), "INTERVIEW_SCHEDULED");
        assertTrue(body.contains(LINK));
        assertTrue(!body.contains("/call/" + id));
    }

    @Test
    void onlyTheStudentAndTheCompanysRecruiterCanOpenTheCall() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));

        mvc.perform(get("/api/interviews/" + id + "/call").cookie(x.recruiter().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.interviewId").value(id)).andExpect(jsonPath("$.me").value("RECRUITER"))
                .andExpect(jsonPath("$.mode").value("ONLINE")).andExpect(jsonPath("$.status").value("SCHEDULED"))
                .andExpect(jsonPath("$.title").value("Technical interview - Backend Engineer"))
                .andExpect(jsonPath("$.myName").value("Ravi Kumar")).andExpect(jsonPath("$.peerName").value("Asha Rao"))
                .andExpect(jsonPath("$.iceServers[0].urls[0]").value("stun:stun.l.google.com:19302"));
        mvc.perform(get("/api/interviews/" + id + "/call").cookie(x.student().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.me").value("STUDENT")).andExpect(jsonPath("$.myName").value("Asha Rao"))
                .andExpect(jsonPath("$.peerName").value("Ravi Kumar"));

        // everyone else gets the same 404 as for an interview that does not exist
        Account otherRecruiter = newRecruiter();
        Account otherStudent = newStudent("Someone Else");
        Account admin = newAdmin();
        for (Account stranger : List.of(otherRecruiter, otherStudent, admin)) {
            mvc.perform(get("/api/interviews/" + id + "/call").cookie(stranger.cookie())).andExpect(status().isNotFound());
            send(post("/api/interviews/" + id + "/call/signal"), stranger, Map.of("type", "offer", "payload", Map.of("sdp", "x"))).andExpect(status().isNotFound());
        }
        mvc.perform(get("/api/interviews/99999999/call").cookie(x.student().cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/interviews/" + id + "/call")).andExpect(status().isUnauthorized());
    }

    @Test
    void theCallCannotBeJoinedForCancelledCompletedOrNonOnlineInterviews() throws Exception {
        Setup x = setup();
        long cancelled = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        send(patch("/api/interviews/" + cancelled + "/status"), x.recruiter(), Map.of("status", "CANCELLED")).andExpect(status().isOk());
        mvc.perform(get("/api/interviews/" + cancelled + "/call").cookie(x.student().cookie())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(containsString("cancelled")));
        mvc.perform(get("/api/interviews/" + cancelled + "/call").cookie(x.recruiter().cookie())).andExpect(status().isConflict());
        send(post("/api/interviews/" + cancelled + "/call/signal"), x.recruiter(), Map.of("type", "offer", "payload", Map.of("sdp", "x")))
                .andExpect(status().isConflict());

        long completed = schedule(x.recruiter(), slot(x.appId(), 72, 1));
        send(patch("/api/interviews/" + completed + "/status"), x.recruiter(), Map.of("status", "COMPLETED")).andExpect(status().isOk());
        mvc.perform(get("/api/interviews/" + completed + "/call").cookie(x.student().cookie())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(containsString("completed")));

        Map<String, Object> onsite = slot(x.appId(), 96, 1);
        onsite.put("mode", "ONSITE");
        onsite.put("location", "Seminar Hall 2");
        long physical = schedule(x.recruiter(), onsite);
        mvc.perform(get("/api/interviews/" + physical + "/call").cookie(x.student().cookie())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("This interview is not an online interview."));
        Map<String, Object> phone = slot(x.appId(), 120, 1);
        phone.put("mode", "PHONE");
        long byPhone = schedule(x.recruiter(), phone);
        mvc.perform(get("/api/interviews/" + byPhone + "/call").cookie(x.recruiter().cookie())).andExpect(status().isConflict());
    }

    @Test
    void theSignalBodyIsValidatedAndAnOfflinePeerNeverFailsTheRequest() throws Exception {
        Setup x = setup();
        long id = schedule(x.recruiter(), slot(x.appId(), 48, 1));
        String url = "/api/interviews/" + id + "/call/signal";

        // nobody is connected: relayed nowhere, 204 anyway
        send(post(url), x.recruiter(), Map.of("type", "offer", "payload", Map.of("type", "offer", "sdp", "v=0"))).andExpect(status().isNoContent());
        send(post(url), x.student(), Map.of("type", "candidate", "payload", Map.of("candidate", "candidate:1"))).andExpect(status().isNoContent());
        send(post(url), x.student(), Map.of("type", "answer", "payload", Map.of("sdp", "v=0"))).andExpect(status().isNoContent());
        send(post(url), x.student(), Map.of("type", "bye", "payload", Map.of())).andExpect(status().isNoContent());

        send(post(url), x.recruiter(), Map.of("type", "hello", "payload", Map.of("a", 1))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("type"));
        send(post(url), x.recruiter(), Map.of("payload", Map.of("a", 1))).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("type", "offer")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("type", "offer", "payload", "just text")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("payload"));
        send(post(url), x.recruiter(), Map.of("type", "offer", "payload", List.of(1, 2))).andExpect(status().isBadRequest());

        String atLimit = "a".repeat(16 * 1024 - 20);
        send(post(url), x.recruiter(), Map.of("type", "offer", "payload", Map.of("sdp", atLimit))).andExpect(status().isNoContent());
        String tooBig = "a".repeat(16 * 1024 + 1);
        send(post(url), x.recruiter(), Map.of("type", "offer", "payload", Map.of("sdp", tooBig))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("payload"));

        // a state-changing POST still needs the CSRF token
        mvc.perform(post(url).cookie(x.recruiter().cookie()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"offer\",\"payload\":{}}")).andExpect(status().isForbidden());
    }
}
