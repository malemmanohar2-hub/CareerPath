package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.lessThanOrEqualTo;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.RecruiterService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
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
class AdminAndRecruiterIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";
    private static final byte[] PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF".getBytes();
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;
    @Autowired AuditLogRepository auditLogs;
    @Autowired EmailLogRepository emailLogs;
    @Autowired RecruiterService recruiterService;

    record Account(Cookie cookie, String email, Long userId) {}

    // ---------------------------------------------------------------- helpers

    private ResultActions json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions send(MockHttpServletRequestBuilder b, Account who, Object body) throws Exception {
        return mvc.perform(b.cookie(who.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body)));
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

    private Account newStudent(String name) throws Exception {
        String email = "s" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", name);
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "Information Technology");
        reg.put("academicYear", 3);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
        activate(email);
        return login(email);
    }

    /** Registers a recruiter with a fresh company domain. verified=false leaves the e-mail unverified. */
    private String newRecruiterEmail(String company, boolean verified) throws Exception {
        String domain = "corp" + UUID.randomUUID().toString().substring(0, 6) + ".com";
        String email = "hr@" + domain;
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Ravi Kumar");
        reg.put("companyName", company);
        reg.put("designation", "Talent Lead");
        reg.put("email", email);
        reg.put("companyWebsite", "https://" + domain);
        reg.put("phone", "9123456780");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/recruiter"), reg).andExpect(status().isCreated());
        if (verified) {
            activate(email);
        }
        return email;
    }

    private Account newRecruiter() throws Exception {
        return login(newRecruiterEmail("Corp " + UUID.randomUUID().toString().substring(0, 6), true).toString());
    }

    private Long recruiterId(Account recruiter) {
        return recruiterProfiles.findByUserId(recruiter.userId()).orElseThrow().getId();
    }

    private Long companyId(Account recruiter) {
        return recruiterProfiles.findByUserId(recruiter.userId()).orElseThrow().getCompany().getId();
    }

    private ResultActions uploadDoc(Account who, String type, byte[] data, String filename) throws Exception {
        return mvc.perform(multipart("/api/recruiters/company/documents")
                .file(new MockMultipartFile("file", filename, "application/octet-stream", data))
                .param("documentType", type).cookie(who.cookie()).with(csrf()));
    }

    // ---------------------------------------------------------------- authorization

    @Test
    void adminEndpointsRejectEveryoneButAdmins() throws Exception {
        Account student = newStudent("A Student");
        Account recruiter = newRecruiter();
        for (String url : new String[] {"/api/admin/dashboard", "/api/admin/students", "/api/admin/recruiters", "/api/admin/companies"}) {
            mvc.perform(get(url)).andExpect(status().isUnauthorized());
            mvc.perform(get(url).cookie(student.cookie())).andExpect(status().isForbidden());
            mvc.perform(get(url).cookie(recruiter.cookie())).andExpect(status().isForbidden());
        }
        send(patch("/api/admin/recruiters/1/approval"), student, Map.of("decision", "APPROVE")).andExpect(status().isForbidden());
        send(patch("/api/admin/recruiters/1/approval"), recruiter, Map.of("decision", "APPROVE")).andExpect(status().isForbidden());
        send(patch("/api/admin/users/1/status"), recruiter, Map.of("status", "SUSPENDED")).andExpect(status().isForbidden());
        send(patch("/api/admin/students/1/enrollment"), student, Map.of("decision", "VERIFY")).andExpect(status().isForbidden());
    }

    @Test
    void recruiterEndpointsRejectStudentsAdminsAndAnonymous() throws Exception {
        Account student = newStudent("A Student");
        Account admin = newAdmin();
        mvc.perform(get("/api/recruiters/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/recruiters/me").cookie(student.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/me").cookie(admin.cookie())).andExpect(status().isForbidden());
    }

    @Test
    void adminMutationsNeedCsrfToken() throws Exception {
        Account admin = newAdmin();
        mvc.perform(patch("/api/admin/users/1/status").cookie(admin.cookie()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"SUSPENDED\"}")).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- dashboard + student management

    @Test
    void dashboardCountsReflectRegistrations() throws Exception {
        Account admin = newAdmin();
        long before = mapper.readTree(mvc.perform(get("/api/admin/dashboard").cookie(admin.cookie()))
                .andReturn().getResponse().getContentAsString()).get("studentsTotal").asLong();
        newStudent("Counted Student");
        newRecruiter();
        mvc.perform(get("/api/admin/dashboard").cookie(admin.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studentsTotal").value(before + 1))
                .andExpect(jsonPath("$.companiesPending", greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.recruitersTotal", greaterThanOrEqualTo(1)));
    }

    @Test
    void studentListSupportsSearchFiltersAndPaginationCap() throws Exception {
        Account admin = newAdmin();
        newStudent("Zebulon Quirke");
        newStudent("Another Person");

        mvc.perform(get("/api/admin/students").param("q", "zebulon").cookie(admin.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].fullName").value("Zebulon Quirke"))
                .andExpect(content().string(not(containsString("passwordHash"))));

        // wildcard characters typed by the user are neutralised, not interpreted
        mvc.perform(get("/api/admin/students").param("q", "%").cookie(admin.cookie())).andExpect(status().isOk());

        mvc.perform(get("/api/admin/students").param("enrollment", "VERIFIED").param("q", "zebulon").cookie(admin.cookie()))
                .andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/admin/students").param("enrollment", "BOGUS").cookie(admin.cookie())).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/students").param("size", "5000").cookie(admin.cookie()))
                .andExpect(jsonPath("$.size", lessThanOrEqualTo(100)));
    }

    @Test
    void verifyingEnrollmentUpdatesTheStudentAndQueuesAnEmail() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Verify Me");
        Long profileId = studentProfiles.findByUserId(student.userId()).orElseThrow().getId();

        send(patch("/api/admin/students/" + profileId + "/enrollment"), admin, Map.of("decision", "VERIFY")).andExpect(status().isNoContent());
        mvc.perform(get("/api/students/me").cookie(student.cookie())).andExpect(jsonPath("$.enrollmentStatus").value("VERIFIED"));
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(student.email()) && e.getTemplate().equals("ENROLLMENT_VERIFIED")));
        assertTrue(auditLogs.findAll().stream().anyMatch(a -> a.getAction().equals("ENROLLMENT_VERIFIED") && admin.userId().equals(a.getActorId())));
    }

    @Test
    void rejectingEnrollmentNeedsAReasonAndTheStudentSeesIt() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Reject Me");
        Long profileId = studentProfiles.findByUserId(student.userId()).orElseThrow().getId();

        send(patch("/api/admin/students/" + profileId + "/enrollment"), admin, Map.of("decision", "REJECT")).andExpect(status().isBadRequest());
        send(patch("/api/admin/students/" + profileId + "/enrollment"), admin, Map.of("decision", "REJECT", "remarks", "Roll number not found in college records"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/students/me/dashboard").cookie(student.cookie()))
                .andExpect(jsonPath("$.enrollmentStatus").value("REJECTED"))
                .andExpect(jsonPath("$.enrollmentRemarks").value("Roll number not found in college records"));
        send(patch("/api/admin/students/" + profileId + "/enrollment"), admin, Map.of("decision", "MAYBE")).andExpect(status().isBadRequest());
        send(patch("/api/admin/students/999999999/enrollment"), admin, Map.of("decision", "VERIFY")).andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- suspension

    @Test
    void suspendingAnAccountBlocksLoginEndsSessionsAndCanBeReversed() throws Exception {
        Account admin = newAdmin();
        Account student = newStudent("Suspend Me");
        Cookie refresh = json(post("/api/auth/login"), Map.of("email", student.email(), "password", PW))
                .andReturn().getResponse().getCookie("ch_refresh");

        send(patch("/api/admin/users/" + student.userId() + "/status"), admin, Map.of("status", "SUSPENDED", "reason", "Policy violation"))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/auth/me").cookie(student.cookie())).andExpect(status().isUnauthorized());          // token still valid, account is not
        mvc.perform(post("/api/auth/refresh").cookie(refresh).with(csrf())).andExpect(status().isUnauthorized()); // refresh revoked
        json(post("/api/auth/login"), Map.of("email", student.email(), "password", PW)).andExpect(status().isForbidden());

        send(patch("/api/admin/users/" + student.userId() + "/status"), admin, Map.of("status", "SUSPENDED")).andExpect(status().isBadRequest()); // already suspended
        send(patch("/api/admin/users/" + student.userId() + "/status"), admin, Map.of("status", "ACTIVE")).andExpect(status().isNoContent());
        json(post("/api/auth/login"), Map.of("email", student.email(), "password", PW)).andExpect(status().isOk());
    }

    @Test
    void anAdminCannotSuspendThemselvesOrUnknownUsers() throws Exception {
        Account admin = newAdmin();
        send(patch("/api/admin/users/" + admin.userId() + "/status"), admin, Map.of("status", "SUSPENDED")).andExpect(status().isBadRequest());
        send(patch("/api/admin/users/999999999/status"), admin, Map.of("status", "SUSPENDED")).andExpect(status().isNotFound());
        send(patch("/api/admin/users/" + admin.userId() + "/status"), admin, Map.of("status", "DELETED")).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- recruiter approval workflow

    @Test
    void newRecruiterRegistrationNotifiesAdministrators() throws Exception {
        Account admin = newAdmin();
        newRecruiterEmail("Notify Corp " + UUID.randomUUID().toString().substring(0, 5), true);
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(admin.email()) && e.getTemplate().equals("NEW_COMPANY_REGISTRATION")));
    }

    @Test
    void recruiterStartsPendingThenApprovalUnlocksJobPosting() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();

        mvc.perform(get("/api/recruiters/me").cookie(recruiter.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.company.status").value("PENDING"))
                .andExpect(jsonPath("$.canPostJobs").value(false))
                .andExpect(jsonPath("$.onboardingSteps", hasItem("Upload at least one company verification document")));
        ApiException blocked = assertThrows(ApiException.class, () -> recruiterService.requireApprovedRecruiter(recruiter.userId()));
        assertEquals(403, blocked.getStatus().value());

        mvc.perform(get("/api/admin/recruiters").param("status", "PENDING").param("q", recruiter.email()).cookie(admin.cookie()))
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].companyStatus").value("PENDING"))
                .andExpect(jsonPath("$.items[0].emailVerified").value(true));

        send(patch("/api/admin/recruiters/" + recruiterId(recruiter) + "/approval"), admin, Map.of("decision", "APPROVE")).andExpect(status().isNoContent());

        mvc.perform(get("/api/recruiters/me").cookie(recruiter.cookie()))
                .andExpect(jsonPath("$.company.status").value("APPROVED"))
                .andExpect(jsonPath("$.canPostJobs").value(true));
        recruiterService.requireApprovedRecruiter(recruiter.userId()); // no longer throws
        assertTrue(emailLogs.findAll().stream().anyMatch(e -> e.getToAddress().equals(recruiter.email()) && e.getTemplate().equals("COMPANY_APPROVED")));
        assertTrue(auditLogs.findAll().stream().anyMatch(a -> a.getAction().equals("COMPANY_APPROVED") && admin.userId().equals(a.getActorId())));
    }

    @Test
    void rejectionNeedsReasonCanBeResubmittedAndApprovedLater() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        Long rid = recruiterId(recruiter);

        send(patch("/api/admin/recruiters/" + rid + "/approval"), admin, Map.of("decision", "REJECT")).andExpect(status().isBadRequest());
        send(patch("/api/admin/recruiters/" + rid + "/approval"), admin, Map.of("decision", "REJECT", "remarks", "Website does not match registration documents"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/recruiters/me").cookie(recruiter.cookie()))
                .andExpect(jsonPath("$.company.status").value("REJECTED"))
                .andExpect(jsonPath("$.company.reviewRemarks").value("Website does not match registration documents"))
                .andExpect(jsonPath("$.onboardingSteps", hasItem("Fix the issues noted in the review, then resubmit your company")));

        send(post("/api/recruiters/company/resubmit"), recruiter, Map.of()).andExpect(status().isOk())
                .andExpect(jsonPath("$.company.status").value("PENDING"));
        send(post("/api/recruiters/company/resubmit"), recruiter, Map.of()).andExpect(status().isBadRequest()); // not rejected any more

        send(patch("/api/admin/recruiters/" + rid + "/approval"), admin, Map.of("decision", "APPROVE")).andExpect(status().isNoContent());
        send(patch("/api/admin/recruiters/" + rid + "/approval"), admin, Map.of("decision", "APPROVE")).andExpect(status().isConflict()); // already approved
    }

    @Test
    void cannotApproveACompanyWhoseRecruitersNeverVerifiedTheirEmail() throws Exception {
        Account admin = newAdmin();
        String email = newRecruiterEmail("Unverified Corp " + UUID.randomUUID().toString().substring(0, 5), false);
        User recUser = users.findByEmailIgnoreCase(email).orElseThrow();
        recUser.setEmailVerified(false);
        recUser.setStatus(UserStatus.PENDING_VERIFICATION);
        users.saveAndFlush(recUser);
        Long rid = recruiterProfiles.findAll().stream().filter(r -> r.getUser().getEmail().equals(email)).findFirst().orElseThrow().getId();
        send(patch("/api/admin/recruiters/" + rid + "/approval"), admin, Map.of("decision", "APPROVE"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("verified")));
    }

    @Test
    void companyCanBeSuspendedWithAReasonAndReinstated() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        Long cid = companyId(recruiter);
        send(patch("/api/admin/companies/" + cid + "/status"), admin, Map.of("status", "APPROVED")).andExpect(status().isNoContent());

        send(patch("/api/admin/companies/" + cid + "/status"), admin, Map.of("status", "SUSPENDED")).andExpect(status().isBadRequest());
        send(patch("/api/admin/companies/" + cid + "/status"), admin, Map.of("status", "SUSPENDED", "remarks", "Reported misuse")).andExpect(status().isNoContent());
        assertEquals(403, assertThrows(ApiException.class, () -> recruiterService.requireApprovedRecruiter(recruiter.userId())).getStatus().value());
        send(put("/api/recruiters/company"), recruiter, Map.of("website", "https://new.example.com")).andExpect(status().isForbidden());

        send(patch("/api/admin/companies/" + cid + "/status"), admin, Map.of("status", "APPROVED")).andExpect(status().isNoContent());
        recruiterService.requireApprovedRecruiter(recruiter.userId());
        send(patch("/api/admin/companies/" + cid + "/status"), admin, Map.of("status", "PENDING")).andExpect(status().isBadRequest()); // not an allowed target
    }

    @Test
    void companyListShowsCountsAndFilters() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        uploadDoc(recruiter, "Other", PDF, "proof.pdf").andExpect(status().isCreated());
        mvc.perform(get("/api/admin/companies").param("status", "PENDING").cookie(admin.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id==" + companyId(recruiter) + ")].documents").value(hasItem(1)))
                .andExpect(jsonPath("$.items[?(@.id==" + companyId(recruiter) + ")].recruiters").value(hasItem(1)));
    }

    // ---------------------------------------------------------------- recruiter profile + company

    @Test
    void recruiterCanUpdateOwnProfileAndCompanyDetailsButNotTheCompanyName() throws Exception {
        Account recruiter = newRecruiter();
        String originalName = mapper.readTree(mvc.perform(get("/api/recruiters/me").cookie(recruiter.cookie()))
                .andReturn().getResponse().getContentAsString()).get("company").get("name").asText();

        send(put("/api/recruiters/me"), recruiter, Map.of("fullName", "Ravi K", "phone", "9000000000", "designation", "Head of Talent"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.designation").value("Head of Talent"));

        Map<String, Object> company = new LinkedHashMap<>();
        company.put("website", "https://corp.example.org");
        company.put("industry", "Software");
        company.put("sizeRange", "201-500");
        company.put("headquarters", "Hyderabad");
        company.put("description", "We build things.");
        company.put("name", "Totally Different Name"); // identity field: must be ignored
        company.put("verificationStatus", "APPROVED");  // privilege escalation attempt: must be ignored
        send(put("/api/recruiters/company"), recruiter, company).andExpect(status().isOk())
                .andExpect(jsonPath("$.company.industry").value("Software"))
                .andExpect(jsonPath("$.company.name").value(originalName))
                .andExpect(jsonPath("$.company.status").value("PENDING"))
                .andExpect(jsonPath("$.onboardingSteps", not(hasItem("Complete your company profile (industry and description)"))));
    }

    @Test
    void recruiterInputIsValidated() throws Exception {
        Account recruiter = newRecruiter();
        send(put("/api/recruiters/company"), recruiter, Map.of("website", "javascript:alert(1)")).andExpect(status().isBadRequest());
        send(put("/api/recruiters/company"), recruiter, Map.of("website", "https://ok.example.com", "description", "<script>x</script>")).andExpect(status().isBadRequest());
        send(put("/api/recruiters/me"), recruiter, Map.of("fullName", "", "designation", "x")).andExpect(status().isBadRequest());
        send(put("/api/recruiters/me"), recruiter, Map.of("fullName", "Ok Name", "designation", "<b>x</b>")).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- verification documents

    @Test
    void documentUploadAcceptsRealPdfAndImagesOnly() throws Exception {
        Account recruiter = newRecruiter();
        uploadDoc(recruiter, "Company registration certificate", PDF, "cert.pdf")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.originalFilename").value("cert.pdf"))
                .andExpect(content().string(not(containsString("company-docs"))));
        uploadDoc(recruiter, "Employee ID card", PNG, "id.png").andExpect(status().isCreated())
                .andExpect(jsonPath("$.originalFilename").value("id.png"));

        uploadDoc(recruiter, "Other", "MZ executable".getBytes(), "virus.pdf").andExpect(status().isBadRequest());
        uploadDoc(recruiter, "Other", "<svg onload=alert(1)>".getBytes(), "x.png").andExpect(status().isBadRequest());
        uploadDoc(recruiter, "Other", new byte[0], "empty.pdf").andExpect(status().isBadRequest());
        uploadDoc(recruiter, "Made up type", PDF, "a.pdf").andExpect(status().isBadRequest());
        byte[] big = new byte[5 * 1024 * 1024 + 10];
        System.arraycopy(PDF, 0, big, 0, PDF.length);
        uploadDoc(recruiter, "Other", big, "big.pdf").andExpect(status().isBadRequest());
        uploadDoc(recruiter, "Other", PDF, "../../../etc/passwd.pdf").andExpect(status().isCreated())
                .andExpect(jsonPath("$.originalFilename", not(containsString(".."))))
                .andExpect(jsonPath("$.originalFilename", not(containsString("/"))));

        mvc.perform(get("/api/recruiters/company/documents").cookie(recruiter.cookie())).andExpect(jsonPath("$", hasSize(3)));
    }

    @Test
    void adminCanListAndDownloadDocumentsButOtherCompaniesAndStudentsCannot() throws Exception {
        Account admin = newAdmin();
        Account owner = newRecruiter();
        Account otherRecruiter = newRecruiter();
        Account student = newStudent("Nosy Student");
        long docId = mapper.readTree(uploadDoc(owner, "GST / tax registration", PDF, "gst.pdf").andReturn().getResponse().getContentAsString()).get("id").asLong();
        Long cid = companyId(owner);

        mvc.perform(get("/api/admin/companies/" + cid + "/documents").cookie(admin.cookie()))
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].documentType").value("GST / tax registration"));
        byte[] fromAdmin = mvc.perform(get("/api/admin/companies/" + cid + "/documents/" + docId + "/file").cookie(admin.cookie()))
                .andExpect(status().isOk()).andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("Content-Disposition", containsString("attachment")))
                .andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(PDF, fromAdmin);
        mvc.perform(get("/api/recruiters/company/documents/" + docId + "/file").cookie(owner.cookie())).andExpect(status().isOk());

        // another company's recruiter: not found (ownership), not "forbidden", so existence is not leaked
        mvc.perform(get("/api/recruiters/company/documents/" + docId + "/file").cookie(otherRecruiter.cookie())).andExpect(status().isNotFound());
        mvc.perform(delete("/api/recruiters/company/documents/" + docId).cookie(otherRecruiter.cookie()).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(get("/api/recruiters/company/documents").cookie(otherRecruiter.cookie())).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/admin/companies/" + cid + "/documents/" + docId + "/file").cookie(student.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/companies/" + cid + "/documents/" + docId + "/file").cookie(otherRecruiter.cookie())).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/companies/" + companyId(otherRecruiter) + "/documents/" + docId + "/file").cookie(admin.cookie())).andExpect(status().isNotFound());
    }

    @Test
    void pendingDocumentsCanBeDeletedButReviewedOnesCannot() throws Exception {
        Account admin = newAdmin();
        Account recruiter = newRecruiter();
        long first = mapper.readTree(uploadDoc(recruiter, "Other", PDF, "a.pdf").andReturn().getResponse().getContentAsString()).get("id").asLong();
        long second = mapper.readTree(uploadDoc(recruiter, "Other", PNG, "b.png").andReturn().getResponse().getContentAsString()).get("id").asLong();
        mvc.perform(delete("/api/recruiters/company/documents/" + first).cookie(recruiter.cookie()).with(csrf())).andExpect(status().isNoContent());

        send(patch("/api/admin/recruiters/" + recruiterId(recruiter) + "/approval"), admin, Map.of("decision", "APPROVE")).andExpect(status().isNoContent());
        mvc.perform(get("/api/recruiters/company/documents").cookie(recruiter.cookie()))
                .andExpect(jsonPath("$[0].status").value("APPROVED"));
        mvc.perform(delete("/api/recruiters/company/documents/" + second).cookie(recruiter.cookie()).with(csrf())).andExpect(status().isBadRequest());
    }

    @Test
    void documentTypeListIsAvailableToRecruiters() throws Exception {
        Account recruiter = newRecruiter();
        mvc.perform(get("/api/recruiters/company/document-types").cookie(recruiter.cookie()))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasItem("Company registration certificate")));
    }

}
