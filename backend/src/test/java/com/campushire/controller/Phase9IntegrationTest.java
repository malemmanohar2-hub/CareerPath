package com.campushire.controller;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipInputStream;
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

/** Phase 9: announcements, drives, resources, settings, analytics, reports, calendar, audit log and candidate search. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class Phase9IntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;
    @Autowired ResumeRepository resumes;
    @Autowired AuditLogRepository audits;
    @Autowired EmailLogRepository emailLogs;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- helpers

    private ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions send(MockHttpServletRequestBuilder b, Account who, Object body) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions as(MockHttpServletRequestBuilder b, Account who) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()));
    }

    private ResultActions read(String url, Account who) throws Exception {
        return mvc.perform(get(url).cookie(who.cookie()));
    }

    private Account login(String email) throws Exception {
        Cookie c = json(post("/api/auth/login"), Map.of("email", email, "password", PW)).andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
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

    private Account newRecruiter(boolean approved) throws Exception {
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
        if (approved) {
            Company c = recruiterProfiles.findByUserId(users.findByEmailIgnoreCase(email).orElseThrow().getId()).orElseThrow().getCompany();
            c.setVerificationStatus(CompanyStatus.APPROVED);
            companies.saveAndFlush(c);
        }
        return login(email);
    }

    private Account newRecruiter() throws Exception {
        return newRecruiter(true);
    }

    /** A student who has applied nowhere yet. verified=false leaves enrolment unverified. */
    private Account newStudent(String name, String dept, double cgpa, int backlogs, List<String> skills, boolean verified) throws Exception {
        String email = "s" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", name);
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", dept);
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
        activate(email);
        Account a = login(email);
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("fullName", name);
        profile.put("department", dept);
        profile.put("academicYear", 4);
        profile.put("graduationYear", 2026);
        profile.put("cgpa", cgpa);
        profile.put("activeBacklogs", backlogs);
        profile.put("backlogHistory", backlogs);
        profile.put("summary", "Keen to learn and ship.");
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        if (!skills.isEmpty()) {
            send(put("/api/students/skills"), a, Map.of("skills", skills.stream().map(s -> Map.of("name", s, "proficiency", "ADVANCED")).toList())).andExpect(status().isOk());
        }
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setEnrollmentStatus(verified ? "VERIFIED" : "UNVERIFIED");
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

    private Account newStudent(String name) throws Exception {
        return newStudent(name, "Information Technology", 8.4, 0, List.of("Java"), true);
    }

    private long profileId(Account student) {
        return studentProfiles.findByUserId(student.userId()).orElseThrow().getId();
    }

    private long createPublishedJob(Account recruiter, String title) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "Build services.");
        m.put("jobType", "FULL_TIME");
        m.put("location", "Hyderabad");
        m.put("workMode", "HYBRID");
        m.put("minCgpa", 0.0);
        m.put("maxActiveBacklogs", 5);
        m.put("openings", 3);
        m.put("applicationDeadline", Instant.now().plus(30, ChronoUnit.DAYS));
        m.put("requiredSkills", List.of());
        long id = mapper.readTree(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private long apply(Account student, long jobId) throws Exception {
        return mapper.readTree(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private void move(Account recruiter, long appId, String status) throws Exception {
        send(patch("/api/applications/" + appId + "/status"), recruiter, Map.of("status", status, "remarks", "ok")).andExpect(status().isOk());
    }

    private JsonNode body(ResultActions a) throws Exception {
        return mapper.readTree(a.andReturn().getResponse().getContentAsString());
    }

    private Map<String, Object> announcement(String title, String audience) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("body", "Please read this carefully.");
        m.put("audience", audience);
        m.put("pinned", false);
        return m;
    }

    private long notificationCount(Account who, String type) throws Exception {
        return mapper.readTree(read("/api/notifications?size=50", who).andReturn().getResponse().getContentAsString()).get("items").findValues("type").stream()
                .filter(n -> type.equals(n.asText())).count();
    }

    // ================================================================ announcements

    @Test
    void anAnnouncementReachesOnlyItsAudienceAndNotifiesThem() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Asha Rao");
        Account recruiter = newRecruiter();
        send(post("/api/admin/announcements"), admin, announcement("Drive starts Monday", "STUDENTS")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.audience").value("STUDENTS")).andExpect(jsonPath("$.expired").value(false));
        read("/api/announcements", student).andExpect(jsonPath("$[?(@.title=='Drive starts Monday')]").exists());
        read("/api/announcements", recruiter).andExpect(jsonPath("$[?(@.title=='Drive starts Monday')]").doesNotExist());
        read("/api/announcements", admin).andExpect(jsonPath("$[?(@.title=='Drive starts Monday')]").exists());
        assertEquals(1, notificationCount(student, "ANNOUNCEMENT"));
        assertEquals(0, notificationCount(recruiter, "ANNOUNCEMENT"));

        send(post("/api/admin/announcements"), admin, announcement("Welcome companies", "RECRUITERS")).andExpect(status().isCreated());
        assertEquals(1, notificationCount(recruiter, "ANNOUNCEMENT"));
        assertEquals(1, notificationCount(student, "ANNOUNCEMENT"));
        send(post("/api/admin/announcements"), admin, announcement("For everybody", "ALL")).andExpect(status().isCreated());
        read("/api/announcements", student).andExpect(jsonPath("$[?(@.title=='For everybody')]").exists());
        read("/api/announcements", recruiter).andExpect(jsonPath("$[?(@.title=='For everybody')]").exists());
    }

    @Test
    void pinnedAnnouncementsComeFirstAndExpiredOnesDisappear() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Asha Rao");
        send(post("/api/admin/announcements"), admin, announcement("Ordinary", "STUDENTS")).andExpect(status().isCreated());
        Map<String, Object> pinned = announcement("Important", "STUDENTS");
        pinned.put("pinned", true);
        send(post("/api/admin/announcements"), admin, pinned).andExpect(status().isCreated());
        Map<String, Object> shortLived = announcement("Brief", "STUDENTS");
        shortLived.put("expiresAt", Instant.now().plus(1, ChronoUnit.HOURS).toString());
        long briefId = body(send(post("/api/admin/announcements"), admin, shortLived).andExpect(status().isCreated())).get("id").asLong();
        read("/api/announcements", student).andExpect(jsonPath("$[0].title").value("Important"));

        // make it expire by editing the stored row's time
        com.campushire.entity.Announcement stored = announcementRepo.findById(briefId).orElseThrow();
        assertEquals("Brief", stored.getTitle());
        stored.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        announcementRepo.saveAndFlush(stored);
        read("/api/announcements", student).andExpect(jsonPath("$[?(@.title=='Brief')]").doesNotExist());
        read("/api/admin/announcements", admin).andExpect(jsonPath("$.items[?(@.title=='Brief')].expired").value(hasItem(true)));
    }

    @Autowired com.campushire.repository.AnnouncementRepository announcementRepo;

    @Test
    void announcementsAreValidatedAndEditableAndDeletable() throws Exception {
        Account admin = newAdmin();
        send(post("/api/admin/announcements"), admin, announcement(" ", "ALL")).andExpect(status().isBadRequest());
        send(post("/api/admin/announcements"), admin, announcement("<b>x</b>", "ALL")).andExpect(status().isBadRequest());
        send(post("/api/admin/announcements"), admin, announcement("Fine", "EVERYONE")).andExpect(status().isBadRequest());
        Map<String, Object> past = announcement("Late", "ALL");
        past.put("expiresAt", Instant.now().minus(1, ChronoUnit.HOURS).toString());
        send(post("/api/admin/announcements"), admin, past).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("expiresAt"));
        Map<String, Object> longBody = announcement("Long", "ALL");
        longBody.put("body", "x".repeat(4001));
        send(post("/api/admin/announcements"), admin, longBody).andExpect(status().isBadRequest());

        long id = body(send(post("/api/admin/announcements"), admin, announcement("Original", "ALL")).andExpect(status().isCreated())).get("id").asLong();
        send(put("/api/admin/announcements/" + id), admin, announcement("Edited", "ALL")).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Edited"));
        as(delete("/api/admin/announcements/" + id), admin).andExpect(status().isNoContent());
        as(delete("/api/admin/announcements/" + id), admin).andExpect(status().isNotFound());
        send(put("/api/admin/announcements/" + id), admin, announcement("Ghost", "ALL")).andExpect(status().isNotFound());
    }

    @Test
    void onlyTheOfficeCanWriteAnnouncements() throws Exception {
        Account student = newStudent("Asha Rao");
        Account recruiter = newRecruiter();
        for (Account who : List.of(student, recruiter)) {
            send(post("/api/admin/announcements"), who, announcement("Hack", "ALL")).andExpect(status().isForbidden());
            read("/api/admin/announcements", who).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/announcements")).andExpect(status().isUnauthorized());
    }

    // ================================================================ drives

    private Map<String, Object> drive(String title, int startInDays, int lengthDays, String status) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "Campus drive");
        m.put("startDate", LocalDate.now().plusDays(startInDays).toString());
        m.put("endDate", LocalDate.now().plusDays(startInDays + lengthDays).toString());
        m.put("status", status);
        return m;
    }

    @Test
    void drivesAreManagedAndValidated() throws Exception {
        Account admin = newAdmin();
        long id = body(send(post("/api/admin/drives"), admin, drive("Autumn drive", 5, 10, "PLANNED")).andExpect(status().isCreated())).get("id").asLong();
        send(put("/api/admin/drives/" + id), admin, drive("Autumn drive v2", 5, 12, "ONGOING")).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Autumn drive v2")).andExpect(jsonPath("$.status").value("ONGOING"));
        send(post("/api/admin/drives"), admin, drive("Backwards", 10, -3, "PLANNED")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("endDate"));
        send(post("/api/admin/drives"), admin, drive("<i>x</i>", 1, 1, "PLANNED")).andExpect(status().isBadRequest());
        send(post("/api/admin/drives"), admin, drive("Odd", 1, 1, "MAYBE")).andExpect(status().isBadRequest());
        send(put("/api/admin/drives/999999999"), admin, drive("Ghost", 1, 1, "PLANNED")).andExpect(status().isNotFound());
        read("/api/admin/drives", admin).andExpect(jsonPath("$[?(@.id==" + id + ")].title").value(hasItem("Autumn drive v2")));
        as(delete("/api/admin/drives/" + id), admin).andExpect(status().isNoContent());
        as(delete("/api/admin/drives/" + id), admin).andExpect(status().isNotFound());
    }

    @Test
    void jobsCanBeAttachedToADriveAndTheDriveShowsItsNumbers() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        long job = createPublishedJob(recruiter, "Backend Engineer");
        long other = createPublishedJob(recruiter, "Data Engineer");
        apply(newStudent("Asha Rao"), job);
        apply(newStudent("Wes Weak"), job);
        long drive = body(send(post("/api/admin/drives"), admin, drive("Autumn drive", 0, 20, "ONGOING")).andExpect(status().isCreated())).get("id").asLong();

        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of(job))).andExpect(status().isOk())
                .andExpect(jsonPath("$.jobs").value(1)).andExpect(jsonPath("$.applications").value(2)).andExpect(jsonPath("$.offersAccepted").value(0));
        read("/api/admin/drives/" + drive + "/jobs", admin).andExpect(jsonPath("$", contains((int) job)));
        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of(job, other))).andExpect(jsonPath("$.jobs").value(2));
        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of(other))).andExpect(jsonPath("$.jobs").value(1)).andExpect(jsonPath("$.applications").value(0));
        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of(999999999L))).andExpect(status().isNotFound());
        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of())).andExpect(jsonPath("$.jobs").value(0));

        // deleting a drive keeps its jobs
        send(put("/api/admin/drives/" + drive + "/jobs"), admin, Map.of("jobIds", List.of(job))).andExpect(status().isOk());
        as(delete("/api/admin/drives/" + drive), admin).andExpect(status().isNoContent());
        read("/api/recruiters/jobs/" + job, recruiter).andExpect(status().isOk());
    }

    @Test
    void everyoneSeesUpcomingDrivesButNotFinishedOrCancelledOnes() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Asha Rao");
        send(post("/api/admin/drives"), admin, drive("Soon", 3, 5, "PLANNED")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Running", -2, 5, "ONGOING")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Done", -20, 5, "COMPLETED")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Called off", 3, 5, "CANCELLED")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Long over", -20, 5, "ONGOING")).andExpect(status().isCreated());
        read("/api/drives/upcoming", student).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].title", hasItem("Soon"))).andExpect(jsonPath("$[*].title", hasItem("Running")))
                .andExpect(jsonPath("$[*].title", not(hasItem("Done")))).andExpect(jsonPath("$[*].title", not(hasItem("Called off"))))
                .andExpect(jsonPath("$[*].title", not(hasItem("Long over"))));
        send(post("/api/admin/drives"), student, drive("Hack", 1, 1, "PLANNED")).andExpect(status().isForbidden());
    }

    // ================================================================ resources

    private Map<String, Object> resource(String title, String url, String category) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "Practice problems.");
        m.put("url", url);
        m.put("category", category);
        return m;
    }

    @Test
    void resourcesAreManagedByTheOfficeAndReadByStudents() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Asha Rao");
        String tag = UUID.randomUUID().toString().substring(0, 8);
        long id = body(send(post("/api/admin/resources"), admin, resource("Aptitude pack " + tag, "https://prep.example.com/aptitude", "APTITUDE")).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/admin/resources"), admin, resource("Mock interviews " + tag, "https://prep.example.com/mock", "INTERVIEW")).andExpect(status().isCreated());
        read("/api/resources?q=" + tag, student).andExpect(jsonPath("$.items", hasSize(2)));
        read("/api/resources?q=" + tag + "&category=APTITUDE", student).andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].url").value("https://prep.example.com/aptitude"));
        read("/api/resources?category=NOPE", student).andExpect(status().isBadRequest());
        send(put("/api/admin/resources/" + id), admin, resource("Aptitude pack v2 " + tag, "https://prep.example.com/v2", "APTITUDE")).andExpect(status().isOk()).andExpect(jsonPath("$.url").value("https://prep.example.com/v2"));
        as(delete("/api/admin/resources/" + id), admin).andExpect(status().isNoContent());
        read("/api/resources?q=" + tag, student).andExpect(jsonPath("$.items", hasSize(1)));
    }

    @Test
    void aResourceLinkMustBeAWebAddress() throws Exception {
        Account admin = newAdmin();
        for (String bad : List.of("javascript:alert(1)", "data:text/html,x", "ftp://x.example", "//evil.example", "https://a b.example", "https://x.example/<script>", "")) {
            send(post("/api/admin/resources"), admin, resource("Bad", bad, "GENERAL")).andExpect(status().isBadRequest());
        }
        send(post("/api/admin/resources"), admin, resource("<b>x</b>", "https://ok.example", "GENERAL")).andExpect(status().isBadRequest());
        send(post("/api/admin/resources"), admin, resource("Ok", "https://ok.example", "MISC")).andExpect(status().isBadRequest());
        Account student = newStudent("Asha Rao");
        send(post("/api/admin/resources"), student, resource("Mine", "https://ok.example", "GENERAL")).andExpect(status().isForbidden());
    }

    // ================================================================ settings

    @Test
    void settingsStartAtTheirDefaultsAndOnlyKnownOnesCanBeChanged() throws Exception {
        Account admin = newAdmin();
        read("/api/admin/settings", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.key=='registration.students.open')].value").value(hasItem("true")))
                .andExpect(jsonPath("$[?(@.key=='applications.max_per_student')].type").value(hasItem("INT")))
                .andExpect(jsonPath("$[*].key", hasItem("site.banner")));
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("auth.max_failed_logins", "999"))).andExpect(status().isBadRequest()); // not one of ours
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("registration.students.open", "maybe"))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("applications.max_per_student", "-1"))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("applications.max_per_student", "abc"))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("applications.max_per_student", "101"))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("site.banner", "<script>alert(1)</script>"))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("institution.name", " "))).andExpect(status().isBadRequest());
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("site.banner", "x".repeat(301)))).andExpect(status().isBadRequest());
        // a bad value anywhere means nothing is saved
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("site.banner", "Maintenance tonight", "applications.max_per_student", "-5"))).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/settings")).andExpect(jsonPath("$.banner").value(""));
    }

    @Test
    void thePublicSettingsNeedNoLoginAndShowTheCurrentValues() throws Exception {
        Account admin = newAdmin();
        mvc.perform(get("/api/public/settings")).andExpect(status().isOk()).andExpect(jsonPath("$.studentRegistrationOpen").value(true));
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("site.banner", "Maintenance tonight at 10 pm", "institution.name", "Test Institute", "placement.season", "2026-27")))
                .andExpect(status().isOk());
        mvc.perform(get("/api/public/settings")).andExpect(jsonPath("$.banner").value("Maintenance tonight at 10 pm"))
                .andExpect(jsonPath("$.institutionName").value("Test Institute")).andExpect(jsonPath("$.season").value("2026-27"));
        // putting a value back to its default stores nothing
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("site.banner", ""))).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.key=='site.banner')].customised").value(hasItem(false)));
        assertTrue(audits.findAll().stream().anyMatch(a -> "SETTINGS_UPDATED".equals(a.getAction())));
    }

    @Test
    void closingRegistrationReallyStopsNewSignUps() throws Exception {
        Account admin = newAdmin();
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("registration.students.open", "false", "registration.recruiters.open", "false"))).andExpect(status().isOk());
        mvc.perform(get("/api/public/settings")).andExpect(jsonPath("$.studentRegistrationOpen").value(false)).andExpect(jsonPath("$.recruiterRegistrationOpen").value(false));

        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Late Student");
        reg.put("email", "late" + UUID.randomUUID().toString().substring(0, 6) + "@college.edu");
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "IT");
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isForbidden()).andExpect(jsonPath("$.message", containsString("closed")));

        Map<String, Object> rec = new LinkedHashMap<>();
        rec.put("fullName", "Late Recruiter");
        rec.put("companyName", "Late Corp");
        rec.put("designation", "HR");
        rec.put("email", "hr@latecorp" + UUID.randomUUID().toString().substring(0, 6) + ".com");
        rec.put("companyWebsite", "https://latecorp.com");
        rec.put("phone", "9123456780");
        rec.put("password", PW);
        rec.put("confirmPassword", PW);
        json(post("/api/auth/register/recruiter"), rec).andExpect(status().isForbidden());

        // existing accounts still log in, and opening it again works
        Account existing = newAdminLike();
        assertTrue(existing.cookie() != null);
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("registration.students.open", "true"))).andExpect(status().isOk());
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
    }

    private Account newAdminLike() throws Exception {
        return newAdmin();
    }

    @Test
    void theApplicationLimitIsEnforcedAndEndedApplicationsDoNotCount() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        Account student = newStudent("Asha Rao");
        long j1 = createPublishedJob(recruiter, "Job one");
        long j2 = createPublishedJob(recruiter, "Job two");
        long j3 = createPublishedJob(recruiter, "Job three");
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("applications.max_per_student", "2"))).andExpect(status().isOk());
        long a1 = apply(student, j1);
        apply(student, j2);
        send(post("/api/applications"), student, Map.of("jobId", j3)).andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("at most 2")));
        // withdrawing one frees a place
        send(patch("/api/applications/" + a1 + "/status"), student, Map.of("status", "WITHDRAWN")).andExpect(status().isOk());
        apply(student, j3);
        // zero means no limit
        send(put("/api/admin/settings"), admin, Map.of("values", Map.of("applications.max_per_student", "0"))).andExpect(status().isOk());
        long j4 = createPublishedJob(recruiter, "Job four");
        apply(student, j4);
    }

    @Test
    void onlyTheOfficeCanChangeSettings() throws Exception {
        Account student = newStudent("Asha Rao");
        send(put("/api/admin/settings"), student, Map.of("values", Map.of("site.banner", "Hacked"))).andExpect(status().isForbidden());
        read("/api/admin/settings", student).andExpect(status().isForbidden());
    }

    // ================================================================ analytics

    @Test
    void aCompanysFunnelAddsUpExactly() throws Exception {
        Account r = newRecruiter();
        long backend = createPublishedJob(r, "Backend Engineer");
        long data = createPublishedJob(r, "Data Engineer");
        Account s1 = newStudent("Sel Ected");
        Account s2 = newStudent("Inter Viewed");
        Account s3 = newStudent("Rej Ected");
        Account s4 = newStudent("Only Applied");
        long a1 = apply(s1, backend);
        long a2 = apply(s2, backend);
        long a3 = apply(s3, backend);
        apply(s4, data);
        move(r, a1, "SHORTLISTED");
        move(r, a1, "SELECTED");
        long offer = body(send(post("/api/recruiters/offers"), r, Map.of("applicationId", a1, "packageLpa", 8.5, "designation", "Engineer", "publish", true)).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/students/offers/" + offer + "/respond"), s1, Map.of("accept", true)).andExpect(status().isOk());
        move(r, a2, "SHORTLISTED");
        Instant start = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        send(post("/api/interviews"), r, Map.of("applicationId", a2, "roundType", "TECHNICAL", "scheduledStart", start.toString(), "scheduledEnd", start.plus(1, ChronoUnit.HOURS).toString(),
                "mode", "ONLINE", "meetingLink", "https://meet.example.com/x")).andExpect(status().isCreated());
        move(r, a3, "REJECTED");

        read("/api/recruiters/analytics", r).andExpect(status().isOk())
                .andExpect(jsonPath("$.applications").value(4)).andExpect(jsonPath("$.shortlisted").value(2))
                .andExpect(jsonPath("$.interviewsUpcoming").value(1)).andExpect(jsonPath("$.interviewsDone").value(0))
                .andExpect(jsonPath("$.offersOpen").value(0)).andExpect(jsonPath("$.offersAccepted").value(1)).andExpect(jsonPath("$.hires").value(1))
                .andExpect(jsonPath("$.shortlistRate").value(50.0)).andExpect(jsonPath("$.offerAcceptRate").value(100.0))
                .andExpect(jsonPath("$.packages.count").value(1)).andExpect(jsonPath("$.packages.average").value(8.5)).andExpect(jsonPath("$.packages.highest").value(8.5))
                .andExpect(jsonPath("$.funnel[*].label", contains("Applied", "Shortlisted", "Interviewed", "Selected", "Joined")))
                .andExpect(jsonPath("$.funnel[*].count", contains(4, 2, 1, 1, 1)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Backend Engineer')].applications").value(hasItem(3)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Backend Engineer')].shortlisted").value(hasItem(2)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Backend Engineer')].selected").value(hasItem(1)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Backend Engineer')].hires").value(hasItem(1)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Data Engineer')].applications").value(hasItem(1)))
                .andExpect(jsonPath("$.byJob[?(@.title=='Data Engineer')].hires").value(hasItem(0)))
                .andExpect(jsonPath("$.offersByStatus[?(@.name=='ACCEPTED')].value").value(hasItem(1)))
                .andExpect(jsonPath("$.weekly", hasSize(8)));
        long weeklyTotal = body(read("/api/recruiters/analytics", r)).get("weekly").findValues("value").stream().mapToLong(JsonNode::asLong).sum();
        assertEquals(4, weeklyTotal);
    }

    @Test
    void aBrandNewCompanyHasAllZerosNotErrors() throws Exception {
        Account r = newRecruiter();
        read("/api/recruiters/analytics", r).andExpect(status().isOk()).andExpect(jsonPath("$.applications").value(0)).andExpect(jsonPath("$.shortlistRate").value(0.0))
                .andExpect(jsonPath("$.packages.count").value(0)).andExpect(jsonPath("$.byJob", empty())).andExpect(jsonPath("$.funnel", hasSize(5)));
    }

    @Test
    void companyAnalyticsAreOnlyForRecruitersAndOnlyAboutTheirOwnCompany() throws Exception {
        Account r = newRecruiter();
        Account rival = newRecruiter();
        apply(newStudent("Asha Rao"), createPublishedJob(r, "Backend Engineer"));
        read("/api/recruiters/analytics", rival).andExpect(jsonPath("$.applications").value(0));
        read("/api/recruiters/analytics", newStudent("Other")).andExpect(status().isForbidden());
        read("/api/recruiters/analytics", newAdmin()).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/analytics")).andExpect(status().isUnauthorized());
    }

    @Test
    void theOfficesAnalyticsMoveWhenThingsHappenAndAreWellFormed() throws Exception {
        Account admin = newAdmin();
        JsonNode before = body(read("/api/admin/analytics", admin).andExpect(status().isOk()));
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao", "Computer Science", 8.0, 0, List.of("Java"), true);
        long app = apply(s, createPublishedJob(r, "Backend Engineer"));
        move(r, app, "SHORTLISTED");
        move(r, app, "SELECTED");
        long offer = body(send(post("/api/recruiters/offers"), r, Map.of("applicationId", app, "packageLpa", 12, "designation", "Engineer", "publish", true)).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/students/offers/" + offer + "/respond"), s, Map.of("accept", true)).andExpect(status().isOk());

        JsonNode after = body(read("/api/admin/analytics", admin));
        assertEquals(before.get("students").asLong() + 1, after.get("students").asLong());
        assertEquals(before.get("placedStudents").asLong() + 1, after.get("placedStudents").asLong());
        assertEquals(before.get("applications").asLong() + 1, after.get("applications").asLong());
        assertEquals(before.get("offersAccepted").asLong() + 1, after.get("offersAccepted").asLong());
        assertEquals(before.get("jobsPublished").asLong() + 1, after.get("jobsPublished").asLong());
        double rate = after.get("placementRate").asDouble();
        assertTrue(rate >= 0 && rate <= 100, "rate " + rate);
        assertEquals(6, after.get("trend").size());
        assertTrue(after.get("trend").get(5).get("applications").asLong() >= 1);
        assertTrue(after.get("trend").get(5).get("placements").asLong() >= 1);
        assertTrue(after.get("packages").get("count").asLong() >= 1);
        assertTrue(after.get("packages").get("highest").asDouble() >= after.get("packages").get("lowest").asDouble());
        assertTrue(after.get("packages").get("median").asDouble() >= after.get("packages").get("lowest").asDouble());
        assertTrue(after.get("packages").get("median").asDouble() <= after.get("packages").get("highest").asDouble());
        read("/api/admin/analytics", admin).andExpect(jsonPath("$.applicationsByStatus[*].name", hasItem("OFFER_ACCEPTED")))
                .andExpect(jsonPath("$.applicationsByStatus[*].name", hasItem("APPLIED"))).andExpect(jsonPath("$.offersByStatus[*].name", hasItem("EXPIRED")))
                .andExpect(jsonPath("$.byDepartment[?(@.department=='Computer Science')].placed").value(hasItem(greaterThanOrEqualTo(1))));
    }

    @Test
    void onlyTheOfficeSeesInstitutionAnalytics() throws Exception {
        read("/api/admin/analytics", newStudent("Asha Rao")).andExpect(status().isForbidden());
        read("/api/admin/analytics", newRecruiter()).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/analytics")).andExpect(status().isUnauthorized());
    }

    @Test
    void theStudentSummaryCountsInterviewsAndOffers() throws Exception {
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        read("/api/students/jobs/summary", s).andExpect(jsonPath("$.interviewsUpcoming").value(0)).andExpect(jsonPath("$.offersOpen").value(0)).andExpect(jsonPath("$.offersAccepted").value(0));
        long app = apply(s, createPublishedJob(r, "Backend Engineer"));
        move(r, app, "SHORTLISTED");
        Instant start = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        send(post("/api/interviews"), r, Map.of("applicationId", app, "roundType", "HR", "scheduledStart", start.toString(), "scheduledEnd", start.plus(1, ChronoUnit.HOURS).toString(),
                "mode", "ONLINE", "meetingLink", "https://meet.example.com/x")).andExpect(status().isCreated());
        read("/api/students/jobs/summary", s).andExpect(jsonPath("$.interviewsUpcoming").value(1)); // scheduling moved the application on from "shortlisted"
        move(r, app, "SELECTED");
        send(post("/api/recruiters/offers"), r, Map.of("applicationId", app, "packageLpa", 7, "designation", "Engineer", "publish", true)).andExpect(status().isCreated());
        read("/api/students/jobs/summary", s).andExpect(jsonPath("$.offersOpen").value(1));
    }

    // ================================================================ reports

    @Test
    void everyReportDownloadsInEveryFormat() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        long app = apply(s, createPublishedJob(r, "Backend Engineer"));
        move(r, app, "SHORTLISTED");
        move(r, app, "SELECTED");
        long offer = body(send(post("/api/recruiters/offers"), r, Map.of("applicationId", app, "packageLpa", 9, "designation", "Engineer", "publish", true)).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/students/offers/" + offer + "/respond"), s, Map.of("accept", true)).andExpect(status().isOk());

        read("/api/admin/reports", admin).andExpect(jsonPath("$", hasSize(7))).andExpect(jsonPath("$[*].key", hasItem("placed-students")));
        for (String type : List.of("students", "placed-students", "department-summary", "companies", "jobs", "applications", "offers")) {
            mvc.perform(get("/api/admin/reports/" + type).param("format", "xlsx").cookie(admin.cookie())).andExpect(status().isOk())
                    .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .andExpect(header().string("Content-Disposition", containsString("campushire-" + type + "-")))
                    .andExpect(header().string("Content-Disposition", containsString(".xlsx")))
                    .andExpect(header().string("Cache-Control", containsString("no-store"))).andExpect(header().string("X-Content-Type-Options", "nosniff"));
            mvc.perform(get("/api/admin/reports/" + type).param("format", "csv").cookie(admin.cookie())).andExpect(status().isOk())
                    .andExpect(header().string("Content-Type", containsString("text/csv"))).andExpect(header().string("Content-Disposition", containsString(".csv")));
            mvc.perform(get("/api/admin/reports/" + type).param("format", "pdf").cookie(admin.cookie())).andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_PDF)).andExpect(content().string(containsString("%PDF-1.4")));
        }
    }

    @Test
    void theExcelFileIsARealWorkbookWithTheRightContent() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao", "Mechanical Engineering", 7.5, 0, List.of("Java"), true);
        long app = apply(s, createPublishedJob(r, "Backend Engineer"));
        move(r, app, "SHORTLISTED");
        move(r, app, "SELECTED");
        long offer = body(send(post("/api/recruiters/offers"), r, Map.of("applicationId", app, "packageLpa", 9.5, "designation", "Engineer", "publish", true)).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/students/offers/" + offer + "/respond"), s, Map.of("accept", true)).andExpect(status().isOk());

        byte[] data = mvc.perform(get("/api/admin/reports/placed-students").param("format", "xlsx").param("department", "Mechanical Engineering").cookie(admin.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertEquals('P', data[0]);
        assertEquals('K', data[1]); // a zip file
        java.util.Map<String, String> parts = new java.util.HashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(data))) {
            java.util.zip.ZipEntry e;
            while ((e = zip.getNextEntry()) != null) {
                parts.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        assertTrue(parts.keySet().containsAll(List.of("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml")));
        String sheet = parts.get("xl/worksheets/sheet1.xml");
        assertTrue(sheet.contains("Asha Rao"));
        assertTrue(sheet.contains("<v>9.50</v>") || sheet.contains("<v>9.5</v>"), "the package is stored as a number");
        assertTrue(sheet.contains("Corp "));
        assertFalse(sheet.contains("<f>"), "no formulas");

        // the department filter really filters
        String other = new String(mvc.perform(get("/api/admin/reports/placed-students").param("format", "csv").param("department", "No Such Department").cookie(admin.cookie()))
                .andReturn().getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        assertFalse(other.contains("Asha Rao"));
        assertTrue(other.startsWith("﻿Name,Department,Company,Job,Position,Package (LPA),Joining date"));
    }

    @Test
    void theStudentReportCanBeFilteredAndHasOneRowPerStudent() throws Exception {
        Account admin = newAdmin();
        String dept = "Dept" + UUID.randomUUID().toString().substring(0, 8);
        newStudent("Alice A", dept, 9.0, 0, List.of(), true);
        newStudent("Bob B", dept, 6.5, 2, List.of(), false);
        newStudent("Carol C", "Another" + dept, 7.0, 0, List.of(), true);
        String csv = new String(mvc.perform(get("/api/admin/reports/students").param("format", "csv").param("department", dept).cookie(admin.cookie()))
                .andReturn().getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        String[] lines = csv.split("\r\n");
        assertEquals(3, lines.length, csv);
        assertTrue(lines[1].startsWith("Alice A,"));
        assertTrue(lines[2].startsWith("Bob B,"));
        assertTrue(lines[1].contains("VERIFIED") && lines[2].contains("UNVERIFIED"));
        String forYear = new String(mvc.perform(get("/api/admin/reports/students").param("format", "csv").param("department", dept).param("graduationYear", "1999").cookie(admin.cookie()))
                .andReturn().getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        assertEquals(1, forYear.split("\r\n").length); // header only
    }

    @Test
    void reportsRejectBadRequestsAndOutsiders() throws Exception {
        Account admin = newAdmin();
        mvc.perform(get("/api/admin/reports/secrets").param("format", "csv").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/reports/students").param("format", "docx").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/reports/students").param("format", "../../etc/passwd").cookie(admin.cookie())).andExpect(status().isBadRequest());
        for (Account who : List.of(newStudent("Asha Rao"), newRecruiter())) {
            mvc.perform(get("/api/admin/reports/students").param("format", "csv").cookie(who.cookie())).andExpect(status().isForbidden());
            read("/api/admin/reports", who).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/reports/students").param("format", "csv")).andExpect(status().isUnauthorized());
    }

    @Test
    void everyExportIsWrittenToTheAuditLog() throws Exception {
        Account admin = newAdmin();
        long before = audits.findAll().stream().filter(a -> "REPORT_EXPORTED".equals(a.getAction())).count();
        mvc.perform(get("/api/admin/reports/students").param("format", "csv").cookie(admin.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/admin/reports/jobs").param("format", "pdf").cookie(admin.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/admin/reports/students").param("format", "docx").cookie(admin.cookie())).andExpect(status().isBadRequest()); // refused: not logged as an export
        assertEquals(before + 2, audits.findAll().stream().filter(a -> "REPORT_EXPORTED".equals(a.getAction())).count());
    }

    // ================================================================ calendar

    @Test
    void theCalendarShowsDrivesInterviewsAndDeadlinesInOnePlace() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        long job = createPublishedJob(r, "Backend Engineer");
        long app = apply(s, job);
        move(r, app, "SHORTLISTED");
        Instant start = Instant.now().plus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        send(post("/api/interviews"), r, Map.of("applicationId", app, "roundType", "TECHNICAL", "scheduledStart", start.toString(), "scheduledEnd", start.plus(1, ChronoUnit.HOURS).toString(),
                "mode", "ONLINE", "meetingLink", "https://meet.example.com/x")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Calendar drive", 2, 3, "PLANNED")).andExpect(status().isCreated());

        String from = LocalDate.now().toString();
        String to = LocalDate.now().plusDays(60).toString();
        mvc.perform(get("/api/admin/calendar").param("from", from).param("to", to).cookie(admin.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type=='DRIVE' && @.title=='Calendar drive')]").exists())
                .andExpect(jsonPath("$[?(@.type=='INTERVIEW')].title").value(hasItem("Technical interview: Asha Rao")))
                .andExpect(jsonPath("$[?(@.type=='JOB_DEADLINE')].title").value(hasItem("Applications close: Backend Engineer")));
        List<String> starts = new java.util.ArrayList<>();
        mapper.readTree(mvc.perform(get("/api/admin/calendar").param("from", from).param("to", to).cookie(admin.cookie())).andReturn().getResponse().getContentAsString())
                .forEach(n -> starts.add(n.get("start").asText()));
        List<String> sorted = new java.util.ArrayList<>(starts);
        java.util.Collections.sort(sorted);
        assertEquals(sorted, starts, "events are in time order");
    }

    @Test
    void theCalendarRefusesBadRanges() throws Exception {
        Account admin = newAdmin();
        mvc.perform(get("/api/admin/calendar").param("from", "2026-11-10").param("to", "2026-11-01").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/calendar").param("from", "2026-01-01").param("to", "2027-06-01").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/calendar").param("from", "yesterday").param("to", "tomorrow").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/calendar").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/calendar").param("from", "2026-11-01").param("to", "2026-12-01").cookie(newStudent("Asha Rao").cookie())).andExpect(status().isForbidden());
    }

    // ================================================================ audit log

    @Test
    void theAuditLogListsWhoDidWhatAndCanBeFiltered() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        send(post("/api/admin/announcements"), admin, announcement("Audit me", "ALL")).andExpect(status().isCreated());
        send(post("/api/admin/drives"), admin, drive("Audit drive", 1, 1, "PLANNED")).andExpect(status().isCreated());
        long app = apply(newStudent("Asha Rao"), createPublishedJob(r, "Backend Engineer"));
        move(r, app, "SHORTLISTED");

        read("/api/admin/audit?action=ANNOUNCEMENT_CREATED&size=5", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].action").value("ANNOUNCEMENT_CREATED")).andExpect(jsonPath("$.items[0].actorEmail").value(admin.email()))
                .andExpect(jsonPath("$.items[0].actorName").value("Test Officer")).andExpect(jsonPath("$.items[0].actorRole").value("ADMIN"));
        read("/api/admin/audit?action=DRIVE_CREATED&entityType=DRIVE", admin).andExpect(jsonPath("$.items[0].entityType").value("DRIVE"));
        read("/api/admin/audit?entityType=NOTHING", admin).andExpect(jsonPath("$.totalElements").value(0));
        read("/api/admin/audit?actor=" + r.email().substring(0, 12).toLowerCase(), admin).andExpect(jsonPath("$.items[*].actorEmail", hasItem(r.email())));
        read("/api/admin/audit/actions", admin).andExpect(jsonPath("$", hasItem("ANNOUNCEMENT_CREATED"))).andExpect(jsonPath("$", hasItem("APPLICATION_SHORTLISTED")));
        String today = LocalDate.now(java.time.ZoneOffset.UTC).toString();
        read("/api/admin/audit?from=" + today + "&to=" + today + "&action=DRIVE_CREATED", admin).andExpect(jsonPath("$.totalElements", greaterThanOrEqualTo(1)));
        read("/api/admin/audit?to=2000-01-01", admin).andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void theAuditLogPagesNewestFirstAndRejectsBadDates() throws Exception {
        Account admin = newAdmin();
        for (int i = 0; i < 3; i++) {
            send(post("/api/admin/announcements"), admin, announcement("Spam " + i, "ALL")).andExpect(status().isCreated());
        }
        JsonNode page = body(read("/api/admin/audit?action=ANNOUNCEMENT_CREATED&size=2", admin));
        assertEquals(2, page.get("items").size());
        assertTrue(page.get("items").get(0).get("id").asLong() > page.get("items").get(1).get("id").asLong(), "newest first");
        assertTrue(page.get("totalPages").asInt() >= 2);
        read("/api/admin/audit?size=1000", admin).andExpect(jsonPath("$.size").value(100)); // capped
        read("/api/admin/audit?from=not-a-date", admin).andExpect(status().isBadRequest());
        read("/api/admin/audit?action=" + "x".repeat(500), admin).andExpect(jsonPath("$.totalElements").value(0));
        read("/api/admin/audit?actor=%25", admin).andExpect(status().isOk()); // a wildcard is not a wildcard
    }

    @Test
    void onlyTheOfficeReadsTheAuditLog() throws Exception {
        for (Account who : List.of(newStudent("Asha Rao"), newRecruiter())) {
            read("/api/admin/audit", who).andExpect(status().isForbidden());
            read("/api/admin/audit/actions", who).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/audit")).andExpect(status().isUnauthorized());
    }

    // ================================================================ all applications

    @Test
    void theOfficeSeesEveryApplicationAcrossCompanies() throws Exception {
        Account admin = newAdmin();
        Account r1 = newRecruiter();
        Account r2 = newRecruiter();
        String tag = UUID.randomUUID().toString().substring(0, 8);
        long a1 = apply(newStudent("Alpha " + tag), createPublishedJob(r1, "Job A " + tag));
        apply(newStudent("Beta " + tag), createPublishedJob(r2, "Job B " + tag));
        move(r1, a1, "SHORTLISTED");
        read("/api/admin/applications?q=" + tag, admin).andExpect(status().isOk()).andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[*].jobTitle", hasItem("Job A " + tag))).andExpect(jsonPath("$.items[*].jobTitle", hasItem("Job B " + tag)));
        read("/api/admin/applications?q=" + tag + "&status=SHORTLISTED", admin).andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].studentName").value("Alpha " + tag));
        read("/api/admin/applications?q=" + tag + "&size=1&page=1", admin).andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.totalPages").value(2));
        read("/api/admin/applications?status=BOGUS", admin).andExpect(status().isBadRequest());
        read("/api/admin/applications?q=%25", admin).andExpect(status().isOk());
        read("/api/admin/applications", newStudent("Asha Rao")).andExpect(status().isForbidden());
        read("/api/admin/applications", r1).andExpect(status().isForbidden());
    }

    // ================================================================ candidate search

    @Test
    void aCompanyCanSearchVerifiedStudentsWithoutSeeingContactDetails() throws Exception {
        Account r = newRecruiter();
        String dept = "Dept" + UUID.randomUUID().toString().substring(0, 8);
        Account strong = newStudent("Strong Candidate", dept, 9.2, 0, List.of("Java", "SQL", "Docker"), true);
        newStudent("Middle Candidate", dept, 7.5, 1, List.of("Java"), true);
        newStudent("Unverified Person", dept, 9.9, 0, List.of("Java", "SQL"), false);
        String body = read("/api/recruiters/candidates?department=" + dept, r).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.items[0].name").value("Strong Candidate")) // best CGPA first
                .andExpect(jsonPath("$.items[0].skills", contains("Docker", "Java", "SQL")))
                .andExpect(jsonPath("$.items[0].summary").value("Keen to learn and ship."))
                .andReturn().getResponse().getContentAsString();
        assertFalse(body.contains(strong.email()), "no email");
        assertFalse(body.contains("9876543210"), "no phone");
        assertFalse(body.contains("Unverified Person"), "unverified students are not listed");
        assertFalse(body.toLowerCase().contains("resume"), "no resume");
    }

    @Test
    void searchFiltersCombineAndSkillsMustAllMatch() throws Exception {
        Account r = newRecruiter();
        String dept = "Dept" + UUID.randomUUID().toString().substring(0, 8);
        String d = dept;
        newStudent("Java Sql", dept, 8.0, 0, List.of("Java", "SQL"), true);
        newStudent("Java Only", dept, 8.5, 0, List.of("Java"), true);
        newStudent("Low Cgpa", dept, 6.0, 0, List.of("Java", "SQL"), true);
        newStudent("Backlogger", dept, 8.1, 3, List.of("Java", "SQL"), true);
        read("/api/recruiters/candidates?department=" + d + "&skills=Java,SQL", r).andExpect(jsonPath("$.items[*].name", hasItem("Java Sql"))).andExpect(jsonPath("$.items[*].name", not(hasItem("Java Only"))));
        read("/api/recruiters/candidates?department=" + d + "&skills=java,sql&minCgpa=7", r).andExpect(jsonPath("$.items[*].name", contains("Backlogger", "Java Sql"))); // case-insensitive skills
        read("/api/recruiters/candidates?department=" + d + "&skills=Java,SQL&minCgpa=7&maxBacklogs=0", r).andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].name").value("Java Sql"));
        read("/api/recruiters/candidates?department=" + d + "&q=low", r).andExpect(jsonPath("$.items", hasSize(1)));
        read("/api/recruiters/candidates?department=" + d + "&graduationYear=2026&size=2&page=1", r).andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.totalElements").value(4));
        read("/api/recruiters/candidates?department=" + d + "&graduationYear=1999", r).andExpect(jsonPath("$.items", empty()));
        read("/api/recruiters/candidates?department=" + d + "&skills=Cobol", r).andExpect(jsonPath("$.items", empty()));
        read("/api/recruiters/candidates?q=%25", r).andExpect(status().isOk());
    }

    @Test
    void aStudentWhoOptsOutOrIsPlacedOrSuspendedCannotBeFound() throws Exception {
        Account r = newRecruiter();
        String dept = "Dept" + UUID.randomUUID().toString().substring(0, 8);
        String d = dept;
        Account hidden = newStudent("Hidden One", dept, 8.0, 0, List.of("Java"), true);
        Account placed = newStudent("Placed One", dept, 8.0, 0, List.of("Java"), true);
        Account suspended = newStudent("Suspended One", dept, 8.0, 0, List.of("Java"), true);
        Account visible = newStudent("Visible One", dept, 8.0, 0, List.of("Java"), true);
        long hiddenId = profileId(hidden);

        read("/api/students/visibility", hidden).andExpect(jsonPath("$.searchable").value(true));
        send(put("/api/students/visibility"), hidden, Map.of("searchable", false)).andExpect(status().isOk()).andExpect(jsonPath("$.searchable").value(false));
        studentProfiles.findByUserId(placed.userId()).orElseThrow().setPlacementStatus("PLACED");
        User s = users.findById(suspended.userId()).orElseThrow();
        s.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(s);
        studentProfiles.flush();

        read("/api/recruiters/candidates?department=" + d, r).andExpect(jsonPath("$.items[*].name", contains("Visible One")));
        read("/api/recruiters/candidates/" + hiddenId, r).andExpect(status().isNotFound()); // not found, not "opted out"
        send(post("/api/recruiters/candidates/" + hiddenId + "/invite"), r, Map.of("jobId", 1)).andExpect(status().isNotFound());
        // switching it back on makes them findable again
        send(put("/api/students/visibility"), hidden, Map.of("searchable", true)).andExpect(status().isOk());
        read("/api/recruiters/candidates?department=" + d, r).andExpect(jsonPath("$.items[*].name", hasItem("Hidden One")));
        assertNotNull(visible);
    }

    private static void assertNotNull(Object o) {
        assertTrue(o != null);
    }

    @Test
    void aCandidateProfileShowsWhatMattersAndEveryViewIsAudited() throws Exception {
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao", "Information Technology", 8.8, 0, List.of("Java", "SQL"), true);
        long before = audits.findAll().stream().filter(a -> "CANDIDATE_VIEWED".equals(a.getAction())).count();
        String body = read("/api/recruiters/candidates/" + profileId(s), r).andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Asha Rao")).andExpect(jsonPath("$.cgpa").value(8.8)).andExpect(jsonPath("$.skills", contains("Java", "SQL")))
                .andExpect(jsonPath("$.collegeName").value("Test College")).andReturn().getResponse().getContentAsString();
        assertFalse(body.contains(s.email()));
        assertFalse(body.contains("9876543210"));
        assertEquals(before + 1, audits.findAll().stream().filter(a -> "CANDIDATE_VIEWED".equals(a.getAction())).count());
        read("/api/recruiters/candidates/999999999", r).andExpect(status().isNotFound());
    }

    @Test
    void aCompanyCanInviteAStudentToOneOfItsOpenJobsOnce() throws Exception {
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        long job = createPublishedJob(r, "Backend Engineer");
        long pid = profileId(s);
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", job, "message", "We loved your project work.")).andExpect(status().isNoContent());
        assertEquals(1, notificationCount(s, "JOB_INVITATION"));
        read("/api/notifications", s).andExpect(jsonPath("$.items[?(@.type=='JOB_INVITATION')].link").value(hasItem("/student/jobs")));
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(s.email()) && "JOB_INVITATION".equals(e.getTemplate())
                && e.getBody() != null && e.getBody().contains("We loved your project work.") && e.getBody().contains("Backend Engineer")));
        assertTrue(audits.findAll().stream().anyMatch(a -> "CANDIDATE_INVITED".equals(a.getAction())));
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", job)).andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("already invited")));
        assertEquals(1, notificationCount(s, "JOB_INVITATION"));
    }

    @Test
    void anInvitationHasToMakeSense() throws Exception {
        Account r = newRecruiter();
        Account rival = newRecruiter();
        Account s = newStudent("Asha Rao");
        long pid = profileId(s);
        long mine = createPublishedJob(r, "Backend Engineer");
        long theirs = createPublishedJob(rival, "Rival Job");
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", theirs)).andExpect(status().isNotFound()); // someone else's job
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", 999999999L)).andExpect(status().isNotFound());
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of()).andExpect(status().isBadRequest());
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", mine, "message", "<script>x</script>")).andExpect(status().isBadRequest());
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", mine, "message", "x".repeat(501))).andExpect(status().isBadRequest());

        apply(s, mine);
        send(post("/api/recruiters/candidates/" + pid + "/invite"), r, Map.of("jobId", mine)).andExpect(status().isConflict()); // already applied
        send(patch("/api/recruiters/jobs/" + mine + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        Account s2 = newStudent("Second Student");
        send(post("/api/recruiters/candidates/" + profileId(s2) + "/invite"), r, Map.of("jobId", mine)).andExpect(status().isConflict()); // closed job
        assertEquals(0, notificationCount(s2, "JOB_INVITATION"));
    }

    @Test
    void aCompanyThatIsNotApprovedYetCannotSearchOrInvite() throws Exception {
        Account pending = newRecruiter(false);
        Account s = newStudent("Asha Rao");
        read("/api/recruiters/candidates", pending).andExpect(status().isForbidden());
        read("/api/recruiters/candidates/" + profileId(s), pending).andExpect(status().isForbidden());
        send(post("/api/recruiters/candidates/" + profileId(s) + "/invite"), pending, Map.of("jobId", 1)).andExpect(status().isForbidden());
    }

    @Test
    void candidateSearchIsOnlyForRecruitersAndTheSwitchOnlyForStudents() throws Exception {
        Account s = newStudent("Asha Rao");
        read("/api/recruiters/candidates", s).andExpect(status().isForbidden());
        read("/api/recruiters/candidates", newAdmin()).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/candidates")).andExpect(status().isUnauthorized());
        read("/api/students/visibility", newRecruiter()).andExpect(status().isForbidden());
        send(put("/api/students/visibility"), newAdmin(), Map.of("searchable", false)).andExpect(status().isForbidden());
        send(put("/api/students/visibility"), s, Map.of()).andExpect(status().isBadRequest());
        mvc.perform(put("/api/students/visibility").cookie(s.cookie()).contentType(MediaType.APPLICATION_JSON).content("{\"searchable\":false}")).andExpect(status().isForbidden()); // CSRF
        assertTrue(studentProfiles.findByUserId(s.userId()).orElseThrow().isSearchable());
    }
}
