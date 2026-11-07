package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.ExamLifecycleService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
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

/** The online exam round, end to end: build, publish, assign, take, mark, close, decide. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ExamsIntegrationTest {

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
    @Autowired EmailLogRepository emailLogs;
    @Autowired ExamRepository examRepo;
    @Autowired ExamAttemptRepository attemptRepo;
    @Autowired ExamLifecycleService lifecycle;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- helpers (accounts, jobs, applications)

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

    private Account newStudent() throws Exception {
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
        profile.put("cgpa", 8.4);
        profile.put("activeBacklogs", 0);
        profile.put("backlogHistory", 0);
        send(put("/api/students/me"), a, profile).andExpect(status().isOk());
        send(put("/api/students/skills"), a, Map.of("skills", List.of("Java", "Spring Boot", "MySQL").stream()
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

    private long createPublishedJob(Account recruiter, String title) throws Exception {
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
        m.put("applicationDeadline", Instant.now().plus(30, ChronoUnit.DAYS));
        m.put("requiredSkills", List.of("Java", "Spring Boot"));
        m.put("preferredSkills", List.of());
        m.put("rounds", List.of(Map.of("roundType", "ASSESSMENT", "description", "Online test")));
        long id = body(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated())).get("id").asLong();
        send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        return id;
    }

    private long apply(Account student, long jobId) throws Exception {
        return body(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())).get("id").asLong();
    }

    private void shortlist(Account recruiter, long applicationId) throws Exception {
        send(patch("/api/applications/" + applicationId + "/status"), recruiter, Map.of("status", "SHORTLISTED")).andExpect(status().isOk());
    }

    private ApplicationStatus appStatus(long applicationId) {
        return applicationRepo.findById(applicationId).orElseThrow().getStatus();
    }

    private long mails(String template, String to) {
        return emailLogs.findAll().stream().filter(e -> template.equals(e.getTemplate()) && to.equalsIgnoreCase(e.getToAddress())).count();
    }

    // ---------------------------------------------------------------- helpers (exams)

    /** "*" in front of an option marks it correct. */
    private Map<String, Object> q(String prompt, String kind, int marks, String topic, String... opts) {
        List<Map<String, Object>> options = new ArrayList<>();
        for (String o : opts) {
            options.add(Map.of("label", o.startsWith("*") ? o.substring(1) : o, "correct", o.startsWith("*")));
        }
        return new LinkedHashMap<>(Map.of("topic", topic, "prompt", prompt, "kind", kind, "marks", marks, "options", options));
    }

    /** 6 marks in total: 2 + 3 + 1. */
    private List<Map<String, Object>> standardQuestions() {
        return List.of(
                q("What is 2+2?", "SINGLE", 2, "Aptitude", "*4", "5", "6"),
                q("Pick the primes", "MULTIPLE", 3, "Aptitude", "*2", "*3", "4", "6"),
                q("Which is a Java keyword?", "SINGLE", 1, "Technical", "*class", "print"));
    }

    private Map<String, Object> examBody(long jobId, List<Map<String, Object>> questions, double negative) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("jobId", jobId);
        m.put("title", "Backend online test");
        m.put("instructions", "Read every question carefully.");
        m.put("durationMinutes", 30);
        m.put("passPercent", 50);
        m.put("negativeMarking", negative);
        m.put("shuffle", true);
        m.put("opensAt", Instant.now().minus(1, ChronoUnit.HOURS));
        m.put("closesAt", Instant.now().plus(2, ChronoUnit.DAYS));
        m.put("questions", questions);
        return m;
    }

    private long createExam(Account recruiter, long jobId, double negative) throws Exception {
        return body(send(post("/api/recruiters/exams"), recruiter, examBody(jobId, standardQuestions(), negative)).andExpect(status().isCreated()))
                .get("id").asLong();
    }

    private void publish(Account recruiter, long examId) throws Exception {
        send(post("/api/recruiters/exams/" + examId + "/publish"), recruiter, Map.of()).andExpect(status().isOk());
    }

    /** The recruiter's view of the exam, used to look up which option ids are right. */
    private JsonNode examView(Account recruiter, long examId) throws Exception {
        return body(act(get("/api/recruiters/exams/" + examId), recruiter).andExpect(status().isOk()));
    }

    private long questionId(JsonNode view, String prompt) {
        for (JsonNode qn : view.get("questions")) {
            if (prompt.equals(qn.get("prompt").asText())) {
                return qn.get("id").asLong();
            }
        }
        throw new AssertionError("no question: " + prompt);
    }

    private List<Long> optionIds(JsonNode view, String prompt, boolean correct) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode qn : view.get("questions")) {
            if (prompt.equals(qn.get("prompt").asText())) {
                for (JsonNode o : qn.get("options")) {
                    if (o.get("correct").asBoolean() == correct) {
                        ids.add(o.get("id").asLong());
                    }
                }
            }
        }
        return ids;
    }

    private void answer(Account student, long examId, long questionId, List<Long> optionIds) throws Exception {
        send(put("/api/students/exams/" + examId + "/answers"), student, Map.of("questionId", questionId, "optionIds", optionIds)).andExpect(status().isOk());
    }

    private void start(Account student, long examId) throws Exception {
        send(post("/api/students/exams/" + examId + "/start"), student, Map.of()).andExpect(status().isOk());
    }

    private JsonNode submit(Account student, long examId) throws Exception {
        return body(send(post("/api/students/exams/" + examId + "/submit"), student, Map.of()).andExpect(status().isOk()));
    }

    /** Answers every question correctly. */
    private void takePerfectly(Account student, long examId, JsonNode view) throws Exception {
        start(student, examId);
        for (JsonNode qn : view.get("questions")) {
            answer(student, examId, qn.get("id").asLong(), optionIds(view, qn.get("prompt").asText(), true));
        }
    }

    /** Answers every question wrongly. */
    private void takeBadly(Account student, long examId, JsonNode view) throws Exception {
        start(student, examId);
        for (JsonNode qn : view.get("questions")) {
            answer(student, examId, qn.get("id").asLong(), optionIds(view, qn.get("prompt").asText(), false).subList(0, 1));
        }
    }

    private JsonNode results(Account recruiter, long examId) throws Exception {
        return body(act(get("/api/recruiters/exams/" + examId + "/results"), recruiter).andExpect(status().isOk()));
    }

    private JsonNode row(JsonNode results, String email) {
        for (JsonNode r : results.get("rows")) {
            if (email.equalsIgnoreCase(r.get("studentEmail").asText())) {
                return r;
            }
        }
        throw new AssertionError("no row for " + email);
    }

    // ---------------------------------------------------------------- building an exam

    @Test
    void anExamNeedsValidQuestionsAndAJobOfTheRecruitersOwnCompany() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");

        send(post("/api/recruiters/exams"), hr, examBody(job, List.of(q("Two right?", "SINGLE", 1, "General", "*a", "*b")), 0))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("exactly one correct")));
        send(post("/api/recruiters/exams"), hr, examBody(job, List.of(q("None right?", "MULTIPLE", 1, "General", "a", "b")), 0))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("at least one correct")));
        send(post("/api/recruiters/exams"), hr, examBody(job, List.of(q("Same?", "SINGLE", 1, "General", "*a", "A")), 0))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("same text")));
        send(post("/api/recruiters/exams"), hr, examBody(job, List.of(q("One option", "SINGLE", 1, "General", "*a")), 0))
                .andExpect(status().isBadRequest());
        send(post("/api/recruiters/exams"), hr, examBody(job, List.of(q("Bad kind", "ESSAY", 1, "General", "*a", "b")), 0))
                .andExpect(status().isBadRequest());

        Map<String, Object> shortWindow = examBody(job, standardQuestions(), 0);
        shortWindow.put("durationMinutes", 240);
        shortWindow.put("opensAt", Instant.now());
        shortWindow.put("closesAt", Instant.now().plus(1, ChronoUnit.HOURS));
        send(post("/api/recruiters/exams"), hr, shortWindow).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("at least as long")));

        Map<String, Object> backwards = examBody(job, standardQuestions(), 0);
        backwards.put("closesAt", Instant.now().minus(5, ChronoUnit.DAYS));
        send(post("/api/recruiters/exams"), hr, backwards).andExpect(status().isBadRequest());

        Account other = newRecruiter();
        send(post("/api/recruiters/exams"), other, examBody(job, standardQuestions(), 0)).andExpect(status().isNotFound());

        long exam = createExam(hr, job, 0);
        send(post("/api/recruiters/exams"), hr, examBody(job, standardQuestions(), 0)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("already has an online exam")));

        Account pending = newRecruiter(CompanyStatus.PENDING);
        send(post("/api/recruiters/exams"), pending, examBody(job, standardQuestions(), 0)).andExpect(status().isForbidden());
        act(get("/api/recruiters/exams/" + exam), other).andExpect(status().isNotFound());
    }

    @Test
    void aDraftCanBeEditedAndDeletedButAPublishedExamIsFrozen() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        long exam = createExam(hr, job, 0);

        JsonNode draft = examView(hr, exam);
        assertEquals("DRAFT", draft.get("status").asText());
        assertEquals(3, draft.get("questionCount").asInt());
        assertEquals(6, draft.get("totalMarks").asInt());

        Map<String, Object> edited = examBody(job, List.of(q("Only one now", "SINGLE", 5, "General", "*x", "y")), 0.25);
        edited.put("title", "Renamed test");
        send(put("/api/recruiters/exams/" + exam), hr, edited).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Renamed test")).andExpect(jsonPath("$.questionCount").value(1))
                .andExpect(jsonPath("$.totalMarks").value(5)).andExpect(jsonPath("$.questions", hasSize(1)));

        send(put("/api/recruiters/exams/" + exam), hr, examBody(job + 1, standardQuestions(), 0)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("cannot be changed")));

        send(put("/api/recruiters/exams/" + exam), hr, examBody(job, standardQuestions(), 0)).andExpect(status().isOk());
        publish(hr, exam);
        send(put("/api/recruiters/exams/" + exam), hr, examBody(job, standardQuestions(), 0)).andExpect(status().isConflict());
        act(delete("/api/recruiters/exams/" + exam), hr).andExpect(status().isConflict());
        send(post("/api/recruiters/exams/" + exam + "/publish"), hr, Map.of()).andExpect(status().isConflict());

        long job2 = createPublishedJob(hr, "Data Engineer");
        long exam2 = createExam(hr, job2, 0);
        act(delete("/api/recruiters/exams/" + exam2), hr).andExpect(status().isNoContent());
        act(get("/api/recruiters/exams/" + exam2), hr).andExpect(status().isNotFound());
    }

    @Test
    void anExamNeedsQuestionsAndAFutureClosingTimeToBePublished() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        long empty = body(send(post("/api/recruiters/exams"), hr, examBody(job, List.of(), 0)).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/recruiters/exams/" + empty + "/publish"), hr, Map.of()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("at least one question")));

        send(put("/api/recruiters/exams/" + empty), hr, examBody(job, standardQuestions(), 0)).andExpect(status().isOk());
        Exam e = examRepo.findById(empty).orElseThrow();
        e.setOpensAt(Instant.now().minus(3, ChronoUnit.DAYS));
        e.setClosesAt(Instant.now().minus(2, ChronoUnit.DAYS));
        examRepo.saveAndFlush(e);
        send(post("/api/recruiters/exams/" + empty + "/publish"), hr, Map.of()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("closing time has already passed")));
    }

    // ---------------------------------------------------------------- the "every eligible student" rule

    @Test
    void publishingGivesTheExamToEveryShortlistedStudentAndToNobodyElse() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s1 = newStudent();
        Account s2 = newStudent();
        Account s3 = newStudent();
        long a1 = apply(s1, job);
        long a2 = apply(s2, job);
        long a3 = apply(s3, job);
        shortlist(hr, a1);
        shortlist(hr, a2); // s3 only applied
        long exam = createExam(hr, job, 0);

        JsonNode before = examView(hr, exam);
        assertEquals(2, before.get("stats").get("eligible").asInt(), "the draft already says how many will get it");
        assertEquals(0, before.get("stats").get("assigned").asInt());
        assertEquals(ApplicationStatus.SHORTLISTED, appStatus(a1));

        publish(hr, exam);

        JsonNode after = examView(hr, exam);
        assertEquals("PUBLISHED", after.get("status").asText());
        assertEquals(2, after.get("stats").get("assigned").asInt());
        assertEquals(2, after.get("stats").get("notStarted").asInt());
        assertEquals(ApplicationStatus.ASSESSMENT, appStatus(a1), "shortlisted candidates move to the assessment stage");
        assertEquals(ApplicationStatus.ASSESSMENT, appStatus(a2));
        assertEquals(ApplicationStatus.APPLIED, appStatus(a3));

        assertEquals(1, mails("EXAM_ASSIGNED", s1.email()));
        assertEquals(1, mails("EXAM_ASSIGNED", s2.email()));
        assertEquals(0, mails("EXAM_ASSIGNED", s3.email()));
        assertEquals(1, mails("APPLICATION_SHORTLISTED", s1.email()), "the shortlist email goes out as before");

        act(get("/api/students/exams"), s1).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].state").value("OPEN")).andExpect(jsonPath("$[0].jobTitle").value("Backend Engineer"))
                .andExpect(jsonPath("$[0].questionCount").value(3)).andExpect(jsonPath("$[0].totalMarks").value(6));
        act(get("/api/students/exams"), s3).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        act(get("/api/students/exams/" + exam), s3).andExpect(status().isNotFound());
        send(post("/api/students/exams/" + exam + "/start"), s3, Map.of()).andExpect(status().isNotFound());

        // publishing again, or the history, never duplicates anything
        assertEquals(2, attemptRepo.findByExamIdOrderByIdAsc(exam).size());
    }

    @Test
    void someoneShortlistedAfterPublishingGetsTheExamStraightAway() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        assertEquals(0, examView(hr, exam).get("stats").get("assigned").asInt());

        Account late = newStudent();
        long app = apply(late, job);
        act(get("/api/students/exams"), late).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        shortlist(hr, app);

        assertEquals(ApplicationStatus.ASSESSMENT, appStatus(app));
        assertEquals(1, mails("EXAM_ASSIGNED", late.email()));
        assertEquals(1, mails("APPLICATION_SHORTLISTED", late.email()));
        act(get("/api/students/exams"), late).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].state").value("OPEN"));
        assertEquals(1, examView(hr, exam).get("stats").get("assigned").asInt());
    }

    @Test
    void shortlistingForAJobWithoutAnOpenExamBehavesAsBefore() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        long app = apply(s, job);
        createExam(hr, job, 0); // still a draft
        shortlist(hr, app);
        assertEquals(ApplicationStatus.SHORTLISTED, appStatus(app));
        assertEquals(0, mails("EXAM_ASSIGNED", s.email()));
        act(get("/api/students/exams"), s).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    // ---------------------------------------------------------------- taking the exam

    @Test
    void aStudentTakesTheExamAndIsMarkedWithNegativeMarking() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        Account never = newStudent(); // assigned the exam but never opens it
        shortlist(hr, apply(never, job));
        long exam = createExam(hr, job, 0.5);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);

        String paper = send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk())
                .andExpect(jsonPath("$.questions", hasSize(3))).andExpect(jsonPath("$.durationMinutes").value(30))
                .andReturn().getResponse().getContentAsString();
        assertFalse(paper.toLowerCase().contains("correct"), "the paper must never say which option is right");
        act(get("/api/students/exams"), s).andExpect(jsonPath("$[0].state").value("IN_PROGRESS"));

        // Q1 right (+2), Q2 half right (wrong: 3 * 0.5 = -1.5), Q3 left blank
        answer(s, exam, questionId(view, "What is 2+2?"), optionIds(view, "What is 2+2?", true));
        answer(s, exam, questionId(view, "Pick the primes"), optionIds(view, "Pick the primes", true).subList(0, 1));

        JsonNode done = submit(s, exam);
        assertEquals("SUBMITTED", done.get("state").asText());
        assertEquals(0.5, done.get("score").asDouble(), 0.001);
        assertEquals(6.0, done.get("maxScore").asDouble(), 0.001);
        assertEquals(8.33, done.get("percent").asDouble(), 0.001);
        assertFalse(done.get("passed").asBoolean());
        assertEquals(1, mails("EXAM_SUBMITTED", s.email()));

        // submitting again changes nothing and sends nothing more
        assertEquals(0.5, submit(s, exam).get("score").asDouble(), 0.001);
        assertEquals(1, mails("EXAM_SUBMITTED", s.email()));
        send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isConflict());
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", questionId(view, "What is 2+2?"), "optionIds", List.of()))
                .andExpect(status().isConflict());

        JsonNode r = row(results(hr, exam), s.email());
        assertEquals("SUBMITTED", r.get("status").asText());
        assertFalse(r.get("passed").asBoolean());
        assertEquals(2, r.get("topics").size());
        assertEquals("Aptitude", r.get("topics").get(0).get("topic").asText());
        assertEquals(0.5, r.get("topics").get(0).get("earned").asDouble(), 0.001);
        assertEquals(5, r.get("topics").get(0).get("max").asInt());

        // topicScores: per topic score (never below zero), max and percent; empty for an attempt that was never submitted
        Account admin = newAdmin();
        JsonNode adminResults = body(act(get("/api/admin/exams/" + exam + "/results"), admin).andExpect(status().isOk()));
        for (JsonNode seen : List.of(r, row(adminResults, s.email()))) {
            JsonNode scores = seen.get("topicScores");
            assertEquals(2, scores.size());
            assertEquals("Aptitude", scores.get(0).get("topic").asText());
            assertEquals(0.5, scores.get(0).get("score").asDouble(), 0.001);
            assertEquals(5, scores.get(0).get("max").asInt());
            assertEquals(10.0, scores.get(0).get("percent").asDouble(), 0.001);
            assertEquals("Technical", scores.get(1).get("topic").asText());
            assertEquals(0.0, scores.get(1).get("score").asDouble(), 0.001);
            assertEquals(1, scores.get(1).get("max").asInt());
            assertEquals(0.0, scores.get(1).get("percent").asDouble(), 0.001);
        }
        assertEquals("NOT_STARTED", row(results(hr, exam), never.email()).get("status").asText());
        assertEquals(0, row(results(hr, exam), never.email()).get("topicScores").size());
        assertEquals(0, row(adminResults, never.email()).get("topicScores").size());
    }

    @Test
    void aPerfectPaperPassesAndRefreshingKeepsTheSameOrderAndAnswers() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0.25);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);

        JsonNode first = body(send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk()));
        answer(s, exam, questionId(view, "What is 2+2?"), optionIds(view, "What is 2+2?", true));
        JsonNode again = body(send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk()));
        assertEquals(first.get("questions").toString(), again.get("questions").toString(), "same paper after a refresh");
        assertEquals(first.get("deadlineAt").asText(), again.get("deadlineAt").asText(), "the clock does not restart");
        assertEquals(1, again.get("answers").size());

        for (JsonNode qn : view.get("questions")) {
            answer(s, exam, qn.get("id").asLong(), optionIds(view, qn.get("prompt").asText(), true));
        }
        JsonNode done = submit(s, exam);
        assertEquals(100.0, done.get("percent").asDouble(), 0.001);
        assertTrue(done.get("passed").asBoolean());
    }

    @Test
    void answersAreCheckedAndTheTimerIsEnforcedByTheServer() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);
        long q1 = questionId(view, "What is 2+2?");

        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", q1, "optionIds", List.of(1))).andExpect(status().isConflict()); // not started
        start(s, exam);
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", 999999, "optionIds", List.of())).andExpect(status().isBadRequest());
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", q1, "optionIds", List.of(999999))).andExpect(status().isBadRequest());
        List<Long> wrongQuestionsOption = optionIds(view, "Which is a Java keyword?", true);
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", q1, "optionIds", wrongQuestionsOption)).andExpect(status().isBadRequest());
        List<Long> two = new ArrayList<>(optionIds(view, "What is 2+2?", true));
        two.addAll(optionIds(view, "What is 2+2?", false).subList(0, 1));
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", q1, "optionIds", two)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("only one")));
        answer(s, exam, q1, optionIds(view, "What is 2+2?", true));
        answer(s, exam, q1, List.of()); // clearing is allowed

        // the time runs out
        ExamAttempt a = attemptRepo.findByExamIdAndStudentId(exam, studentProfiles.findByUserId(s.userId()).orElseThrow().getId()).orElseThrow();
        a.setDeadlineAt(Instant.now().minusSeconds(60));
        attemptRepo.saveAndFlush(a);
        send(put("/api/students/exams/" + exam + "/answers"), s, Map.of("questionId", q1, "optionIds", optionIds(view, "What is 2+2?", true)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.fieldErrors[0].field").value("examTimeUp"));
        ExamAttempt done = attemptRepo.findById(a.getId()).orElseThrow();
        assertEquals(AttemptStatus.SUBMITTED, done.getStatus(), "what was saved is submitted when time is up");
        assertTrue(done.isAutoSubmitted());
        assertEquals(0.0, done.getScore().doubleValue(), 0.001, "the late answer was refused");
        assertFalse(done.getSubmittedAt().isAfter(done.getDeadlineAt()), "never counted as later than the deadline");
    }

    @Test
    void anAttemptThatRanOutOfTimeIsSubmittedWhenTheStudentComesBack() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);
        start(s, exam);
        answer(s, exam, questionId(view, "What is 2+2?"), optionIds(view, "What is 2+2?", true));
        ExamAttempt a = attemptRepo.findByExamIdAndStudentId(exam, studentProfiles.findByUserId(s.userId()).orElseThrow().getId()).orElseThrow();
        a.setDeadlineAt(Instant.now().minusSeconds(5));
        attemptRepo.saveAndFlush(a);

        act(get("/api/students/exams/" + exam), s).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("SUBMITTED"))
                .andExpect(jsonPath("$.score").value(2.0));
        assertTrue(attemptRepo.findById(a.getId()).orElseThrow().isAutoSubmitted());
    }

    @Test
    void theExamCannotBeStartedBeforeItOpensOrAfterItCloses() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        Map<String, Object> later = examBody(job, standardQuestions(), 0);
        later.put("opensAt", Instant.now().plus(1, ChronoUnit.DAYS));
        later.put("closesAt", Instant.now().plus(2, ChronoUnit.DAYS));
        long exam = body(send(post("/api/recruiters/exams"), hr, later).andExpect(status().isCreated())).get("id").asLong();
        publish(hr, exam);

        act(get("/api/students/exams"), s).andExpect(jsonPath("$[0].state").value("UPCOMING"));
        send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("not opened yet")));

        Exam e = examRepo.findById(exam).orElseThrow();
        e.setOpensAt(Instant.now().minus(2, ChronoUnit.DAYS));
        e.setClosesAt(Instant.now().minus(1, ChronoUnit.HOURS));
        examRepo.saveAndFlush(e);
        act(get("/api/students/exams"), s).andExpect(jsonPath("$[0].state").value("MISSED"));
        send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isConflict());
    }

    @Test
    void tabSwitchesAreCountedAndShownToTheRecruiter() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);

        send(post("/api/students/exams/" + exam + "/violations"), s, Map.of("type", "TAB_SWITCH")).andExpect(status().isOk())
                .andExpect(jsonPath("$.tabSwitches").value(0)); // not started: nothing to count
        start(s, exam);
        send(post("/api/students/exams/" + exam + "/violations"), s, Map.of("type", "TAB_SWITCH")).andExpect(jsonPath("$.tabSwitches").value(1));
        send(post("/api/students/exams/" + exam + "/violations"), s, Map.of("type", "TAB_SWITCH")).andExpect(jsonPath("$.tabSwitches").value(2));
        send(post("/api/students/exams/" + exam + "/violations"), s, Map.of("type", "COPY")).andExpect(status().isBadRequest());
        assertEquals(2, row(results(hr, exam), s.email()).get("tabSwitches").asInt());
    }

    // ---------------------------------------------------------------- who can see what

    @Test
    void examsAreWalledOffBetweenStudentsRecruitersAndTheOffice() throws Exception {
        Account hr = newRecruiter();
        Account otherHr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        Account stranger = newStudent();
        Account admin = newAdmin();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);

        act(get("/api/recruiters/exams/" + exam + "/results"), otherHr).andExpect(status().isNotFound());
        send(post("/api/recruiters/exams/" + exam + "/close"), otherHr, Map.of()).andExpect(status().isNotFound());
        act(get("/api/recruiters/exams"), otherHr).andExpect(jsonPath("$", hasSize(0)));
        act(get("/api/recruiters/exams"), s).andExpect(status().isForbidden());
        act(get("/api/students/exams"), hr).andExpect(status().isForbidden());
        act(get("/api/students/exams"), admin).andExpect(status().isForbidden());
        act(get("/api/admin/exams"), hr).andExpect(status().isForbidden());
        act(get("/api/admin/exams"), s).andExpect(status().isForbidden());
        mvc.perform(get("/api/students/exams")).andExpect(status().isUnauthorized());
        send(post("/api/students/exams/" + exam + "/start"), stranger, Map.of()).andExpect(status().isNotFound());
        act(get("/api/students/exams/" + exam), stranger).andExpect(status().isNotFound());

        String listed = act(get("/api/admin/exams"), admin).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(listed.contains("Backend online test") && listed.contains("Corp corp"), "the office sees every company's exams");
        String adminResults = act(get("/api/admin/exams/" + exam + "/results"), admin).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(adminResults.contains("\"correct\""), "the office never sees answers");
        act(get("/api/admin/exams/999999/results"), admin).andExpect(status().isNotFound());
    }

    @Test
    void aCandidateWhoIsRejectedBeforeStartingNoLongerSeesTheExam() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        long app = apply(s, job);
        shortlist(hr, app);
        long exam = createExam(hr, job, 0);
        publish(hr, exam);

        send(patch("/api/applications/" + app + "/status"), hr, Map.of("status", "REJECTED", "remarks", "Not a fit")).andExpect(status().isOk());
        act(get("/api/students/exams"), s).andExpect(jsonPath("$", hasSize(0)));
        act(get("/api/students/exams/" + exam), s).andExpect(status().isNotFound());
        send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isConflict());
    }

    // ---------------------------------------------------------------- closing, absence, deciding

    @Test
    void closingMarksAbsentTheStudentsWhoNeverCameAndTellsEveryone() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account present = newStudent();
        Account absent = newStudent();
        Account midway = newStudent();
        shortlist(hr, apply(present, job));
        shortlist(hr, apply(absent, job));
        shortlist(hr, apply(midway, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);
        takePerfectly(present, exam, view);
        submit(present, exam);
        start(midway, exam);
        answer(midway, exam, questionId(view, "What is 2+2?"), optionIds(view, "What is 2+2?", true));

        act(get("/api/admin/exams"), newAdmin()).andExpect(status().isOk());
        send(post("/api/recruiters/exams/" + exam + "/close"), hr, Map.of()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLOSED")).andExpect(jsonPath("$.stats.absent").value(1))
                .andExpect(jsonPath("$.stats.submitted").value(2)).andExpect(jsonPath("$.stats.inProgress").value(0));
        send(post("/api/recruiters/exams/" + exam + "/close"), hr, Map.of()).andExpect(status().isConflict());

        assertEquals(1, mails("EXAM_MISSED", absent.email()));
        assertEquals(0, mails("EXAM_MISSED", present.email()));
        assertEquals(1, mails("EXAM_SUBMITTED", midway.email()), "someone still writing is submitted with what they had");
        assertEquals(1, mails("EXAM_SUMMARY", hr.email()));

        act(get("/api/students/exams/" + exam), absent).andExpect(jsonPath("$.state").value("MISSED"));
        send(post("/api/students/exams/" + exam + "/start"), absent, Map.of()).andExpect(status().isConflict());
        send(put("/api/students/exams/" + exam + "/answers"), midway, Map.of("questionId", questionId(view, "What is 2+2?"), "optionIds", List.of()))
                .andExpect(status().isConflict());

        JsonNode res = results(hr, exam);
        assertEquals(3, res.get("summary").get("assigned").asInt());
        assertEquals(2, res.get("summary").get("appeared").asInt());
        assertEquals(1, res.get("summary").get("absent").asInt());
        assertEquals(1, res.get("summary").get("passed").asInt());
        assertEquals(1, res.get("summary").get("failed").asInt());
        assertEquals(100.0, res.get("summary").get("highestPercent").asDouble(), 0.001);
        assertEquals("ABSENT", res.get("rows").get(2).get("status").asText(), "absentees are listed last");
        assertEquals(present.email(), res.get("rows").get(0).get("studentEmail").asText(), "best score first");
    }

    @Test
    void theLifecycleJobClosesAnExpiredExamAndSubmitsWhoeverRanOutOfTime() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account writing = newStudent();
        Account never = newStudent();
        shortlist(hr, apply(writing, job));
        shortlist(hr, apply(never, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);
        start(writing, exam);
        answer(writing, exam, questionId(view, "What is 2+2?"), optionIds(view, "What is 2+2?", true));

        ExamAttempt a = attemptRepo.findByExamIdAndStudentId(exam, studentProfiles.findByUserId(writing.userId()).orElseThrow().getId()).orElseThrow();
        a.setDeadlineAt(Instant.now().minusSeconds(30));
        attemptRepo.saveAndFlush(a);
        Exam e = examRepo.findById(exam).orElseThrow();
        e.setOpensAt(Instant.now().minus(2, ChronoUnit.DAYS));
        e.setClosesAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        examRepo.saveAndFlush(e);

        var run = lifecycle.runDue();
        assertEquals(1, run.submitted());
        assertEquals(1, run.closed());
        assertEquals(ExamStatus.CLOSED, examRepo.findById(exam).orElseThrow().getStatus());
        assertEquals(AttemptStatus.SUBMITTED, attemptRepo.findById(a.getId()).orElseThrow().getStatus());
        assertTrue(attemptRepo.findById(a.getId()).orElseThrow().isAutoSubmitted());
        assertEquals(1, mails("EXAM_MISSED", never.email()));

        var second = lifecycle.runDue();
        assertEquals(0, second.submitted() + second.closed(), "a second pass finds nothing left to do");
        assertEquals(1, mails("EXAM_MISSED", never.email()), "nobody is told twice");
    }

    @Test
    void aStudentWhoHasNotStartedGetsOneReminderWhenTheWindowIsClosing() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0); // a two day window, far from closing
        publish(hr, exam);

        assertEquals(0, lifecycle.runDue().reminded(), "too early to nag");
        Exam e = examRepo.findById(exam).orElseThrow();
        e.setOpensAt(Instant.now().minus(3, ChronoUnit.DAYS));
        e.setClosesAt(Instant.now().plus(3, ChronoUnit.HOURS)); // closing within the day
        examRepo.saveAndFlush(e);
        assertEquals(1, lifecycle.runDue().reminded());
        assertEquals(0, lifecycle.runDue().reminded(), "only once");
        assertEquals(1, mails("EXAM_REMINDER", s.email()));
    }

    @Test
    void extendingTheWindowTellsStudentsWhoStillHaveToTakeIt() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);

        send(patch("/api/recruiters/exams/" + exam + "/window"), hr, Map.of("closesAt", Instant.now().minus(1, ChronoUnit.HOURS)))
                .andExpect(status().isBadRequest());
        send(patch("/api/recruiters/exams/" + exam + "/window"), hr, Map.of("closesAt", Instant.now().plus(10, ChronoUnit.DAYS)))
                .andExpect(status().isOk());
        assertEquals(1, mails("EXAM_WINDOW_CHANGED", s.email()));

        long job2 = createPublishedJob(hr, "Another role");
        long draft = createExam(hr, job2, 0);
        send(patch("/api/recruiters/exams/" + draft + "/window"), hr, Map.of("closesAt", Instant.now().plus(10, ChronoUnit.DAYS)))
                .andExpect(status().isConflict());
    }

    @Test
    void decidingMovesTheQualifiedForwardAndRejectsTheRest() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account good = newStudent();
        Account bad = newStudent();
        Account absent = newStudent();
        long goodApp = apply(good, job);
        long badApp = apply(bad, job);
        long absentApp = apply(absent, job);
        shortlist(hr, goodApp);
        shortlist(hr, badApp);
        shortlist(hr, absentApp);
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);
        takePerfectly(good, exam, view);
        submit(good, exam);
        takeBadly(bad, exam, view);
        submit(bad, exam);

        send(post("/api/recruiters/exams/" + exam + "/decide"), hr, Map.of("advanceTo", "TECHNICAL_INTERVIEW", "rejectOthers", false))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("Close the exam")));
        send(post("/api/recruiters/exams/" + exam + "/close"), hr, Map.of()).andExpect(status().isOk());

        send(post("/api/recruiters/exams/" + exam + "/decide"), hr, Map.of("advanceTo", "ONBOARDING", "rejectOthers", false)).andExpect(status().isBadRequest());
        send(post("/api/recruiters/exams/" + exam + "/decide"), hr, Map.of("advanceTo", "TECHNICAL_INTERVIEW", "rejectOthers", true))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("feedback")));
        send(post("/api/recruiters/exams/" + exam + "/decide"), hr, Map.of("rejectOthers", false)).andExpect(status().isBadRequest());

        send(post("/api/recruiters/exams/" + exam + "/decide"), hr,
                Map.of("advanceTo", "TECHNICAL_INTERVIEW", "rejectOthers", true, "feedback", "Did not reach the cut-off score."))
                .andExpect(status().isOk()).andExpect(jsonPath("$.advanced").value(1)).andExpect(jsonPath("$.rejected").value(2));

        assertEquals(ApplicationStatus.TECHNICAL_INTERVIEW, appStatus(goodApp));
        assertEquals(ApplicationStatus.REJECTED, appStatus(badApp));
        assertEquals(ApplicationStatus.REJECTED, appStatus(absentApp));
        assertEquals(1, mails("APPLICATION_TECHNICAL_INTERVIEW", good.email()), "students get the normal status email");
        assertEquals(1, mails("APPLICATION_REJECTED", bad.email()));

        send(post("/api/recruiters/exams/" + exam + "/decide"), hr,
                Map.of("advanceTo", "TECHNICAL_INTERVIEW", "rejectOthers", true, "feedback", "Again"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.advanced").value(0)).andExpect(jsonPath("$.rejected").value(0));
    }

    @Test
    void aRecruiterCanResetAnAttemptWhileTheExamIsOpen() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        Account s = newStudent();
        shortlist(hr, apply(s, job));
        long exam = createExam(hr, job, 0);
        publish(hr, exam);
        JsonNode view = examView(hr, exam);

        long attemptId = row(results(hr, exam), s.email()).get("attemptId").asLong();
        send(post("/api/recruiters/exams/" + exam + "/attempts/" + attemptId + "/reset"), hr, Map.of()).andExpect(status().isConflict()); // not started

        takePerfectly(s, exam, view);
        send(post("/api/students/exams/" + exam + "/violations"), s, Map.of("type", "TAB_SWITCH")).andExpect(status().isOk());
        submit(s, exam);
        act(get("/api/students/exams/" + exam), s).andExpect(jsonPath("$.state").value("SUBMITTED"));

        send(post("/api/recruiters/exams/" + exam + "/attempts/" + attemptId + "/reset"), hr, Map.of()).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("NOT_STARTED")).andExpect(jsonPath("$.tabSwitches").value(0));
        assertEquals(1, mails("EXAM_RESET", s.email()));
        act(get("/api/students/exams/" + exam), s).andExpect(jsonPath("$.state").value("OPEN")).andExpect(jsonPath("$.score").doesNotExist());
        JsonNode again = body(send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk()));
        assertEquals(0, again.get("answers").size(), "the old answers are gone");

        send(post("/api/recruiters/exams/" + exam + "/attempts/999999/reset"), hr, Map.of()).andExpect(status().isNotFound());
        send(post("/api/recruiters/exams/" + exam + "/close"), hr, Map.of()).andExpect(status().isOk());
        send(post("/api/recruiters/exams/" + exam + "/attempts/" + attemptId + "/reset"), hr, Map.of()).andExpect(status().isConflict());
    }

    @Test
    void eachStudentGetsTheirOwnShuffleButTheSameQuestions() throws Exception {
        Account hr = newRecruiter();
        long job = createPublishedJob(hr, "Backend Engineer");
        List<Account> students = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            Account s = newStudent();
            shortlist(hr, apply(s, job));
            students.add(s);
        }
        List<Map<String, Object>> many = new ArrayList<>();
        for (int i = 1; i <= 12; i++) {
            many.add(q("Question " + i, "SINGLE", 1, "General", "*right", "wrong 1", "wrong 2", "wrong 3"));
        }
        long exam = body(send(post("/api/recruiters/exams"), hr, examBody(job, many, 0)).andExpect(status().isCreated())).get("id").asLong();
        publish(hr, exam);

        java.util.Set<String> orders = new java.util.HashSet<>();
        for (Account s : students) {
            JsonNode paper = body(send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk()));
            List<String> prompts = new ArrayList<>();
            paper.get("questions").forEach(qn -> prompts.add(qn.get("prompt").asText()));
            assertEquals(12, prompts.stream().distinct().count());
            orders.add(String.join("|", prompts));
        }
        assertNotEquals(1, orders.size(), "six students should not all see the same order");
    }

    // ---------------------------------------------------------------- the question bank

    @Test
    void theQuestionBankIsForRecruitersOnly() throws Exception {
        Account hr = newRecruiter();
        Account student = newStudent();
        Account admin = newAdmin();
        act(get("/api/recruiters/question-bank"), hr).andExpect(status().isOk())
                .andExpect(jsonPath("$.questions[0].prompt").exists())
                .andExpect(jsonPath("$.questions[0].options[0].correct").exists())
                .andExpect(jsonPath("$.templates", hasSize(4)));
        act(get("/api/recruiters/question-bank"), student).andExpect(status().isForbidden());
        act(get("/api/recruiters/question-bank"), admin).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/question-bank")).andExpect(status().isUnauthorized());
        // nothing the student can fetch carries the keys either
        mvc.perform(get("/question-bank/quantitative.json")).andExpect(status().isUnauthorized());
        act(get("/question-bank/quantitative.json"), student).andExpect(status().is4xxClientError());
    }

    @Test
    void everyQuestionInTheBankCanBeImportedIntoARealExam() throws Exception {
        Account hr = newRecruiter();
        JsonNode bank = body(act(get("/api/recruiters/question-bank"), hr).andExpect(status().isOk()));
        List<Map<String, Object>> all = new ArrayList<>();
        for (JsonNode bq : bank.get("questions")) {
            List<Map<String, Object>> options = new ArrayList<>();
            for (JsonNode op : bq.get("options")) {
                options.add(Map.of("label", op.get("label").asText(), "correct", op.get("correct").asBoolean()));
            }
            all.add(new LinkedHashMap<>(Map.of("topic", bq.get("topic").asText(), "prompt", bq.get("prompt").asText(),
                    "kind", bq.get("kind").asText(), "marks", bq.get("marks").asInt(), "options", options)));
        }
        assertTrue(all.size() >= 150, "bank size " + all.size());
        for (int from = 0; from < all.size(); from += 100) {
            long job = createPublishedJob(hr, "Role " + from);
            List<Map<String, Object>> chunk = all.subList(from, Math.min(from + 100, all.size()));
            send(post("/api/recruiters/exams"), hr, examBody(job, chunk, 0.25)).andExpect(status().isCreated())
                    .andExpect(jsonPath("$.questionCount").value(chunk.size()));
        }
    }
}
