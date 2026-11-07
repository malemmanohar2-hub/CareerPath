package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.contains;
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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.OfferStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.OfferRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.OfferService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.time.LocalDate;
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

/** Phase 8: offers (draft, publish, accept, decline, withdraw, expire) and who is allowed to see and do what. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class OffersIntegrationTest {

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
    @Autowired OfferRepository offerRepo;
    @Autowired OfferService offerService;
    @Autowired EmailLogRepository emailLogs;
    @Autowired AuditLogRepository audits;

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

    private void move(Account recruiter, long appId, String status) throws Exception {
        send(patch("/api/applications/" + appId + "/status"), recruiter, Map.of("status", status)).andExpect(status().isOk());
    }

    /** A recruiter, a student and an application that has reached SELECTED, so an offer can be made. */
    private record Setup(Account recruiter, Account student, long appId) {}

    private Setup selected() throws Exception {
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        long appId = apply(s, createPublishedJob(r, "Backend Engineer"));
        move(r, appId, "SHORTLISTED");
        move(r, appId, "SELECTED");
        return new Setup(r, s, appId);
    }

    private Map<String, Object> offer(long appId, boolean publish) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("applicationId", appId);
        m.put("packageLpa", 8.5);
        m.put("designation", "Software Engineer");
        m.put("joiningDate", LocalDate.now().plusMonths(2).toString());
        m.put("location", "Hyderabad");
        m.put("terms", "Probation of six months.\nRelocation support available.");
        m.put("validUntil", Instant.now().plus(7, ChronoUnit.DAYS).toString());
        m.put("publish", publish);
        return m;
    }

    private long makeOffer(Setup x, boolean publish) throws Exception {
        return mapper.readTree(send(post("/api/recruiters/offers"), x.recruiter(), offer(x.appId(), publish)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private long countNotifications(Account who, String type) throws Exception {
        String body = mvc.perform(get("/api/notifications").param("size", "50").cookie(who.cookie())).andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("items").findValues("type").stream().filter(n -> type.equals(n.asText())).count();
    }

    // ---------------------------------------------------------------- creating

    @Test
    void aRecruiterCreatesADraftThatTheStudentCannotSeeYet() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        mvc.perform(get("/api/recruiters/offers").cookie(x.recruiter().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].id").value(id))
                .andExpect(jsonPath("$.items[0].status").value("DRAFT"))
                .andExpect(jsonPath("$.items[0].studentName").value("Asha Rao"))
                .andExpect(jsonPath("$.items[0].packageLpa").value(8.5))
                .andExpect(jsonPath("$.items[0].jobTitle").value("Backend Engineer"))
                .andExpect(jsonPath("$.items[0].allowedActions", contains("PUBLISH", "EDIT", "WITHDRAW")));
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie())).andExpect(jsonPath("$", empty()));
        assertEquals(0, countNotifications(x.student(), "OFFER_RECEIVED"));
        assertTrue(audits.findAll().stream().anyMatch(a -> "OFFER_CREATED".equals(a.getAction())));
    }

    @Test
    void publishingStraightAwayTellsTheStudentEverywhere() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].status").value("PUBLISHED"))
                .andExpect(jsonPath("$[0].companyName", containsString("Corp")))
                .andExpect(jsonPath("$[0].designation").value("Software Engineer"))
                .andExpect(jsonPath("$[0].terms", containsString("Probation")))
                .andExpect(jsonPath("$[0].allowedActions", contains("ACCEPT", "DECLINE")))
                .andExpect(jsonPath("$[0].studentEmail").doesNotExist()); // a student never gets the address field filled
        assertEquals(1, countNotifications(x.student(), "OFFER_RECEIVED"));
        mvc.perform(get("/api/notifications").cookie(x.student().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='OFFER_RECEIVED')].link").value(hasItem("/student/offers")));
        // the email text is kept only until it is delivered, so it can be retried
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(x.student().email()) && e.getTemplate().equals("OFFER_RECEIVED")
                && e.getBody() != null && e.getBody().contains("Package: 8.5 LPA") && "/student/offers".equals(e.getLink())));
    }

    @Test
    void anOfferNeedsASelectedCandidateOfTheRecruitersOwnCompany() throws Exception {
        Account r = newRecruiter();
        Account s = newStudent("Asha Rao");
        long appId = apply(s, createPublishedJob(r, "Backend Engineer"));
        send(post("/api/recruiters/offers"), r, offer(appId, false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("selected")));        // still only APPLIED
        move(r, appId, "SHORTLISTED");
        send(post("/api/recruiters/offers"), r, offer(appId, false)).andExpect(status().isConflict()); // shortlisted is not enough

        send(post("/api/recruiters/offers"), r, offer(999999999L, false)).andExpect(status().isNotFound());
        move(r, appId, "SELECTED");
        Account rival = newRecruiter();
        send(post("/api/recruiters/offers"), rival, offer(appId, false)).andExpect(status().isNotFound());
        send(post("/api/recruiters/offers"), s, offer(appId, false)).andExpect(status().isForbidden());
        send(post("/api/recruiters/offers"), newAdmin(), offer(appId, false)).andExpect(status().isForbidden());
        send(post("/api/recruiters/offers"), r, offer(appId, false)).andExpect(status().isCreated());
    }

    @Test
    void thereCanBeOnlyOneOfferPerApplication() throws Exception {
        Setup x = selected();
        makeOffer(x, false);
        send(post("/api/recruiters/offers"), x.recruiter(), offer(x.appId(), false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("already has an offer")));
    }

    @Test
    void offerDetailsAreValidated() throws Exception {
        Setup x = selected();
        String url = "/api/recruiters/offers";
        Map<String, Object> m = offer(x.appId(), false);
        m.put("packageLpa", 0);
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m.put("packageLpa", -3);
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m.put("packageLpa", 501);
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m.put("packageLpa", null);
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m = offer(x.appId(), false);
        m.put("designation", "  ");
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m = offer(x.appId(), false);
        m.put("designation", "<b>Boss</b>");
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m = offer(x.appId(), false);
        m.put("terms", "<script>alert(1)</script>");
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m = offer(x.appId(), false);
        m.put("terms", "x".repeat(4001));
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        m = offer(x.appId(), false);
        m.put("joiningDate", LocalDate.now().minusDays(1).toString());
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("joiningDate"));
        m = offer(x.appId(), false);
        m.put("validUntil", Instant.now().minus(1, ChronoUnit.HOURS).toString());
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("validUntil"));
        m = offer(x.appId(), false);
        m.remove("applicationId");
        send(post(url), x.recruiter(), m).andExpect(status().isBadRequest());
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(0))); // nothing was saved

        // the optional fields really are optional
        Map<String, Object> minimal = new LinkedHashMap<>();
        minimal.put("applicationId", x.appId());
        minimal.put("packageLpa", 6);
        minimal.put("designation", "Analyst");
        send(post(url), x.recruiter(), minimal).andExpect(status().isCreated()).andExpect(jsonPath("$.validUntil").doesNotExist());
    }

    @Test
    void stateChangingCallsNeedTheCsrfToken() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        mvc.perform(post("/api/recruiters/offers").cookie(x.recruiter().cookie()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/recruiters/offers/" + id + "/withdraw").cookie(x.recruiter().cookie())).andExpect(status().isForbidden());
        mvc.perform(post("/api/students/offers/" + id + "/respond").cookie(x.student().cookie()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"accept\":true}")).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- the student answers

    @Test
    void acceptingTheOfferPlacesTheStudentAndTellsTheCompany() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED")).andExpect(jsonPath("$.respondedAt").exists())
                .andExpect(jsonPath("$.allowedActions", empty()));
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("OFFER_ACCEPTED"));
        assertEquals("PLACED", studentProfiles.findByUserId(x.student().userId()).orElseThrow().getPlacementStatus());
        assertEquals(1, countNotifications(x.recruiter(), "OFFER_ACCEPTED"));
        mvc.perform(get("/api/notifications").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='OFFER_ACCEPTED')].link").value(hasItem("/recruiter/offers")));
        assertTrue(audits.findAll().stream().anyMatch(a -> "OFFER_ACCEPTED".equals(a.getAction())));
        // an answer is final
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", false)).andExpect(status().isConflict());
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isConflict());
    }

    @Test
    void decliningKeepsTheStudentUnplaced() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DECLINED"));
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("OFFER_DECLINED"));
        assertEquals("NOT_PLACED", studentProfiles.findByUserId(x.student().userId()).orElseThrow().getPlacementStatus());
        assertEquals(1, countNotifications(x.recruiter(), "OFFER_DECLINED"));
    }

    @Test
    void onceThereIsAnOfferTheStudentMustAnswerItThereNotThroughTheApplication() throws Exception {
        Setup x = selected();
        makeOffer(x, true);
        send(patch("/api/applications/" + x.appId() + "/status"), x.student(), Map.of("status", "OFFER_ACCEPTED"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("Offers page")));
        send(patch("/api/applications/" + x.appId() + "/status"), x.student(), Map.of("status", "OFFER_DECLINED")).andExpect(status().isConflict());
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("SELECTED"));
    }

    @Test
    void theApplicationStopsOfferingADirectAnswerOnceThereIsAnOffer() throws Exception {
        Setup x = selected();
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie()))
                .andExpect(jsonPath("$.allowedActions", hasItem("OFFER_ACCEPTED"))).andExpect(jsonPath("$.hasOffer").value(false));
        long id = makeOffer(x, false);
        // a private draft hides the buttons (the direct path is closed) but the student is not told an offer exists
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie()))
                .andExpect(jsonPath("$.allowedActions", not(hasItem("OFFER_ACCEPTED")))).andExpect(jsonPath("$.hasOffer").value(false));
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.hasOffer").value(true));
        as(post("/api/recruiters/offers/" + id + "/publish"), x.recruiter()).andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie()))
                .andExpect(jsonPath("$.allowedActions", not(hasItem("OFFER_ACCEPTED")))).andExpect(jsonPath("$.allowedActions", not(hasItem("OFFER_DECLINED"))))
                .andExpect(jsonPath("$.hasOffer").value(true));
        mvc.perform(get("/api/applications/me").cookie(x.student().cookie())).andExpect(jsonPath("$[0].hasOffer").value(true));
    }

    @Test
    void withoutAnOfferTheOldDirectAnswerStillWorks() throws Exception {
        Setup x = selected();
        send(patch("/api/applications/" + x.appId() + "/status"), x.student(), Map.of("status", "OFFER_ACCEPTED")).andExpect(status().isOk());
    }

    @Test
    void aDraftIsInvisibleAndCannotBeAnswered() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/offers/" + id + "/summary").cookie(x.student().cookie())).andExpect(status().isNotFound());
    }

    @Test
    void anotherStudentCannotSeeOrAnswerSomeoneElsesOffer() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        Account other = newStudent("Other Student");
        send(post("/api/students/offers/" + id + "/respond"), other, Map.of("accept", true)).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/offers").cookie(other.cookie())).andExpect(jsonPath("$", empty()));
        mvc.perform(get("/api/students/offers/" + id + "/summary").cookie(other.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie())).andExpect(jsonPath("$.status").value("SELECTED"));
    }

    @Test
    void recruitersAndAdminsCannotAnswerOnTheStudentsBehalf() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        send(post("/api/students/offers/" + id + "/respond"), x.recruiter(), Map.of("accept", true)).andExpect(status().isForbidden());
        send(post("/api/students/offers/" + id + "/respond"), newAdmin(), Map.of("accept", true)).andExpect(status().isForbidden());
        mvc.perform(post("/api/students/offers/" + id + "/respond").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"accept\":true}")).andExpect(status().isUnauthorized());
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of()).andExpect(status().isBadRequest()); // accept is required
    }

    // ---------------------------------------------------------------- publish, edit, withdraw

    @Test
    void aDraftCanBeEditedThenPublished() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        Map<String, Object> update = offer(x.appId(), false);
        update.remove("applicationId");
        update.put("packageLpa", 9.25);
        update.put("designation", "Senior Engineer");
        send(put("/api/recruiters/offers/" + id), x.recruiter(), update).andExpect(status().isOk())
                .andExpect(jsonPath("$.packageLpa").value(9.25)).andExpect(jsonPath("$.designation").value("Senior Engineer")).andExpect(jsonPath("$.status").value("DRAFT"));
        as(post("/api/recruiters/offers/" + id + "/publish"), x.recruiter()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PUBLISHED")).andExpect(jsonPath("$.allowedActions", contains("WITHDRAW")));
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie())).andExpect(jsonPath("$[0].packageLpa").value(9.25));
        as(post("/api/recruiters/offers/" + id + "/publish"), x.recruiter()).andExpect(status().isConflict()); // already published: no second email
        assertEquals(1, countNotifications(x.student(), "OFFER_RECEIVED"));
    }

    @Test
    void aPublishedOrAnsweredOfferCannotBeEdited() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        Map<String, Object> update = offer(x.appId(), false);
        update.remove("applicationId");
        send(put("/api/recruiters/offers/" + id), x.recruiter(), update).andExpect(status().isConflict());
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isOk());
        send(put("/api/recruiters/offers/" + id), x.recruiter(), update).andExpect(status().isConflict());
        as(post("/api/recruiters/offers/" + id + "/withdraw"), x.recruiter()).andExpect(status().isConflict()); // an accepted offer cannot be withdrawn
    }

    @Test
    void withdrawingAPublishedOfferTellsTheStudentAndBlocksAnAnswer() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        as(post("/api/recruiters/offers/" + id + "/withdraw"), x.recruiter()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WITHDRAWN")).andExpect(jsonPath("$.allowedActions", contains("EDIT")));
        assertEquals(1, countNotifications(x.student(), "OFFER_WITHDRAWN"));
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie()))
                .andExpect(jsonPath("$[0].status").value("WITHDRAWN")).andExpect(jsonPath("$[0].allowedActions", empty()));
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isConflict());
        as(post("/api/recruiters/offers/" + id + "/withdraw"), x.recruiter()).andExpect(status().isConflict()); // twice
    }

    @Test
    void withdrawingADraftIsSilent() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        as(post("/api/recruiters/offers/" + id + "/withdraw"), x.recruiter()).andExpect(status().isOk());
        assertEquals(0, countNotifications(x.student(), "OFFER_WITHDRAWN"));
    }

    @Test
    void aWithdrawnOfferCanBeEditedAndReIssued() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        as(post("/api/recruiters/offers/" + id + "/withdraw"), x.recruiter()).andExpect(status().isOk());
        Map<String, Object> again = offer(x.appId(), true);
        again.remove("applicationId");
        again.put("packageLpa", 10);
        send(put("/api/recruiters/offers/" + id), x.recruiter(), again).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PUBLISHED"));
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie()))
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].packageLpa").value(10)).andExpect(jsonPath("$[0].allowedActions", contains("ACCEPT", "DECLINE")));
        assertEquals(2, countNotifications(x.student(), "OFFER_RECEIVED")); // the new offer is announced again
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- expiry

    @Test
    void anOfferPastItsDeadlineCannotBeAnsweredAndIsMarkedExpired() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        var o = offerRepo.findById(id).orElseThrow();
        o.setValidUntil(Instant.now().minus(1, ChronoUnit.HOURS));
        offerRepo.saveAndFlush(o);

        // before the scheduled job has run, the student still cannot accept, and is not offered the buttons
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie()))
                .andExpect(jsonPath("$[0].status").value("PUBLISHED")).andExpect(jsonPath("$[0].allowedActions", empty()));
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("expired")));
        assertEquals("SELECTED", mapper.readTree(mvc.perform(get("/api/applications/" + x.appId()).cookie(x.student().cookie()))
                .andReturn().getResponse().getContentAsString()).get("status").asText());

        assertTrue(offerService.expireDue() >= 1);
        assertEquals(OfferStatus.EXPIRED, offerRepo.findById(id).orElseThrow().getStatus());
        assertEquals(1, countNotifications(x.student(), "OFFER_EXPIRED"));
        assertEquals(1, countNotifications(x.recruiter(), "OFFER_EXPIRED"));
        assertEquals(0, offerService.expireDue()); // nothing left to expire, and no duplicate notices
        assertEquals(1, countNotifications(x.student(), "OFFER_EXPIRED"));
        mvc.perform(get("/api/recruiters/offers").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items[0].status").value("EXPIRED")).andExpect(jsonPath("$.items[0].allowedActions", contains("EDIT")));
    }

    @Test
    void anOfferWithNoDeadlineNeverExpires() throws Exception {
        Setup x = selected();
        Map<String, Object> m = offer(x.appId(), true);
        m.remove("validUntil");
        send(post("/api/recruiters/offers"), x.recruiter(), m).andExpect(status().isCreated());
        offerService.expireDue();
        mvc.perform(get("/api/students/offers").cookie(x.student().cookie())).andExpect(jsonPath("$[0].status").value("PUBLISHED"));
    }

    // ---------------------------------------------------------------- who sees which offers

    @Test
    void aCompanyOnlySeesAndChangesItsOwnOffers() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        Account rival = newRecruiter();
        mvc.perform(get("/api/recruiters/offers").cookie(rival.cookie())).andExpect(jsonPath("$.items", hasSize(0)));
        Map<String, Object> update = offer(x.appId(), false);
        update.remove("applicationId");
        send(put("/api/recruiters/offers/" + id), rival, update).andExpect(status().isNotFound());
        as(post("/api/recruiters/offers/" + id + "/publish"), rival).andExpect(status().isNotFound());
        as(post("/api/recruiters/offers/" + id + "/withdraw"), rival).andExpect(status().isNotFound());
        mvc.perform(get("/api/recruiters/offers/" + id + "/summary").cookie(rival.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/recruiters/offers").cookie(x.student().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/offers")).andExpect(status().isUnauthorized());
        assertEquals(OfferStatus.DRAFT, offerRepo.findById(id).orElseThrow().getStatus());
    }

    @Test
    void theListCanBeFilteredByStatus() throws Exception {
        Setup x = selected();
        makeOffer(x, true);
        mvc.perform(get("/api/recruiters/offers").param("status", "PUBLISHED").cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(1)));
        mvc.perform(get("/api/recruiters/offers").param("status", "DRAFT").cookie(x.recruiter().cookie())).andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/recruiters/offers").param("status", "nonsense").cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());
    }

    @Test
    void thePlacementOfficeCanSeeEveryOfferButChangeNone() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        Account admin = newAdmin();
        mvc.perform(get("/api/admin/offers").param("q", "asha rao").cookie(admin.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id==" + id + ")].studentEmail").value(hasItem(x.student().email())))
                .andExpect(jsonPath("$.items[?(@.id==" + id + ")].allowedActions").value(hasItem(empty())));
        mvc.perform(get("/api/admin/offers").param("status", "ACCEPTED").param("q", "asha rao").cookie(admin.cookie())).andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/admin/offers").param("status", "bogus").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/offers").cookie(x.recruiter().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/offers").cookie(x.student().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/offers")).andExpect(status().isUnauthorized());
        as(post("/api/recruiters/offers/" + id + "/withdraw"), admin).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- the PDF summary

    @Test
    void bothSidesCanDownloadAPlainPdfSummary() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        for (Account who : List.of(x.recruiter(), x.student())) {
            String base = who == x.recruiter() ? "/api/recruiters/offers/" : "/api/students/offers/";
            mvc.perform(get(base + id + "/summary").cookie(who.cookie())).andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                    .andExpect(header().string("Content-Disposition", containsString("attachment")))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("Cache-Control", containsString("no-store")))
                    .andExpect(content().string(containsString("%PDF-1.4")))
                    .andExpect(content().string(containsString("Software Engineer")))
                    .andExpect(content().string(containsString("8.5 LPA")))
                    .andExpect(content().string(containsString("Probation of six months.")))
                    .andExpect(content().string(containsString("binding document")));
        }
    }

    @Test
    void aRecruiterCanPreviewTheSummaryOfADraftButAStudentCannot() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, false);
        mvc.perform(get("/api/recruiters/offers/" + id + "/summary").cookie(x.recruiter().cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/students/offers/" + id + "/summary").cookie(x.student().cookie())).andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- misc

    @Test
    void anOfferIsNeverVisibleThroughTheApplicationEndpointsOfOtherPeople() throws Exception {
        Setup x = selected();
        makeOffer(x, true);
        Account other = newStudent("Nosy Student");
        mvc.perform(get("/api/applications/" + x.appId()).cookie(other.cookie())).andExpect(status().isNotFound());
        String mine = mvc.perform(get("/api/students/offers").cookie(other.cookie())).andReturn().getResponse().getContentAsString();
        assertTrue(mine.equals("[]"));
    }

    @Test
    void theNotificationLinkSendsEachRoleToTheirOwnOffersPage() throws Exception {
        Setup x = selected();
        long id = makeOffer(x, true);
        send(post("/api/students/offers/" + id + "/respond"), x.student(), Map.of("accept", true)).andExpect(status().isOk());
        mvc.perform(get("/api/notifications").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items[?(@.type=='OFFER_ACCEPTED')].link").value(hasItem("/recruiter/offers")))
                .andExpect(jsonPath("$.items[?(@.type=='OFFER_ACCEPTED')].message").value(hasItem(containsString("placed"))));
        mvc.perform(get("/api/notifications").cookie(x.student().cookie()))
                .andExpect(jsonPath("$.items[*].link").value(not(hasItem("/recruiter/offers"))));
    }
}
