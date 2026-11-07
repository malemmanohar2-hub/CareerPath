package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.ApplicationHistoryRepository;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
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
class JobsAndApplicationsIntegrationTest {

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
    @Autowired ApplicationRepository applicationRepo;
    @Autowired ApplicationHistoryRepository historyRepo;
    @Autowired EmailLogRepository emailLogs;
    @Autowired com.campushire.repository.JobRepository jobsRepo;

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

    /** A recruiter whose company is already APPROVED (the approval workflow itself is covered in Phase 5 tests). */
    private Account newRecruiter(CompanyStatus companyStatus) throws Exception {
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
        c.setVerificationStatus(companyStatus);
        companies.saveAndFlush(c);
        return login(email);
    }

    private Account newRecruiter() throws Exception {
        return newRecruiter(CompanyStatus.APPROVED);
    }

    private record StudentSpec(String cgpa, String dept, int backlogs, Integer gradYear, boolean verified, boolean resume, List<String> skills) {}

    private static StudentSpec qualified() {
        return new StudentSpec("8.4", DEPT, 0, 2026, true, true, List.of("Java", "Spring Boot", "MySQL"));
    }

    private Account newStudent(StudentSpec spec) throws Exception {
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
        profile.put("department", spec.dept());
        profile.put("academicYear", 4);
        profile.put("graduationYear", spec.gradYear());
        profile.put("cgpa", spec.cgpa() == null ? null : Double.valueOf(spec.cgpa()));
        profile.put("activeBacklogs", spec.backlogs());
        profile.put("backlogHistory", spec.backlogs());
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        if (!spec.skills().isEmpty()) {
            send(put("/api/students/skills"), a, Map.of("skills", spec.skills().stream()
                    .map(s -> Map.of("name", s, "proficiency", "INTERMEDIATE")).toList())).andExpect(status().isOk());
        }
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setEnrollmentStatus(spec.verified() ? "VERIFIED" : "UNVERIFIED");
        studentProfiles.saveAndFlush(sp);
        if (spec.resume()) {
            Resume r = new Resume();
            r.setStudentId(sp.getId());
            r.setVersionNo(1);
            r.setOriginalFilename("cv.pdf");
            r.setStorageKey("test/" + UUID.randomUUID() + ".pdf");
            r.setSizeBytes(10);
            r.setSha256(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
            r.setActive(true);
            resumes.saveAndFlush(r);
        }
        return a;
    }

    private Map<String, Object> jobBody(String title) {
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
        m.put("allowedDepartments", List.of(DEPT, "Computer Science & Engineering"));
        m.put("openings", 5);
        m.put("applicationDeadline", Instant.now().plus(30, ChronoUnit.DAYS));
        m.put("requiredSkills", List.of("Java", "Spring Boot"));
        m.put("preferredSkills", List.of("Docker"));
        m.put("rounds", List.of(Map.of("roundType", "ASSESSMENT", "description", "Online test"), Map.of("roundType", "TECHNICAL"), Map.of("roundType", "HR")));
        return m;
    }

    private long createJob(Account recruiter, String title) throws Exception {
        return mapper.readTree(send(post("/api/recruiters/jobs"), recruiter, jobBody(title)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private long createPublishedJob(Account recruiter, String title) throws Exception {
        long id = createJob(recruiter, title);
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private long apply(Account student, long jobId) throws Exception {
        return mapper.readTree(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    // ---------------------------------------------------------------- recruiter: creating and managing jobs

    @Test
    void onlyRecruitersOfApprovedCompaniesCanPostJobs() throws Exception {
        Account pending = newRecruiter(CompanyStatus.PENDING);
        send(post("/api/recruiters/jobs"), pending, jobBody("Nope")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message", containsString("approved")));
        Account suspended = newRecruiter(CompanyStatus.SUSPENDED);
        send(post("/api/recruiters/jobs"), suspended, jobBody("Nope")).andExpect(status().isForbidden());
        Account rejected = newRecruiter(CompanyStatus.REJECTED);
        send(post("/api/recruiters/jobs"), rejected, jobBody("Nope")).andExpect(status().isForbidden());

        Account approved = newRecruiter();
        send(post("/api/recruiters/jobs"), approved, jobBody("Backend Engineer")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.requiredSkills", hasItem("Java")))
                .andExpect(jsonPath("$.preferredSkills", hasItem("Docker")))
                .andExpect(jsonPath("$.rounds", hasSize(3)))
                .andExpect(jsonPath("$.rounds[0].roundNo").value(1))
                .andExpect(jsonPath("$.allowedDepartments", hasItem(DEPT)))
                .andExpect(jsonPath("$.applicationCount").value(0));
    }

    @Test
    void jobEndpointsRejectStudentsAdminsAndAnonymous() throws Exception {
        Account student = newStudent(qualified());
        Account admin = newAdmin();
        mvc.perform(get("/api/recruiters/jobs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/recruiters/jobs").cookie(student.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/jobs").cookie(admin.cookie())).andExpect(status().isForbidden());
        send(post("/api/recruiters/jobs"), student, jobBody("x")).andExpect(status().isForbidden());
    }

    @Test
    void jobInputIsValidatedOnTheServer() throws Exception {
        Account r = newRecruiter();
        Map<String, Object> b = jobBody("Past deadline");
        b.put("applicationDeadline", Instant.now().minus(1, ChronoUnit.DAYS));
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("applicationDeadline"));

        b = jobBody("Salary");
        b.put("salaryMinLpa", 10);
        b.put("salaryMaxLpa", 5);
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("salaryMaxLpa"));

        b = jobBody("Bad type");
        b.put("jobType", "SLAVE");
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest());

        b = jobBody("<script>x</script>");
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest());

        b = jobBody("Cgpa");
        b.put("minCgpa", 11);
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest());

        b = jobBody("Skills");
        b.put("requiredSkills", List.of("<b>x</b>"));
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest());

        b = jobBody("Openings");
        b.put("openings", 0);
        send(post("/api/recruiters/jobs"), r, b).andExpect(status().isBadRequest());
    }

    @Test
    void jobLifecycleFollowsTheAllowedTransitions() throws Exception {
        Account r = newRecruiter();
        long id = createJob(r, "Lifecycle");
        String url = "/api/recruiters/jobs/" + id + "/status";

        send(patch(url), r, Map.of("status", "CLOSED")).andExpect(status().isConflict());     // draft cannot be closed
        send(patch(url), r, Map.of("status", "PUBLISHED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PUBLISHED")).andExpect(jsonPath("$.publishedAt").exists());
        send(patch(url), r, Map.of("status", "PUBLISHED")).andExpect(status().isConflict());  // already published
        send(patch(url), r, Map.of("status", "ARCHIVED")).andExpect(status().isConflict());   // must close first
        send(patch(url), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "PUBLISHED")).andExpect(status().isOk());        // reopen
        send(patch(url), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "ARCHIVED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ARCHIVED"));
        send(patch(url), r, Map.of("status", "PUBLISHED")).andExpect(status().isConflict());  // archived is final
        send(patch(url), r, Map.of("status", "DRAFT")).andExpect(status().isBadRequest());    // not an accepted target
        send(put("/api/recruiters/jobs/" + id), r, jobBody("Edit archived")).andExpect(status().isConflict());
    }

    @Test
    void publishingNotifiesPlacementOfficersOnce() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        long id = createPublishedJob(r, "Announced");
        long count = emailLogs.findAll().stream().filter(e -> e.getToAddress().equals(admin.email()) && e.getTemplate().equals("JOB_PUBLISHED")).count();
        assertEquals(1, count);
        // closing and reopening must not notify the same admin twice for the same job
        send(patch("/api/recruiters/jobs/" + id + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        send(patch("/api/recruiters/jobs/" + id + "/status"), r, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        assertEquals(1, emailLogs.findAll().stream().filter(e -> e.getToAddress().equals(admin.email()) && e.getTemplate().equals("JOB_PUBLISHED")).count());
    }

    @Test
    void draftsCanBeEditedAndDeletedButPublishedJobsWithApplicationsCannotBeDeleted() throws Exception {
        Account r = newRecruiter();
        long id = createJob(r, "Draft");
        Map<String, Object> edit = jobBody("Draft v2");
        edit.put("requiredSkills", List.of("Python"));
        send(put("/api/recruiters/jobs/" + id), r, edit).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Draft v2")).andExpect(jsonPath("$.requiredSkills", hasSize(1)));
        act(delete("/api/recruiters/jobs/" + id), r).andExpect(status().isNoContent());
        mvc.perform(get("/api/recruiters/jobs/" + id).cookie(r.cookie())).andExpect(status().isNotFound());

        long published = createPublishedJob(r, "Live");
        act(delete("/api/recruiters/jobs/" + published), r).andExpect(status().isConflict());
        Account s = newStudent(qualified());
        apply(s, published);
        send(patch("/api/recruiters/jobs/" + published + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        act(delete("/api/recruiters/jobs/" + published), r).andExpect(status().isConflict());
    }

    @Test
    void recruitersCannotTouchAnotherCompanysJobs() throws Exception {
        Account owner = newRecruiter();
        Account other = newRecruiter();
        long id = createPublishedJob(owner, "Private");
        mvc.perform(get("/api/recruiters/jobs/" + id).cookie(other.cookie())).andExpect(status().isNotFound());
        send(put("/api/recruiters/jobs/" + id), other, jobBody("Hijack")).andExpect(status().isNotFound());
        send(patch("/api/recruiters/jobs/" + id + "/status"), other, Map.of("status", "CLOSED")).andExpect(status().isNotFound());
        act(delete("/api/recruiters/jobs/" + id), other).andExpect(status().isNotFound());
        mvc.perform(get("/api/recruiters/jobs").cookie(other.cookie())).andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/recruiters/jobs").cookie(owner.cookie())).andExpect(jsonPath("$.items", hasSize(1)));
    }

    @Test
    void criteriaAreLockedOnceStudentsHaveAppliedButTheDescriptionCanStillChange() throws Exception {
        Account r = newRecruiter();
        long id = createPublishedJob(r, "Locked criteria");
        apply(newStudent(qualified()), id);

        Map<String, Object> stricter = jobBody("Locked criteria");
        stricter.put("minCgpa", 9.0);
        send(put("/api/recruiters/jobs/" + id), r, stricter).andExpect(status().isConflict());

        Map<String, Object> moreSkills = jobBody("Locked criteria");
        moreSkills.put("requiredSkills", List.of("Java", "Spring Boot", "Kafka"));
        send(put("/api/recruiters/jobs/" + id), r, moreSkills).andExpect(status().isConflict());

        Map<String, Object> text = jobBody("Locked criteria (updated title)");
        text.put("description", "A clearer description.");
        text.put("openings", 9);
        mvc.perform(get("/api/recruiters/jobs/" + id).cookie(r.cookie())).andExpect(jsonPath("$.applicationCount").value(1));
        // the same deadline must be reused (a past/changed deadline is validated separately)
        text.put("applicationDeadline", mapper.readTree(mvc.perform(get("/api/recruiters/jobs/" + id).cookie(r.cookie()))
                .andReturn().getResponse().getContentAsString()).get("applicationDeadline").asText());
        send(put("/api/recruiters/jobs/" + id), r, text).andExpect(status().isOk()).andExpect(jsonPath("$.openings").value(9));
    }

    @Test
    void recruiterListSupportsStatusFilterAndSearch() throws Exception {
        Account r = newRecruiter();
        createJob(r, "Alpha Engineer");
        createPublishedJob(r, "Beta Analyst");
        mvc.perform(get("/api/recruiters/jobs").param("status", "DRAFT").cookie(r.cookie())).andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].title").value("Alpha Engineer"));
        mvc.perform(get("/api/recruiters/jobs").param("q", "analyst").cookie(r.cookie())).andExpect(jsonPath("$.items", hasSize(1)));
        mvc.perform(get("/api/recruiters/jobs").param("status", "BOGUS").cookie(r.cookie())).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- student: browsing + eligibility

    @Test
    void studentsSeeOnlyPublishedOpenJobsFromApprovedCompanies() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        createJob(r, "Hidden Draft");
        long live = createPublishedJob(r, "Visible Role");
        long closed = createPublishedJob(r, "Closed Role");
        send(patch("/api/recruiters/jobs/" + closed + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());

        mvc.perform(get("/api/students/jobs").param("q", "role").cookie(student.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].job.id").value(live))
                .andExpect(jsonPath("$.items[0].eligibility.status").value("ELIGIBLE"));
        mvc.perform(get("/api/students/jobs/" + closed).cookie(student.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/jobs/" + live).cookie(student.cookie())).andExpect(status().isOk());

        // the company is suspended: its jobs disappear
        Company c = companies.findAll().stream().filter(x -> x.getId().equals(recruiterProfiles.findByUserId(r.userId()).orElseThrow().getCompany().getId())).findFirst().orElseThrow();
        c.setVerificationStatus(CompanyStatus.SUSPENDED);
        companies.saveAndFlush(c);
        mvc.perform(get("/api/students/jobs/" + live).cookie(student.cookie())).andExpect(status().isNotFound());
    }

    @Test
    void jobBrowserSupportsFiltersAndRejectsBadOnes() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        Map<String, Object> intern = jobBody("Summer Intern");
        intern.put("jobType", "INTERNSHIP");
        intern.put("workMode", "REMOTE");
        long internId = mapper.readTree(send(post("/api/recruiters/jobs"), r, intern).andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + internId + "/status"), r, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        createPublishedJob(r, "Full Time Dev");

        // relative to this test's own jobs: the database may also hold other (e.g. demo) jobs of the same kind
        for (String filter : List.of("type=INTERNSHIP", "mode=REMOTE")) {
            String name = filter.split("=")[0];
            String value = filter.split("=")[1];
            mvc.perform(get("/api/students/jobs").param(name, value).param("q", "Summer Intern").cookie(student.cookie()))
                    .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].job.title").value("Summer Intern"));
            mvc.perform(get("/api/students/jobs").param(name, value).param("q", "Full Time Dev").cookie(student.cookie()))
                    .andExpect(jsonPath("$.items", hasSize(0)));
        }
        mvc.perform(get("/api/students/jobs").param("type", "NONSENSE").cookie(student.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/students/jobs").param("q", "%").cookie(student.cookie())).andExpect(status().isOk());
    }

    @Test
    void eligibilityIsExplainedAndComputedPerStudent() throws Exception {
        Account r = newRecruiter();
        long id = createPublishedJob(r, "Strict Role");
        Account lowCgpa = newStudent(new StudentSpec("6.9", DEPT, 0, 2026, true, true, List.of("Java", "Spring Boot")));
        Account wrongDept = newStudent(new StudentSpec("8.0", "Civil Engineering", 0, 2026, true, true, List.of("Java", "Spring Boot")));
        Account backlogs = newStudent(new StudentSpec("8.0", DEPT, 2, 2026, true, true, List.of("Java", "Spring Boot")));
        Account wrongYear = newStudent(new StudentSpec("8.0", DEPT, 0, 2027, true, true, List.of("Java", "Spring Boot")));
        Account noSkills = newStudent(new StudentSpec("8.0", DEPT, 0, 2026, true, true, List.of("Java")));
        Account unverified = newStudent(new StudentSpec("8.0", DEPT, 0, 2026, false, true, List.of("Java", "Spring Boot")));
        Account noCgpa = newStudent(new StudentSpec(null, DEPT, 0, 2026, true, true, List.of("Java", "Spring Boot")));

        check(lowCgpa, id, "NOT_ELIGIBLE", "CGPA", "FAIL");
        check(wrongDept, id, "NOT_ELIGIBLE", "DEPARTMENT", "FAIL");
        check(backlogs, id, "NOT_ELIGIBLE", "BACKLOGS", "FAIL");
        check(wrongYear, id, "NOT_ELIGIBLE", "GRADUATION_YEAR", "FAIL");
        check(noSkills, id, "NOT_ELIGIBLE", "REQUIRED_SKILLS", "FAIL");
        check(unverified, id, "NOT_VERIFIED", "ENROLLMENT", "UNKNOWN");
        check(noCgpa, id, "NOT_VERIFIED", "CGPA", "UNKNOWN");
        mvc.perform(get("/api/students/jobs/" + id).cookie(noSkills.cookie()))
                .andExpect(jsonPath("$.eligibility.missingRequiredSkills", hasItem("Spring Boot")))
                .andExpect(jsonPath("$.eligibility.skillMatchPercent").value(40)); // 2 of 5 points (Java=2, Docker missing, Spring Boot missing)
    }

    private void check(Account student, long jobId, String overall, String code, String state) throws Exception {
        mvc.perform(get("/api/students/jobs/" + jobId).cookie(student.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.eligibility.status").value(overall))
                .andExpect(jsonPath("$.eligibility.checks[?(@.code=='" + code + "')].state").value(hasItem(state)));
    }

    @Test
    void eligibleJobsEndpointListsOnlyJobsTheServerSaysAreEligibleAndNotYetApplied() throws Exception {
        Account r = newRecruiter();
        long open = createPublishedJob(r, "Open to all");
        Map<String, Object> strict = jobBody("Needs 9 CGPA");
        strict.put("minCgpa", 9.5);
        long strictId = mapper.readTree(send(post("/api/recruiters/jobs"), r, strict).andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + strictId + "/status"), r, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        Account student = newStudent(qualified());

        // Other open jobs may already exist in the shared database, so assert only about THIS test's jobs.
        mvc.perform(get("/api/students/eligible-jobs").cookie(student.cookie()))
                .andExpect(jsonPath("$[?(@.job.id==" + open + ")]", hasSize(1)))
                .andExpect(jsonPath("$[?(@.job.id==" + strictId + ")]", hasSize(0)));
        long eligibleBefore = mapper.readTree(mvc.perform(get("/api/students/jobs/summary").cookie(student.cookie()))
                .andReturn().getResponse().getContentAsString()).get("eligibleJobs").asLong();

        apply(student, open);

        mvc.perform(get("/api/students/eligible-jobs").cookie(student.cookie()))
                .andExpect(jsonPath("$[?(@.job.id==" + open + ")]", hasSize(0)));   // applied jobs drop out of the list
        mvc.perform(get("/api/students/jobs/summary").cookie(student.cookie()))
                .andExpect(jsonPath("$.applications").value(1))
                .andExpect(jsonPath("$.eligibleJobs").value(eligibleBefore - 1));
    }

    // ---------------------------------------------------------------- applying

    @Test
    void eligibleStudentCanApplyOnceAndTheResumeVersionIsRecorded() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long jobId = createPublishedJob(r, "Apply here");

        long appId = mapper.readTree(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("APPLIED"))
                .andExpect(jsonPath("$.resumeVersion").value(1))
                .andExpect(jsonPath("$.jobTitle").value("Apply here"))
                .andExpect(jsonPath("$.history", hasSize(1)))
                .andExpect(jsonPath("$.history[0].toStatus").value("APPLIED"))
                .andExpect(jsonPath("$.internalNotes").doesNotExist())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();

        send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isConflict());     // duplicate
        assertEquals(1, applicationRepo.countByJobId(jobId));
        mvc.perform(get("/api/applications/me").cookie(student.cookie())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/students/jobs/" + jobId).cookie(student.cookie()))
                .andExpect(jsonPath("$.applicationId").value(appId)).andExpect(jsonPath("$.applicationStatus").value("APPLIED"));

        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(student.email()) && e.getTemplate().equals("APPLICATION_RECEIVED")));
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(r.email()) && e.getTemplate().equals("NEW_APPLICATION")));
    }

    @Test
    void theServerRefusesIneligibleApplicationsEvenIfTheClientIgnoresTheResult() throws Exception {
        Account r = newRecruiter();
        long jobId = createPublishedJob(r, "Strict");
        Account lowCgpa = newStudent(new StudentSpec("6.0", DEPT, 0, 2026, true, true, List.of("Java", "Spring Boot")));
        Account unverified = newStudent(new StudentSpec("8.0", DEPT, 0, 2026, false, true, List.of("Java", "Spring Boot")));

        send(post("/api/applications"), lowCgpa, Map.of("jobId", jobId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("Minimum CGPA")));
        send(post("/api/applications"), unverified, Map.of("jobId", jobId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("not been verified")));
        assertEquals(0, applicationRepo.countByJobId(jobId));
    }

    @Test
    void applyingNeedsAnActiveResume() throws Exception {
        Account r = newRecruiter();
        long jobId = createPublishedJob(r, "Needs resume");
        Account noResume = newStudent(new StudentSpec("8.4", DEPT, 0, 2026, true, false, List.of("Java", "Spring Boot")));
        send(post("/api/applications"), noResume, Map.of("jobId", jobId)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("resume")));
    }

    @Test
    void cannotApplyToDraftClosedOrMissingJobsOrAsANonStudent() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long draft = createJob(r, "Draft");
        long closed = createPublishedJob(r, "Closed");
        send(patch("/api/recruiters/jobs/" + closed + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());

        send(post("/api/applications"), student, Map.of("jobId", draft)).andExpect(status().isUnprocessableEntity());
        send(post("/api/applications"), student, Map.of("jobId", closed)).andExpect(status().isUnprocessableEntity());
        send(post("/api/applications"), student, Map.of("jobId", 999999999L)).andExpect(status().isNotFound());
        send(post("/api/applications"), student, Map.of()).andExpect(status().isBadRequest());
        send(post("/api/applications"), r, Map.of("jobId", draft)).andExpect(status().isForbidden());
        mvc.perform(post("/api/applications").cookie(student.cookie()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"jobId\":1}")).andExpect(status().isForbidden()); // no CSRF token
    }

    @Test
    void anExpiredDeadlineBlocksApplying() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long jobId = createPublishedJob(r, "Expiring");
        var job = jobsRepo().findById(jobId).orElseThrow();
        job.setApplicationDeadline(Instant.now().minus(1, ChronoUnit.HOURS));
        jobsRepo().saveAndFlush(job);
        send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("deadline")));
        // the expired job no longer appears in the browser (other open jobs in the shared database may)
        mvc.perform(get("/api/students/jobs").cookie(student.cookie()))
                .andExpect(jsonPath("$.items[?(@.job.id==" + jobId + ")]", hasSize(0)));
    }

    @Autowired com.campushire.repository.JobRepository jobRepository;

    private com.campushire.repository.JobRepository jobsRepo() {
        return jobRepository;
    }

    // ---------------------------------------------------------------- viewing applications

    @Test
    void onlyTheOwnerTheCompanysRecruitersAndAdminsCanViewAnApplication() throws Exception {
        Account r = newRecruiter();
        Account otherRecruiter = newRecruiter();
        Account admin = newAdmin();
        Account owner = newStudent(qualified());
        Account otherStudent = newStudent(qualified());
        long appId = apply(owner, createPublishedJob(r, "Viewable"));

        mvc.perform(get("/api/applications/" + appId).cookie(owner.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + appId).cookie(r.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + appId).cookie(admin.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + appId).cookie(otherStudent.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/applications/" + appId).cookie(otherRecruiter.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/applications/" + appId)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/applications/me").cookie(r.cookie())).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- the status machine

    @Test
    void recruiterMovesAnApplicationForwardAndEveryChangeIsRecorded() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Pipeline"));
        String url = "/api/applications/" + appId + "/status";

        send(patch(url), r, Map.of("status", "UNDER_REVIEW")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UNDER_REVIEW"));
        send(patch(url), r, Map.of("status", "SHORTLISTED", "remarks", "Strong projects")).andExpect(status().isOk())
                .andExpect(jsonPath("$.recruiterFeedback").value("Strong projects"));
        send(patch(url), r, Map.of("status", "TECHNICAL_INTERVIEW")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "HR_INTERVIEW")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "SELECTED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SELECTED"));

        assertEquals(6, historyRepo.findByApplicationIdInOrderByChangedAtAscIdAsc(List.of(appId)).size()); // APPLIED + 5 moves
        mvc.perform(get("/api/applications/" + appId).cookie(student.cookie()))
                .andExpect(jsonPath("$.history", hasSize(6)))
                .andExpect(jsonPath("$.history[1].changedByRole").value("RECRUITER"))
                .andExpect(jsonPath("$.allowedActions", hasItem("OFFER_ACCEPTED")));
    }

    @Test
    void invalidMovesAreRejectedAndRepeatedUpdatesNeverResendEmails() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Guarded"));
        String url = "/api/applications/" + appId + "/status";

        send(patch(url), r, Map.of("status", "SELECTED")).andExpect(status().isConflict());         // cannot skip straight to selected
        send(patch(url), r, Map.of("status", "HR_INTERVIEW")).andExpect(status().isConflict());
        send(patch(url), r, Map.of("status", "APPLIED")).andExpect(status().isConflict());          // same status
        send(patch(url), r, Map.of("status", "OFFER_ACCEPTED")).andExpect(status().isConflict());   // students' move
        send(patch(url), r, Map.of("status", "WITHDRAWN")).andExpect(status().isConflict());

        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isConflict());      // repeat: no change, no new email
        send(patch(url), r, Map.of("status", "UNDER_REVIEW")).andExpect(status().isConflict());     // cannot go backwards

        long shortlistedEmails = emailLogs.findAll().stream()
                .filter(e -> e.getToAddress().equals(student.email()) && e.getTemplate().equals("APPLICATION_SHORTLISTED")).count();
        assertEquals(1, shortlistedEmails);
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getSubject().equals("Congratulations! You have been shortlisted.")));
        assertEquals(2, historyRepo.findByApplicationIdInOrderByChangedAtAscIdAsc(List.of(appId)).size());
    }

    @Test
    void rejectionNeedsFeedbackWhichTheStudentSeesAndFinalStatesAreFinal() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Reject me"));
        String url = "/api/applications/" + appId + "/status";

        send(patch(url), r, Map.of("status", "REJECTED")).andExpect(status().isBadRequest());
        send(patch(url), r, Map.of("status", "REJECTED", "remarks", "Looking for more backend experience")).andExpect(status().isOk());
        mvc.perform(get("/api/applications/" + appId).cookie(student.cookie()))
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.recruiterFeedback").value("Looking for more backend experience"))
                .andExpect(jsonPath("$.allowedActions", hasSize(0)));
        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isConflict());
        send(patch(url), student, Map.of("status", "WITHDRAWN")).andExpect(status().isConflict());
    }

    @Test
    void studentsCanWithdrawButCannotMakeRecruiterMoves() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Withdraw"));
        String url = "/api/applications/" + appId + "/status";

        send(patch(url), student, Map.of("status", "SHORTLISTED")).andExpect(status().isConflict());   // self-promotion attempt
        send(patch(url), student, Map.of("status", "SELECTED")).andExpect(status().isConflict());
        send(patch(url), student, Map.of("status", "WITHDRAWN")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("WITHDRAWN"));
        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isConflict());          // recruiter cannot revive it
    }

    @Test
    void acceptingAnOfferMarksTheStudentPlaced() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Offer"));
        String url = "/api/applications/" + appId + "/status";
        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());
        send(patch(url), student, Map.of("status", "OFFER_ACCEPTED")).andExpect(status().isConflict());  // not selected yet
        send(patch(url), r, Map.of("status", "SELECTED")).andExpect(status().isOk());
        send(patch(url), student, Map.of("status", "OFFER_ACCEPTED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("OFFER_ACCEPTED"));
        mvc.perform(get("/api/students/me").cookie(student.cookie())).andExpect(jsonPath("$.placementStatus").value("PLACED"));
    }

    @Test
    void decliningAnOfferDoesNotMarkThemPlaced() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Decline"));
        String url = "/api/applications/" + appId + "/status";
        send(patch(url), r, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());
        send(patch(url), r, Map.of("status", "SELECTED")).andExpect(status().isOk());
        send(patch(url), student, Map.of("status", "OFFER_DECLINED")).andExpect(status().isOk());
        mvc.perform(get("/api/students/me").cookie(student.cookie())).andExpect(jsonPath("$.placementStatus").value("NOT_PLACED"));
    }

    @Test
    void statusChangesAreRestrictedByRoleAndCompany() throws Exception {
        Account r = newRecruiter();
        Account otherRecruiter = newRecruiter();
        Account pendingRecruiter = newRecruiter(CompanyStatus.PENDING);
        Account admin = newAdmin();
        Account owner = newStudent(qualified());
        Account otherStudent = newStudent(qualified());
        long appId = apply(owner, createPublishedJob(r, "Protected"));
        String url = "/api/applications/" + appId + "/status";

        send(patch(url), otherRecruiter, Map.of("status", "SHORTLISTED")).andExpect(status().isNotFound());
        send(patch(url), pendingRecruiter, Map.of("status", "SHORTLISTED")).andExpect(status().isForbidden());
        send(patch(url), otherStudent, Map.of("status", "WITHDRAWN")).andExpect(status().isNotFound());
        send(patch(url), admin, Map.of("status", "REJECTED", "remarks", "x")).andExpect(status().isForbidden());
        mvc.perform(patch(url).cookie(r.cookie()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SHORTLISTED\"}"))
                .andExpect(status().isForbidden()); // CSRF
        send(patch(url), r, Map.of("status", "NOT_A_STATUS")).andExpect(status().isBadRequest());
        send(patch("/api/applications/999999999/status"), r, Map.of("status", "SHORTLISTED")).andExpect(status().isNotFound());
        mvc.perform(get("/api/applications/" + appId).cookie(owner.cookie())).andExpect(jsonPath("$.status").value("APPLIED"));
    }

    @Test
    void internalNotesNeverReachStudents() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long appId = apply(student, createPublishedJob(r, "Notes"));
        var app = applicationRepo.findById(appId).orElseThrow();
        app.setInternalNotes("Salary expectation too high - do not mention");
        applicationRepo.saveAndFlush(app);

        mvc.perform(get("/api/applications/" + appId).cookie(student.cookie())).andExpect(content().string(not(containsString("Salary expectation"))));
        mvc.perform(get("/api/applications/me").cookie(student.cookie())).andExpect(content().string(not(containsString("Salary expectation"))));
        mvc.perform(get("/api/applications/" + appId).cookie(r.cookie())).andExpect(jsonPath("$.internalNotes").value("Salary expectation too high - do not mention"));
    }

    // ---------------------------------------------------------------- recruiter dashboard summary

    @Test
    void recruiterSummaryCountsOnlyTheirOwnCompanyAndZeroFillsEveryStatus() throws Exception {
        Account r = newRecruiter();
        Account other = newRecruiter();
        mvc.perform(get("/api/recruiters/jobs/summary").cookie(r.cookie())).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalJobs").value(0)).andExpect(jsonPath("$.totalApplications").value(0))
                .andExpect(jsonPath("$.jobsByStatus.DRAFT").value(0)).andExpect(jsonPath("$.jobsByStatus.PUBLISHED").value(0))
                .andExpect(jsonPath("$.applicationsByStatus.SHORTLISTED").value(0));

        createJob(r, "Draft one");
        long live = createPublishedJob(r, "Live one");
        createPublishedJob(other, "Someone else's job");
        long a1 = apply(newStudent(qualified()), live);
        apply(newStudent(qualified()), live);
        send(patch("/api/applications/" + a1 + "/status"), r, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());

        mvc.perform(get("/api/recruiters/jobs/summary").cookie(r.cookie()))
                .andExpect(jsonPath("$.totalJobs").value(2))
                .andExpect(jsonPath("$.jobsByStatus.DRAFT").value(1))
                .andExpect(jsonPath("$.jobsByStatus.PUBLISHED").value(1))
                .andExpect(jsonPath("$.totalApplications").value(2))
                .andExpect(jsonPath("$.applicationsByStatus.APPLIED").value(1))
                .andExpect(jsonPath("$.applicationsByStatus.SHORTLISTED").value(1));
        mvc.perform(get("/api/recruiters/jobs/summary").cookie(other.cookie()))
                .andExpect(jsonPath("$.totalJobs").value(1)).andExpect(jsonPath("$.totalApplications").value(0));
        mvc.perform(get("/api/recruiters/jobs/summary").cookie(newStudent(qualified()).cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/jobs/summary")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- admin monitoring

    @Test
    void adminsCanMonitorAndCloseJobsButNotPublishThem() throws Exception {
        Account admin = newAdmin();
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long id = createPublishedJob(r, "Monitored Role");

        mvc.perform(get("/api/admin/jobs").param("q", "monitored").cookie(admin.cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].companyName").exists());
        mvc.perform(get("/api/admin/jobs").param("status", "PUBLISHED").cookie(admin.cookie())).andExpect(status().isOk());
        mvc.perform(get("/api/admin/jobs").param("status", "BOGUS").cookie(admin.cookie())).andExpect(status().isBadRequest());

        send(patch("/api/admin/jobs/" + id + "/status"), admin, Map.of("status", "PUBLISHED")).andExpect(status().isBadRequest());
        send(patch("/api/admin/jobs/" + id + "/status"), admin, Map.of("status", "CLOSED")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CLOSED"));
        send(post("/api/applications"), student, Map.of("jobId", id)).andExpect(status().isUnprocessableEntity());

        mvc.perform(get("/api/admin/jobs").cookie(student.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/jobs").cookie(r.cookie())).andExpect(status().isForbidden());
        send(patch("/api/admin/jobs/" + id + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- saved jobs, search, similar jobs, companies, duplicate

    private long createPublishedJob(Account recruiter, Map<String, Object> body) throws Exception {
        long id = mapper.readTree(send(post("/api/recruiters/jobs"), recruiter, body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private Map<String, Object> jobWith(String title, int salaryMax, List<String> skills) {
        Map<String, Object> m = jobBody(title);
        m.put("salaryMinLpa", 1);
        m.put("salaryMaxLpa", salaryMax);
        m.put("requiredSkills", skills);
        return m;
    }

    @Test
    void studentsCanSaveAndUnsaveJobsAndSeeThemInTheirSavedList() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        Account other = newStudent(qualified());
        long id = createPublishedJob(r, "Saveable Role");

        mvc.perform(get("/api/students/saved-jobs").cookie(student.cookie())).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        act(put("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNoContent());
        act(put("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNoContent()); // saving twice is harmless

        mvc.perform(get("/api/students/saved-jobs").cookie(student.cookie()))
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].job.title").value("Saveable Role"))
                .andExpect(jsonPath("$[0].saved").value(true));
        mvc.perform(get("/api/students/jobs").param("q", "saveable").cookie(student.cookie())).andExpect(jsonPath("$.items[0].saved").value(true));
        mvc.perform(get("/api/students/jobs/" + id).cookie(student.cookie())).andExpect(jsonPath("$.saved").value(true));
        // a bookmark belongs to one student
        mvc.perform(get("/api/students/jobs/" + id).cookie(other.cookie())).andExpect(jsonPath("$.saved").value(false));
        mvc.perform(get("/api/students/saved-jobs").cookie(other.cookie())).andExpect(jsonPath("$", hasSize(0)));

        act(delete("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNoContent());
        act(delete("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNoContent());
        mvc.perform(get("/api/students/saved-jobs").cookie(student.cookie())).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/students/jobs/" + id).cookie(student.cookie())).andExpect(jsonPath("$.saved").value(false));
    }

    @Test
    void onlyOpenJobsCanBeSavedAndClosedOnesStayInTheSavedList() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long draft = createJob(r, "Hidden Draft");
        act(put("/api/students/jobs/" + draft + "/save"), student).andExpect(status().isNotFound());
        act(put("/api/students/jobs/999999999/save"), student).andExpect(status().isNotFound());

        long id = createPublishedJob(r, "Soon Closed");
        act(put("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNoContent());
        send(patch("/api/recruiters/jobs/" + id + "/status"), r, Map.of("status", "CLOSED")).andExpect(status().isOk());
        mvc.perform(get("/api/students/saved-jobs").cookie(student.cookie()))
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].job.status").value("CLOSED"));
        act(put("/api/students/jobs/" + id + "/save"), student).andExpect(status().isNotFound()); // cannot newly save a closed job
    }

    @Test
    void savingIsForStudentsOnly() throws Exception {
        Account r = newRecruiter();
        long id = createPublishedJob(r, "Student Only");
        act(put("/api/students/jobs/" + id + "/save"), r).andExpect(status().isForbidden());
        act(put("/api/students/jobs/" + id + "/save"), newAdmin()).andExpect(status().isForbidden());
        mvc.perform(put("/api/students/jobs/" + id + "/save").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/students/saved-jobs").cookie(r.cookie())).andExpect(status().isForbidden());
    }

    @Test
    void browsingCanSortAndFilterBySalaryAndFreshness() throws Exception {
        Account r = newRecruiter();
        Account student = newStudent(qualified());
        long low = createPublishedJob(r, jobWith("Sortable Low", 5, List.of("Java")));
        long high = createPublishedJob(r, jobWith("Sortable High", 30, List.of("Java")));
        long mid = createPublishedJob(r, jobWith("Sortable Mid", 15, List.of("Java")));

        mvc.perform(get("/api/students/jobs").param("q", "sortable").param("sort", "salary").cookie(student.cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items", hasSize(3)))
                .andExpect(jsonPath("$.items[0].job.id").value((int) high)).andExpect(jsonPath("$.items[1].job.id").value((int) mid))
                .andExpect(jsonPath("$.items[2].job.id").value((int) low));
        mvc.perform(get("/api/students/jobs").param("q", "sortable").param("sort", "newest").cookie(student.cookie()))
                .andExpect(jsonPath("$.items[0].job.id").value((int) mid)).andExpect(jsonPath("$.items[2].job.id").value((int) low));
        mvc.perform(get("/api/students/jobs").param("q", "sortable").cookie(student.cookie())).andExpect(jsonPath("$.items", hasSize(3)));

        mvc.perform(get("/api/students/jobs").param("q", "sortable").param("minSalary", "10").cookie(student.cookie()))
                .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.items[*].job.title", not(hasItem("Sortable Low"))));
        mvc.perform(get("/api/students/jobs").param("q", "sortable").param("minSalary", "100").cookie(student.cookie()))
                .andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/students/jobs").param("q", "sortable").param("postedWithinDays", "1").cookie(student.cookie()))
                .andExpect(jsonPath("$.items", hasSize(3)));

        mvc.perform(get("/api/students/jobs").param("sort", "sideways").cookie(student.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/students/jobs").param("minSalary", "-1").cookie(student.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/students/jobs").param("minSalary", "5000").cookie(student.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/students/jobs").param("postedWithinDays", "0").cookie(student.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/students/jobs").param("postedWithinDays", "400").cookie(student.cookie())).andExpect(status().isBadRequest());
    }

    @Test
    void similarJobsShareSkillsOrCompanyAndNeverIncludeTheJobItself() throws Exception {
        Account r = newRecruiter();
        Account other = newRecruiter();
        Account student = newStudent(qualified());
        long base = createPublishedJob(r, jobWith("Base Java Role", 10, List.of("Java", "Spring Boot")));
        long sameSkills = createPublishedJob(other, jobWith("Other Java Role", 10, List.of("Java", "Spring Boot")));
        createPublishedJob(other, jobWith("Unrelated Painter", 10, List.of("Painting")));
        long draft = createJob(r, jobWith("Draft Java Role", 10, List.of("Java", "Spring Boot")).get("title").toString());

        String body = mvc.perform(get("/api/students/jobs/" + base + "/similar").cookie(student.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var ids = mapper.readTree(body).findValues("id").stream().map(n -> n.asLong()).toList();
        assertTrue(ids.contains(sameSkills), "a job with the same required skills is similar");
        assertTrue(!ids.contains(base), "the job itself is never listed");
        assertTrue(!ids.contains(draft), "drafts are never listed");
        assertTrue(!body.contains("Unrelated Painter"), "a job sharing nothing is not similar");

        mvc.perform(get("/api/students/jobs/" + draft + "/similar").cookie(student.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/jobs/" + base + "/similar").cookie(r.cookie())).andExpect(status().isForbidden());
    }

    @Test
    void companyDirectoryListsApprovedCompaniesWithTheirOpenJobsOnly() throws Exception {
        Account r = newRecruiter();
        Account pending = newRecruiter(CompanyStatus.PENDING);
        Account student = newStudent(qualified());
        long id = createPublishedJob(r, "Directory Role");
        createJob(r, "Directory Draft");
        String companyName = mapper.readTree(mvc.perform(get("/api/students/jobs/" + id).cookie(student.cookie())).andReturn().getResponse()
                .getContentAsString()).get("job").get("companyName").asText();
        long companyId = mapper.readTree(mvc.perform(get("/api/students/jobs/" + id).cookie(student.cookie())).andReturn().getResponse()
                .getContentAsString()).get("job").get("companyId").asLong();
        long pendingCompanyId = recruiterProfiles.findByUserId(pending.userId()).orElseThrow().getCompany().getId();

        String list = mvc.perform(get("/api/students/companies").param("q", companyName).cookie(student.cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].name").value(companyName)).andExpect(jsonPath("$.items[0].openJobs").value(1))
                .andReturn().getResponse().getContentAsString();
        assertTrue(!list.contains("emailDomain") && !list.contains("reviewRemarks"), "internal company fields stay private");
        String pendingName = recruiterProfiles.findByUserId(pending.userId()).orElseThrow().getCompany().getName();
        mvc.perform(get("/api/students/companies").param("q", pendingName).cookie(student.cookie())).andExpect(jsonPath("$.items", hasSize(0)));

        mvc.perform(get("/api/students/companies/" + companyId).cookie(student.cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.company.name").value(companyName))
                .andExpect(jsonPath("$.jobs", hasSize(1))).andExpect(jsonPath("$.jobs[0].job.title").value("Directory Role"))
                .andExpect(jsonPath("$.jobs[0].eligibility.status").value("ELIGIBLE"));
        mvc.perform(get("/api/students/companies/" + pendingCompanyId).cookie(student.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/companies/999999999").cookie(student.cookie())).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/companies").cookie(r.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/students/companies")).andExpect(status().isUnauthorized());
    }

    @Test
    void recruitersCanDuplicateAJobIntoANewDraft() throws Exception {
        Account r = newRecruiter();
        Account other = newRecruiter();
        long id = createPublishedJob(r, "Original Role");

        String copy = act(post("/api/recruiters/jobs/" + id + "/duplicate"), r).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT")).andExpect(jsonPath("$.title").value("Original Role (copy)"))
                .andExpect(jsonPath("$.requiredSkills", hasItem("Java"))).andExpect(jsonPath("$.preferredSkills", hasItem("Docker")))
                .andExpect(jsonPath("$.rounds", hasSize(3))).andExpect(jsonPath("$.openings").value(5))
                .andExpect(jsonPath("$.applicationCount").value(0)).andReturn().getResponse().getContentAsString();
        long copyId = mapper.readTree(copy).get("id").asLong();
        assertTrue(copyId != id);
        // the original is untouched and the copy is invisible to students until it is published
        mvc.perform(get("/api/recruiters/jobs/" + id).cookie(r.cookie())).andExpect(jsonPath("$.status").value("PUBLISHED")).andExpect(jsonPath("$.title").value("Original Role"));
        mvc.perform(get("/api/students/jobs").param("q", "(copy)").cookie(newStudent(qualified()).cookie())).andExpect(jsonPath("$.items", hasSize(0)));

        // another company cannot copy it, and a student or anonymous caller cannot copy anything
        act(post("/api/recruiters/jobs/" + id + "/duplicate"), other).andExpect(status().isNotFound());
        act(post("/api/recruiters/jobs/" + id + "/duplicate"), newStudent(qualified())).andExpect(status().isForbidden());
        mvc.perform(post("/api/recruiters/jobs/" + id + "/duplicate").with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void duplicatingAnExpiredJobMovesTheDeadlineAheadSoTheCopyIsValid() throws Exception {
        Account r = newRecruiter();
        long id = createPublishedJob(r, "Old Role");
        var job = jobsRepo.findById(id).orElseThrow();
        job.setApplicationDeadline(Instant.now().minus(3, ChronoUnit.DAYS));
        jobsRepo.saveAndFlush(job);

        String deadline = mapper.readTree(act(post("/api/recruiters/jobs/" + id + "/duplicate"), r).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("applicationDeadline").asText();
        assertTrue(Instant.parse(deadline).isAfter(Instant.now().plus(25, ChronoUnit.DAYS)));
    }
}
