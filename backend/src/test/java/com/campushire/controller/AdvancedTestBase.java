package com.campushire.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Company;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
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

/** Shared set-up for the advanced-feature tests: accounts, jobs with skills, applications, exams and interviews. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
abstract class AdvancedTestBase {

    static final String PW = "Str0ng!Passw0rd";
    static final String DEPT = "Information Technology";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;
    @Autowired ResumeRepository resumes;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- requests

    ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    ResultActions send(MockHttpServletRequestBuilder b, Account who, Object body) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    ResultActions as(MockHttpServletRequestBuilder b, Account who) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()));
    }

    JsonNode body(ResultActions r) throws Exception {
        return mapper.readTree(r.andReturn().getResponse().getContentAsString());
    }

    // ---------------------------------------------------------------- accounts

    Account login(String email) throws Exception {
        Cookie c = json(post("/api/auth/login"), Map.of("email", email, "password", PW))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
        return new Account(c, email, users.findByEmailIgnoreCase(email).orElseThrow().getId());
    }

    void activate(String email) {
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
    }

    Account newAdmin() throws Exception {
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

    Account newRecruiter() throws Exception {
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

    /** A student with the given skills. verified=false leaves the enrolment unverified (eligibility then reads NOT_VERIFIED). */
    Account newStudent(String name, boolean verified, String... skills) throws Exception {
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
        List<Map<String, Object>> list = new ArrayList<>();
        for (String s : skills) {
            list.add(Map.of("name", s, "proficiency", "ADVANCED"));
        }
        send(put("/api/students/skills"), a, Map.of("skills", list)).andExpect(status().isOk());
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        if (verified) {
            sp.setEnrollmentStatus("VERIFIED");
            studentProfiles.saveAndFlush(sp);
        }
        return a;
    }

    /** Puts a phone number on the account's profile (newStudent leaves it empty). */
    void setPhone(Account student, String name, String phone) throws Exception {
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("fullName", name);
        profile.put("phone", phone);
        profile.put("department", DEPT);
        profile.put("academicYear", 4);
        profile.put("graduationYear", 2026);
        profile.put("cgpa", 8.4);
        profile.put("activeBacklogs", 0);
        profile.put("backlogHistory", 0);
        send(put("/api/students/me"), student, profile).andExpect(status().isOk());
    }

    /** Adds an active resume with the given extracted text (applications need one). Returns its id. */
    long addResume(Account student, String text) {
        StudentProfile sp = studentProfiles.findByUserId(student.userId()).orElseThrow();
        Resume r = new Resume();
        r.setStudentId(sp.getId());
        r.setVersionNo(1);
        r.setOriginalFilename("cv.pdf");
        r.setStorageKey("test/" + UUID.randomUUID() + ".pdf");
        r.setSizeBytes(10);
        r.setSha256(UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", ""));
        r.setExtractedText(text);
        r.setActive(true);
        return resumes.saveAndFlush(r).getId();
    }

    // ---------------------------------------------------------------- jobs, applications

    long createJob(Account recruiter, String title, List<String> required, List<String> preferred, boolean publish) throws Exception {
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
        m.put("requiredSkills", required);
        m.put("preferredSkills", preferred);
        long id = body(send(post("/api/recruiters/jobs"), recruiter, m).andExpect(status().isCreated())).get("id").asLong();
        if (publish) {
            send(patch("/api/recruiters/jobs/" + id + "/status"), recruiter, Map.of("status", "PUBLISHED")).andExpect(status().isOk());
        }
        return id;
    }

    long apply(Account student, long jobId) throws Exception {
        return body(send(post("/api/applications"), student, Map.of("jobId", jobId)).andExpect(status().isCreated())).get("id").asLong();
    }

    void move(Account recruiter, long appId, String status) throws Exception {
        send(patch("/api/applications/" + appId + "/status"), recruiter, Map.of("status", status)).andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- interviews and exams

    long scheduleInterview(Account recruiter, long appId, int hoursFromNow, String mode, String meetingLink, String location) throws Exception {
        return scheduleInterview(recruiter, appId, hoursFromNow, "TECHNICAL", mode, meetingLink, location);
    }

    /** GROUP_DISCUSSION leaves the application where it is, so a student can also keep an exam assigned. */
    long scheduleInterview(Account recruiter, long appId, int hoursFromNow, String roundType, String mode, String meetingLink,
                           String location) throws Exception {
        Instant start = Instant.now().plus(hoursFromNow, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MINUTES);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("applicationId", appId);
        m.put("roundType", roundType);
        m.put("scheduledStart", start);
        m.put("scheduledEnd", start.plus(1, ChronoUnit.HOURS));
        m.put("mode", mode);
        if (meetingLink != null) {
            m.put("meetingLink", meetingLink);
        }
        if (location != null) {
            m.put("location", location);
        }
        m.put("instructions", "Keep your ID ready.");
        return body(send(post("/api/interviews"), recruiter, m).andExpect(status().isCreated())).get("id").asLong();
    }

    /** Creates and publishes a short exam for the job; every shortlisted candidate is assigned it. */
    long publishedExam(Account recruiter, long jobId, String title) throws Exception {
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("topic", "Technical");
        q.put("prompt", "Which is a Java keyword?");
        q.put("kind", "SINGLE");
        q.put("marks", 1);
        q.put("options", List.of(Map.of("label", "class", "correct", true), Map.of("label", "print", "correct", false)));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("jobId", jobId);
        m.put("title", title);
        m.put("instructions", "Read every question carefully.");
        m.put("durationMinutes", 30);
        m.put("passPercent", 50);
        m.put("negativeMarking", 0);
        m.put("shuffle", true);
        m.put("opensAt", Instant.now().minus(1, ChronoUnit.HOURS));
        m.put("closesAt", Instant.now().plus(2, ChronoUnit.DAYS));
        m.put("questions", List.of(q));
        long id = body(send(post("/api/recruiters/exams"), recruiter, m).andExpect(status().isCreated())).get("id").asLong();
        send(post("/api/recruiters/exams/" + id + "/publish"), recruiter, Map.of()).andExpect(status().isOk());
        return id;
    }
}
