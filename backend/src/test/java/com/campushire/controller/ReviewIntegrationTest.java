package com.campushire.controller;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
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
import com.campushire.entity.Internship;
import com.campushire.entity.Project;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.FileStorageService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Phase 7: candidate review, advisory scoring, comparison, criteria and bulk shortlisting. Runs against campushire_test. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ReviewIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";
    private static final String DEPT = "Information Technology";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired org.springframework.security.crypto.password.PasswordEncoder encoder;
    @Autowired com.campushire.repository.RoleRepository roles;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;
    @Autowired ResumeRepository resumes;
    @Autowired ProjectRepository projects;
    @Autowired InternshipRepository internships;
    @Autowired AuditLogRepository audits;
    @Autowired FileStorageService storage;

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
        u.setRole(roles.findByName(com.campushire.entity.enums.RoleName.ADMIN).orElseThrow());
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

    /** A verified student with the given skills, a resume, and (optionally) the richer profile of a strong candidate. */
    private Account newStudent(String name, List<String> skills, boolean strong) throws Exception {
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
        if (strong) {
            profile.put("summary", "Backend developer who ships.");
            profile.put("githubUrl", "https://github.com/someone");
        }
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        putSkills(a, skills);
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setEnrollmentStatus("VERIFIED");
        studentProfiles.saveAndFlush(sp);

        Resume r = new Resume();
        r.setStudentId(sp.getId());
        r.setVersionNo(1);
        r.setOriginalFilename("cv.pdf");
        r.setStorageKey(storage.store("resumes/" + sp.getId(), "%PDF-1.4\n%test resume\n%%EOF".getBytes(StandardCharsets.US_ASCII), "pdf"));
        r.setSizeBytes(30);
        r.setSha256(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
        r.setActive(true);
        resumes.saveAndFlush(r);

        if (strong) {
            Project p = new Project();
            p.setStudentId(sp.getId());
            p.setTitle("Billing API");
            p.setDescription("REST service for invoices.");
            p.setTechStack("Java, SQL, Spring Boot");
            projects.saveAndFlush(p);
            Internship i = new Internship();
            i.setStudentId(sp.getId());
            i.setCompanyName("Initech");
            i.setRoleTitle("Backend Intern");
            i.setStartDate(LocalDate.now().minusMonths(7));
            i.setEndDate(LocalDate.now().minusMonths(1));
            internships.saveAndFlush(i);
        }
        return a;
    }

    private void putSkills(Account a, List<String> skills) throws Exception {
        List<Map<String, String>> list = skills.stream().map(s -> Map.of("name", s, "proficiency", "ADVANCED")).toList();
        send(put("/api/students/skills"), a, Map.of("skills", list)).andExpect(status().isOk());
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
        m.put("requiredSkills", List.of("Java", "SQL"));
        m.put("preferredSkills", List.of("Docker"));
        long id = mapper.readTree(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private long apply(Account student, long jobId) throws Exception {
        return mapper.readTree(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    /** One recruiter, one job, three applicants of different strength. */
    private record Setup(Account recruiter, long jobId, Account strong, Account middle, Account weak, long strongApp, long middleApp, long weakApp) {}

    private Setup setup() throws Exception {
        Account r = newRecruiter();
        long job = createPublishedJob(r, "Backend Engineer");
        Account strong = newStudent("Asha Strong", List.of("Java", "SQL", "Docker"), true);
        Account middle = newStudent("Meera Middle", List.of("Java", "SQL", "Docker"), false);
        Account weak = newStudent("Wes Weak", List.of("Java", "SQL"), false);
        return new Setup(r, job, strong, middle, weak, apply(strong, job), apply(middle, job), apply(weak, job));
    }

    private JsonNode body(ResultActions a) throws Exception {
        return mapper.readTree(a.andReturn().getResponse().getContentAsString());
    }

    // ---------------------------------------------------------------- candidate review

    @Test
    void reviewShowsTheWholeCandidateWithAScorecardAndReasons() throws Exception {
        Setup x = setup();
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.recruiter().cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.candidate.name").value("Asha Strong"))
                .andExpect(jsonPath("$.candidate.department").value(DEPT))
                .andExpect(jsonPath("$.candidate.phone").doesNotExist())
                .andExpect(jsonPath("$.jobTitle").value("Backend Engineer"))
                .andExpect(jsonPath("$.status").value("APPLIED"))
                .andExpect(jsonPath("$.resume.versionNo").value(1))
                .andExpect(jsonPath("$.projects[0].title").value("Billing API"))
                .andExpect(jsonPath("$.internships[0].companyName").value("Initech"))
                .andExpect(jsonPath("$.skills[?(@.name=='Java')].match").value(hasItem("REQUIRED")))
                .andExpect(jsonPath("$.skills[?(@.name=='Docker')].match").value(hasItem("PREFERRED")))
                .andExpect(jsonPath("$.missingRequired", hasSize(0)))
                .andExpect(jsonPath("$.scorecard.overall").value(93))
                .andExpect(jsonPath("$.scorecard.coveragePercent").value(100))
                .andExpect(jsonPath("$.scorecard.lines", hasSize(5)))
                .andExpect(jsonPath("$.scorecard.lines[0].code").value("RELEVANT_SKILLS"))
                .andExpect(jsonPath("$.scorecard.lines[0].autoReason", containsString("Has 2 of 2 required skills")))
                .andExpect(jsonPath("$.allowedActions", hasItem("SHORTLISTED")));
    }

    @Test
    void aSkillRemovedAfterApplyingShowsUpAsMissing() throws Exception {
        Setup x = setup();
        putSkills(x.weak(), List.of("Java"));
        mvc.perform(get("/api/recruiters/applications/" + x.weakApp()).cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.missingRequired", contains("SQL")))
                .andExpect(jsonPath("$.scorecard.lines[0].autoReason", containsString("missing: SQL")));
    }

    @Test
    void scoresAreAdvisoryAndNeverChangeTheStatus() throws Exception {
        Setup x = setup();
        send(put("/api/recruiters/applications/" + x.strongApp() + "/scores/RELEVANT_SKILLS"), x.recruiter(), Map.of("score", 100, "reason", "Excellent fit"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie())).andExpect(jsonPath("$.status").value("APPLIED"));
    }

    @Test
    void theEmailAndOtherPersonalDetailsStayLimitedToWhatARecruiterNeeds() throws Exception {
        Setup x = setup();
        String json = mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.recruiter().cookie()))
                .andReturn().getResponse().getContentAsString();
        assertFalse(json.contains("9876543210"), "phone number must not be exposed");
        assertFalse(json.toLowerCase().contains("passwordhash"));
        assertFalse(json.contains("storageKey"), "storage paths must not be exposed");
    }

    // ---------------------------------------------------------------- ranking

    @Test
    void sortByMatchPutsTheBestCandidateFirstAndShowsTheScore() throws Exception {
        Setup x = setup();
        mvc.perform(get("/api/recruiters/applications").param("jobId", String.valueOf(x.jobId())).param("sort", "match").cookie(x.recruiter().cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(3)))
                .andExpect(jsonPath("$.items[0].studentName").value("Asha Strong"))
                .andExpect(jsonPath("$.items[0].matchScore").value(93))
                .andExpect(jsonPath("$.items[1].studentName").value("Meera Middle"))
                .andExpect(jsonPath("$.items[1].matchScore").value(48))
                .andExpect(jsonPath("$.items[2].studentName").value("Wes Weak"))
                .andExpect(jsonPath("$.items[2].matchScore").value(39))
                .andExpect(jsonPath("$.totalElements").value(3));
    }

    @Test
    void sortByMatchPagesAndFilters() throws Exception {
        Setup x = setup();
        mvc.perform(get("/api/recruiters/applications").param("jobId", String.valueOf(x.jobId())).param("sort", "match")
                        .param("size", "2").param("page", "1").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].studentName").value("Wes Weak"))
                .andExpect(jsonPath("$.totalPages").value(2));
        mvc.perform(get("/api/recruiters/applications").param("jobId", String.valueOf(x.jobId())).param("sort", "match")
                        .param("q", "weak").cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.items", hasSize(1)));
    }

    @Test
    void plainListHasNoScoresAndBadSortIsRejected() throws Exception {
        Setup x = setup();
        mvc.perform(get("/api/recruiters/applications").cookie(x.recruiter().cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].matchScore").doesNotExist());
        mvc.perform(get("/api/recruiters/applications").param("sort", "salary").cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/recruiters/applications").param("sort", "match").cookie(x.recruiter().cookie())).andExpect(status().isBadRequest()); // needs a job
    }

    @Test
    void rankingAnotherCompanysJobIsNotFound() throws Exception {
        Setup x = setup();
        Account other = newRecruiter();
        mvc.perform(get("/api/recruiters/applications").param("jobId", String.valueOf(x.jobId())).param("sort", "match").cookie(other.cookie()))
                .andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- who can see what

    @Test
    void otherCompaniesStudentsAdminsAndVisitorsCannotReachAnyReviewEndpoint() throws Exception {
        Setup x = setup();
        Account other = newRecruiter();
        Account admin = newAdmin();
        String base = "/api/recruiters/applications/" + x.strongApp();
        String note = mapper.writeValueAsString(Map.of("notes", "x"));
        String score = mapper.writeValueAsString(Map.of("score", 50, "reason", "some reason"));

        // another company's recruiter: always a plain 404, never a hint that the id exists
        mvc.perform(get(base).cookie(other.cookie())).andExpect(status().isNotFound());
        mvc.perform(get(base + "/resume").cookie(other.cookie())).andExpect(status().isNotFound());
        mvc.perform(put(base + "/notes").cookie(other.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(note)).andExpect(status().isNotFound());
        mvc.perform(put(base + "/scores/RELEVANT_SKILLS").cookie(other.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(score)).andExpect(status().isNotFound());
        as(delete(base + "/scores/RELEVANT_SKILLS"), other).andExpect(status().isNotFound());
        mvc.perform(get("/api/recruiters/jobs/" + x.jobId() + "/criteria").cookie(other.cookie())).andExpect(status().isNotFound());

        // students and admins are not recruiters
        for (Account who : List.of(x.strong(), admin)) {
            mvc.perform(get(base).cookie(who.cookie())).andExpect(status().isForbidden());
            mvc.perform(get(base + "/resume").cookie(who.cookie())).andExpect(status().isForbidden());
            mvc.perform(get("/api/recruiters/applications/compare").param("ids", x.strongApp() + "," + x.weakApp()).cookie(who.cookie())).andExpect(status().isForbidden());
            mvc.perform(get("/api/recruiters/jobs/" + x.jobId() + "/criteria").cookie(who.cookie())).andExpect(status().isForbidden());
        }
        mvc.perform(get(base)).andExpect(status().isUnauthorized());
        mvc.perform(get(base + "/resume")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/recruiters/applications/bulk-status").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
    }

    @Test
    void stateChangingCallsNeedTheCsrfToken() throws Exception {
        Setup x = setup();
        mvc.perform(put("/api/recruiters/applications/" + x.strongApp() + "/notes").cookie(x.recruiter().cookie())
                .contentType(MediaType.APPLICATION_JSON).content("{\"notes\":\"x\"}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/recruiters/applications/bulk-status").cookie(x.recruiter().cookie())
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- resume

    @Test
    void recruiterCanOpenTheExactResumeAndTheViewIsAudited() throws Exception {
        Setup x = setup();
        long before = audits.findAll().stream().filter(a -> "RESUME_VIEWED".equals(a.getAction())).count();
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp() + "/resume").param("inline", "true").cookie(x.recruiter().cookie()))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition", containsString("inline")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(content().string(containsString("%PDF-1.4")));
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp() + "/resume").cookie(x.recruiter().cookie()))
                .andExpect(header().string("Content-Disposition", containsString("attachment")));
        long after = audits.findAll().stream().filter(a -> "RESUME_VIEWED".equals(a.getAction())).count();
        assertEquals(before + 2, after);
    }

    // ---------------------------------------------------------------- manual scores and notes

    @Test
    void aManualScoreNeedsAReasonAndOverridesTheAutomaticOne() throws Exception {
        Setup x = setup();
        String url = "/api/recruiters/applications/" + x.weakApp() + "/scores/PROJECT_RELEVANCE";
        send(put(url), x.recruiter(), Map.of("score", 90, "reason", "abc")).andExpect(status().isBadRequest());         // reason too short
        send(put(url), x.recruiter(), Map.of("score", 101, "reason", "Strong portfolio site")).andExpect(status().isBadRequest());
        send(put(url), x.recruiter(), Map.of("score", -1, "reason", "Strong portfolio site")).andExpect(status().isBadRequest());
        send(put(url), x.recruiter(), Map.of("score", 90, "reason", "<b>x</b> reason")).andExpect(status().isBadRequest());
        send(put("/api/recruiters/applications/" + x.weakApp() + "/scores/NOT_A_CRITERION"), x.recruiter(), Map.of("score", 90, "reason", "Strong portfolio site"))
                .andExpect(status().isBadRequest());

        send(put(url), x.recruiter(), Map.of("score", 90, "reason", "Strong portfolio site"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].autoScore").value(hasItem(0)))
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].manualScore").value(hasItem(90)))
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].manualReason").value(hasItem("Strong portfolio site")))
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].effectiveScore").value(hasItem(90)))
                .andExpect(jsonPath("$.overall").value(62)); // (85*40 + 90*25 + 0*15 + 25*20) / 100 = 61.5

        // the override is saved, and visible next time
        mvc.perform(get("/api/recruiters/applications/" + x.weakApp()).cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.scorecard.overall").value(62));

        // updating replaces rather than duplicates
        send(put(url), x.recruiter(), Map.of("score", 40, "reason", "On second look, thin")).andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].effectiveScore").value(hasItem(40)));

        // clearing goes back to the automatic score
        as(delete(url), x.recruiter()).andExpect(status().isOk())
                .andExpect(jsonPath("$.overall").value(39))
                .andExpect(jsonPath("$.lines[?(@.code=='PROJECT_RELEVANCE')].manualScore").value(hasItem((Object) null)));
        as(delete(url), x.recruiter()).andExpect(status().isOk()); // clearing twice is harmless
    }

    @Test
    void theAssessmentScoreCanOnlyComeFromTheRecruiter() throws Exception {
        Setup x = setup();
        // weight it in first, otherwise it counts for nothing
        send(put("/api/recruiters/jobs/" + x.jobId() + "/criteria"), x.recruiter(), Map.of("weights",
                Map.of("RELEVANT_SKILLS", 30, "PROJECT_RELEVANCE", 20, "INTERNSHIP_EXPERIENCE", 10, "ASSESSMENT_PERFORMANCE", 30, "RESUME_COMPLETENESS", 10)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/recruiters/applications/" + x.weakApp()).cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.scorecard.lines[?(@.code=='ASSESSMENT_PERFORMANCE')].autoScore").value(hasItem((Object) null)))
                .andExpect(jsonPath("$.scorecard.coveragePercent").value(70)); // the 30% assessment is not scored yet
        send(put("/api/recruiters/applications/" + x.weakApp() + "/scores/ASSESSMENT_PERFORMANCE"), x.recruiter(), Map.of("score", 100, "reason", "Aced the coding test"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.coveragePercent").value(100));
    }

    @Test
    void internalNotesAreSavedForRecruitersAndNeverShownToTheStudent() throws Exception {
        Setup x = setup();
        send(put("/api/recruiters/applications/" + x.strongApp() + "/notes"), x.recruiter(), Map.of("notes", "Call back on Monday; strong referral."))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.recruiter().cookie()))
                .andExpect(jsonPath("$.internalNotes").value("Call back on Monday; strong referral."));
        String studentView = mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie())).andReturn().getResponse().getContentAsString();
        assertFalse(studentView.contains("strong referral"));
        String list = mvc.perform(get("/api/applications/me").cookie(x.strong().cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].status").value("APPLIED"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(list.contains("strong referral"));

        send(put("/api/recruiters/applications/" + x.strongApp() + "/notes"), x.recruiter(), Map.of("notes", "   ")).andExpect(status().isNoContent()); // blank clears
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.internalNotes").doesNotExist());
        send(put("/api/recruiters/applications/" + x.strongApp() + "/notes"), x.recruiter(), Map.of("notes", "<script>alert(1)</script>")).andExpect(status().isBadRequest());
        send(put("/api/recruiters/applications/" + x.strongApp() + "/notes"), x.recruiter(), Map.of("notes", "x".repeat(2001))).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- criteria

    @Test
    void criteriaStartAsDefaultsAndCanBeReweighted() throws Exception {
        Setup x = setup();
        String url = "/api/recruiters/jobs/" + x.jobId() + "/criteria";
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.isDefault").value(true))
                .andExpect(jsonPath("$.criteria", hasSize(5)))
                .andExpect(jsonPath("$.criteria[?(@.code=='RELEVANT_SKILLS')].weight").value(hasItem(40)))
                .andExpect(jsonPath("$.criteria[?(@.code=='ASSESSMENT_PERFORMANCE')].autoScored").value(hasItem(false)));

        // everything on skills: the overall is then just the skills score
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 100, "PROJECT_RELEVANCE", 0, "INTERNSHIP_EXPERIENCE", 0,
                "ASSESSMENT_PERFORMANCE", 0, "RESUME_COMPLETENESS", 0)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.isDefault").value(false));
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.isDefault").value(false))
                .andExpect(jsonPath("$.criteria[?(@.code=='RELEVANT_SKILLS')].weight").value(hasItem(100)));
        mvc.perform(get("/api/recruiters/applications/" + x.weakApp()).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.scorecard.overall").value(85));
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.scorecard.overall").value(100));

        // saving again replaces, never duplicates
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 50, "PROJECT_RELEVANCE", 50, "INTERNSHIP_EXPERIENCE", 0,
                "ASSESSMENT_PERFORMANCE", 0, "RESUME_COMPLETENESS", 0))).andExpect(status().isOk());
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.criteria", hasSize(5)));
    }

    @Test
    void criteriaWeightsMustBeCompleteSensibleAndAddUpToOneHundred() throws Exception {
        Setup x = setup();
        String url = "/api/recruiters/jobs/" + x.jobId() + "/criteria";
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 60, "PROJECT_RELEVANCE", 30, "INTERNSHIP_EXPERIENCE", 0,
                "ASSESSMENT_PERFORMANCE", 0, "RESUME_COMPLETENESS", 0)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("add up to 100")));
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 100))).andExpect(status().isBadRequest()); // missing criteria
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 100, "PROJECT_RELEVANCE", 0, "INTERNSHIP_EXPERIENCE", 0,
                "ASSESSMENT_PERFORMANCE", 0, "BOGUS", 0))).andExpect(status().isBadRequest());
        send(put(url), x.recruiter(), Map.of("weights", Map.of("RELEVANT_SKILLS", 150, "PROJECT_RELEVANCE", -50, "INTERNSHIP_EXPERIENCE", 0,
                "ASSESSMENT_PERFORMANCE", 0, "RESUME_COMPLETENESS", 0))).andExpect(status().isBadRequest());
        send(put(url), x.recruiter(), Map.of()).andExpect(status().isBadRequest());
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(jsonPath("$.isDefault").value(true)); // nothing was saved
    }

    // ---------------------------------------------------------------- compare

    @Test
    void compareLaysCandidatesSideBySide() throws Exception {
        Setup x = setup();
        putSkills(x.weak(), List.of("Java")); // weak candidate lost SQL since applying
        mvc.perform(get("/api/recruiters/applications/compare").param("ids", x.strongApp() + "," + x.weakApp()).cookie(x.recruiter().cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobTitle").value("Backend Engineer"))
                .andExpect(jsonPath("$.requiredSkills", contains("Java", "SQL")))
                .andExpect(jsonPath("$.candidates", hasSize(2)))
                .andExpect(jsonPath("$.candidates[0].name").value("Asha Strong"))
                .andExpect(jsonPath("$.candidates[0].requiredSkillsMatched").value(2))
                .andExpect(jsonPath("$.candidates[0].projectCount").value(1))
                .andExpect(jsonPath("$.candidates[0].internshipMonths").value(6))
                .andExpect(jsonPath("$.candidates[0].scorecard.overall").value(93))
                .andExpect(jsonPath("$.candidates[1].name").value("Wes Weak"))
                .andExpect(jsonPath("$.candidates[1].requiredSkillsMatched").value(1))
                .andExpect(jsonPath("$.candidates[1].missingRequired", contains("SQL")));
    }

    @Test
    void compareNeedsTwoToFourOfTheSameJobAndAllOfThemYours() throws Exception {
        Setup x = setup();
        String url = "/api/recruiters/applications/compare";
        mvc.perform(get(url).param("ids", String.valueOf(x.strongApp())).cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());
        mvc.perform(get(url).param("ids", x.strongApp() + "," + x.strongApp()).cookie(x.recruiter().cookie())).andExpect(status().isBadRequest()); // duplicates collapse to one
        mvc.perform(get(url).param("ids", "1,2,3,4,5").cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());
        mvc.perform(get(url).cookie(x.recruiter().cookie())).andExpect(status().isBadRequest());

        // a different job of the same company
        long other = createPublishedJob(x.recruiter(), "Data Engineer");
        Account extra = newStudent("Dev Data", List.of("Java", "SQL"), false);
        long otherApp = apply(extra, other);
        mvc.perform(get(url).param("ids", x.strongApp() + "," + otherApp).cookie(x.recruiter().cookie()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("same job")));

        // another company's application anywhere in the list: not found
        Account rival = newRecruiter();
        mvc.perform(get(url).param("ids", x.strongApp() + "," + x.weakApp()).cookie(rival.cookie())).andExpect(status().isNotFound());
        mvc.perform(get(url).param("ids", x.strongApp() + ",999999999").cookie(x.recruiter().cookie())).andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- bulk shortlisting

    @Test
    void bulkShortlistMovesEveryoneAndTellsEachStudent() throws Exception {
        Setup x = setup();
        send(post("/api/recruiters/applications/bulk-status"), x.recruiter(),
                Map.of("applicationIds", List.of(x.strongApp(), x.middleApp()), "status", "SHORTLISTED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.succeeded").value(2)).andExpect(jsonPath("$.failed").value(0));
        mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie())).andExpect(jsonPath("$.status").value("SHORTLISTED"));
        mvc.perform(get("/api/applications/" + x.middleApp()).cookie(x.middle().cookie())).andExpect(jsonPath("$.status").value("SHORTLISTED"));
        mvc.perform(get("/api/applications/" + x.weakApp()).cookie(x.weak().cookie())).andExpect(jsonPath("$.status").value("APPLIED")); // untouched
        mvc.perform(get("/api/notifications").cookie(x.strong().cookie()))
                .andExpect(jsonPath("$.items[*].title").value(hasItem("Congratulations! You have been shortlisted.")));
    }

    @Test
    void oneCandidateThatCannotMoveNeverBlocksTheOthers() throws Exception {
        Setup x = setup();
        send(patch("/api/applications/" + x.weakApp() + "/status"), x.recruiter(), Map.of("status", "REJECTED", "remarks", "Not a fit")).andExpect(status().isOk());
        String res = send(post("/api/recruiters/applications/bulk-status"), x.recruiter(),
                Map.of("applicationIds", List.of(x.weakApp(), x.strongApp(), x.middleApp()), "status", "SHORTLISTED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.succeeded").value(2)).andExpect(jsonPath("$.failed").value(1))
                .andExpect(jsonPath("$.items[0].ok").value(false))
                .andExpect(jsonPath("$.items[0].message", containsString("rejected")))
                .andReturn().getResponse().getContentAsString();
        assertTrue(res.contains("\"ok\":true"));
        mvc.perform(get("/api/applications/" + x.weakApp()).cookie(x.weak().cookie())).andExpect(jsonPath("$.status").value("REJECTED"));
        mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie())).andExpect(jsonPath("$.status").value("SHORTLISTED"));
        mvc.perform(get("/api/applications/" + x.middleApp()).cookie(x.middle().cookie())).andExpect(jsonPath("$.status").value("SHORTLISTED"));
    }

    @Test
    void bulkRejectNeedsFeedbackAndOnlyAllowsTheThreeReviewDecisions() throws Exception {
        Setup x = setup();
        String url = "/api/recruiters/applications/bulk-status";
        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(x.weakApp()), "status", "REJECTED")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(x.weakApp()), "status", "REJECTED", "remarks", "  ")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(x.weakApp()), "status", "SELECTED")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(x.weakApp()), "status", "OFFER_ACCEPTED")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(), "status", "SHORTLISTED")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("status", "SHORTLISTED")).andExpect(status().isBadRequest());
        send(post(url), x.recruiter(), Map.of("applicationIds", java.util.stream.LongStream.rangeClosed(1, 101).boxed().toList(), "status", "SHORTLISTED"))
                .andExpect(status().isBadRequest()); // more than 100
        mvc.perform(get("/api/applications/" + x.weakApp()).cookie(x.weak().cookie())).andExpect(jsonPath("$.status").value("APPLIED"));

        send(post(url), x.recruiter(), Map.of("applicationIds", List.of(x.weakApp(), x.middleApp()), "status", "REJECTED", "remarks", "Not shortlisted this round"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.succeeded").value(2));
        mvc.perform(get("/api/applications/" + x.weakApp()).cookie(x.weak().cookie()))
                .andExpect(jsonPath("$.status").value("REJECTED")).andExpect(jsonPath("$.recruiterFeedback").value("Not shortlisted this round"));
    }

    @Test
    void bulkNeverTouchesAnotherCompanysApplicants() throws Exception {
        Setup x = setup();
        Account rival = newRecruiter();
        send(post("/api/recruiters/applications/bulk-status"), rival, Map.of("applicationIds", List.of(x.strongApp(), x.weakApp()), "status", "SHORTLISTED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.succeeded").value(0)).andExpect(jsonPath("$.failed").value(2))
                .andExpect(jsonPath("$.items[0].message").value("Application not found."));
        mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie())).andExpect(jsonPath("$.status").value("APPLIED"));
    }

    @Test
    void duplicateIdsInABulkRequestAreHandledOnce() throws Exception {
        Setup x = setup();
        send(post("/api/recruiters/applications/bulk-status"), x.recruiter(), Map.of("applicationIds", List.of(x.strongApp(), x.strongApp()), "status", "SHORTLISTED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.succeeded").value(1)).andExpect(jsonPath("$.failed").value(0));
    }

    @Test
    void reviewDoesNotLeakIntoStudentEndpoints() throws Exception {
        Setup x = setup();
        // a student cannot use the recruiter review API for their own application either
        mvc.perform(get("/api/recruiters/applications/" + x.strongApp()).cookie(x.strong().cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/applications/" + x.strongApp()).cookie(x.strong().cookie()))
                .andExpect(status().isOk()).andExpect(content().string(not(containsString("scorecard"))));
    }
}
