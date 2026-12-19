package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.TokenType;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.TokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

/**
 * Runs against the campushire_test MySQL database; each test is rolled back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AuthControllerIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    UserRepository users;
    @Autowired
    CompanyRepository companies;
    @Autowired
    TokenService tokens;

    // ---------------------------------------------------------------- helpers

    private static String uniqueEmail() {
        return "u" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
    }

    private Map<String, Object> studentBody(String email, String roll) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("fullName", "Asha Rao");
        m.put("email", email);
        m.put("rollNumber", roll);
        m.put("collegeName", "ABC Engineering College");
        m.put("department", "CSE");
        m.put("academicYear", 3);
        m.put("phone", "9876543210");
        m.put("password", PW);
        m.put("confirmPassword", PW);
        return m;
    }

    private Map<String, Object> recruiterBody(String email, String company) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("fullName", "Ravi Kumar");
        m.put("companyName", company);
        m.put("designation", "Talent Acquisition Lead");
        m.put("email", email);
        m.put("companyWebsite", "https://example-corp.com");
        m.put("phone", "9123456780");
        m.put("password", PW);
        m.put("confirmPassword", PW);
        return m;
    }

    private org.springframework.test.web.servlet.ResultActions postJson(String url, Object body) throws Exception {
        return mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private Map<String, Object> login(String email, String password) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("email", email);
        m.put("password", password);
        return m;
    }

    /**
     * Registers a student through the API and activates the account directly (email
     * step tested separately).
     */
    private String registerActiveStudent() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "R" + UUID.randomUUID().toString().substring(0, 8)))
                .andExpect(status().isCreated());
        activate(email);
        return email;
    }

    private void activate(String email) {
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
    }

    private MvcResult loginOk(String email) throws Exception {
        return postJson("/api/auth/login", login(email, PW)).andExpect(status().isOk()).andReturn();
    }

    // ---------------------------------------------------------------- student
    // registration

    @Test
    void studentRegistration_createsActiveUserAndHidesSecrets() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "CS001"))
                .andExpect(status().isCreated())
                .andExpect(content().string(not(containsString(PW))));

        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        assertEquals(UserStatus.ACTIVE, u.getStatus());
        assertTrue(u.isEmailVerified());
        assertEquals("STUDENT", u.getRole().getName().name());
        assertTrue(u.getPasswordHash().startsWith("$2"), "password must be BCrypt hashed");
    }

    @Test
    void studentRegistration_ignoresRoleSentByClient() throws Exception {
        String email = uniqueEmail();
        Map<String, Object> body = studentBody(email, "CS002");
        body.put("role", "ADMIN"); // privilege escalation attempt
        postJson("/api/auth/register/student", body).andExpect(status().isCreated());
        assertEquals("STUDENT", users.findByEmailIgnoreCase(email).orElseThrow().getRole().getName().name());
    }

    @Test
    void studentRegistration_duplicateEmail_conflict() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "CS003")).andExpect(status().isCreated());
        postJson("/api/auth/register/student", studentBody(email.toUpperCase(), "CS004"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("email"));
    }

    @Test
    void studentRegistration_duplicateRollNumberInSameCollege_conflict() throws Exception {
        postJson("/api/auth/register/student", studentBody(uniqueEmail(), "CS005")).andExpect(status().isCreated());
        postJson("/api/auth/register/student", studentBody(uniqueEmail(), "cs005"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("rollNumber"));
    }

    @Test
    void studentRegistration_weakPassword_badRequest() throws Exception {
        Map<String, Object> body = studentBody(uniqueEmail(), "CS006");
        body.put("password", "password");
        body.put("confirmPassword", "password");
        postJson("/api/auth/register/student", body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[?(@.field=='password')]").exists());
    }

    @Test
    void studentRegistration_passwordMismatch_badRequest() throws Exception {
        Map<String, Object> body = studentBody(uniqueEmail(), "CS007");
        body.put("confirmPassword", PW + "x");
        postJson("/api/auth/register/student", body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("confirmPassword"));
    }

    @Test
    void studentRegistration_htmlInName_rejected() throws Exception {
        Map<String, Object> body = studentBody(uniqueEmail(), "CS008");
        body.put("fullName", "<script>alert(1)</script>");
        postJson("/api/auth/register/student", body).andExpect(status().isBadRequest());
    }

    @Test
    void studentRegistration_missingFields_badRequestWithFieldErrors() throws Exception {
        postJson("/api/auth/register/student", Map.of("email", "not-an-email"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors").isNotEmpty());
    }

    // ---------------------------------------------------------------- recruiter
    // registration

    @Test
    void recruiterRegistration_createsPendingCompany() throws Exception {
        String company = "Acme " + UUID.randomUUID().toString().substring(0, 6);
        String email = "hr" + UUID.randomUUID().toString().substring(0, 6) + "@acme-corp.com";
        postJson("/api/auth/register/recruiter", recruiterBody(email, company)).andExpect(status().isCreated());

        assertEquals(CompanyStatus.PENDING,
                companies.findByNameIgnoreCase(company).orElseThrow().getVerificationStatus());
        assertEquals("RECRUITER", users.findByEmailIgnoreCase(email).orElseThrow().getRole().getName().name());
    }

    @Test
    void recruiterRegistration_freeEmailProvider_rejected() throws Exception {
        postJson("/api/auth/register/recruiter", recruiterBody("someone@gmail.com", "Acme Free"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("email"));
    }

    @Test
    void recruiterRegistration_existingCompanyFromOtherDomain_conflict() throws Exception {
        String company = "Globex " + UUID.randomUUID().toString().substring(0, 6);
        postJson("/api/auth/register/recruiter",
                recruiterBody("a" + UUID.randomUUID().toString().substring(0, 5) + "@globex.com", company))
                .andExpect(status().isCreated());
        postJson("/api/auth/register/recruiter",
                recruiterBody("b" + UUID.randomUUID().toString().substring(0, 5) + "@evil-site.com", company))
                .andExpect(status().isConflict());
    }

    @Test
    void recruiterRegistration_existingCompanySameDomain_joinsCompany() throws Exception {
        String company = "Initech " + UUID.randomUUID().toString().substring(0, 6);
        postJson("/api/auth/register/recruiter",
                recruiterBody("a" + UUID.randomUUID().toString().substring(0, 5) + "@initech.com", company))
                .andExpect(status().isCreated());
        postJson("/api/auth/register/recruiter",
                recruiterBody("b" + UUID.randomUUID().toString().substring(0, 5) + "@initech.com", company))
                .andExpect(status().isCreated());
    }

    // ---------------------------------------------------------------- email
    // verification

    @Test
    void login_afterRegistration_succeedsImmediately_byEmailAndPhone() throws Exception {
        String email = uniqueEmail();
        Map<String, Object> body = studentBody(email, "CS010");
        String uniquePhone = "98" + String.format("%08d", Math.abs(email.hashCode()) % 100_000_000);
        body.put("phone", uniquePhone);
        postJson("/api/auth/register/student", body).andExpect(status().isCreated());
        postJson("/api/auth/login", login(email, PW)).andExpect(status().isOk());
        postJson("/api/auth/login", login(uniquePhone, PW)).andExpect(status().isOk());
    }

    @Test
    void verifyEmail_withValidToken_activatesAccount_andIsIdempotent() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "CS011")).andExpect(status().isCreated());
        User u = users.findByEmailIgnoreCase(email).orElseThrow();

        String raw = tokens.issue(u.getId(), TokenType.EMAIL_VERIFY, Duration.ofHours(1)).raw();
        postJson("/api/auth/verify-email", Map.of("token", raw)).andExpect(status().isOk());

        User verified = users.findById(u.getId()).orElseThrow();
        assertTrue(verified.isEmailVerified());
        assertEquals(UserStatus.ACTIVE, verified.getStatus());

        // clicking the link a second time must not error
        postJson("/api/auth/verify-email", Map.of("token", raw)).andExpect(status().isOk());
        postJson("/api/auth/login", login(email, PW)).andExpect(status().isOk());
    }

    @Test
    void verifyEmail_withUnknownToken_badRequest() throws Exception {
        postJson("/api/auth/verify-email", Map.of("token", "does-not-exist")).andExpect(status().isBadRequest());
    }

    @Test
    void verifyEmail_withExpiredToken_badRequest() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "CS012")).andExpect(status().isCreated());
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        String raw = tokens.issue(u.getId(), TokenType.EMAIL_VERIFY, Duration.ofSeconds(-5)).raw();
        postJson("/api/auth/verify-email", Map.of("token", raw)).andExpect(status().isBadRequest());
    }

    @Test
    void verifyEmail_passwordResetTokenCannotBeUsedToVerify() throws Exception {
        String email = uniqueEmail();
        postJson("/api/auth/register/student", studentBody(email, "CS013")).andExpect(status().isCreated());
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        String raw = tokens.issue(u.getId(), TokenType.PASSWORD_RESET, Duration.ofHours(1)).raw();
        postJson("/api/auth/verify-email", Map.of("token", raw)).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- login &
    // session

    @Test
    void login_success_setsHttpOnlyStrictCookies_andReturnsSafeUser() throws Exception {
        String email = registerActiveStudent();
        MvcResult res = loginOk(email);

        // the XSRF-TOKEN cookie is intentionally readable by JS; only the auth cookies
        // must be HttpOnly
        var all = res.getResponse().getHeaders("Set-Cookie");
        var cookies = all.stream().filter(c -> c.startsWith("ch_access") || c.startsWith("ch_refresh")).toList();
        assertEquals(2, cookies.size());
        for (String c : cookies) {
            assertTrue(c.contains("HttpOnly"), c);
            assertTrue(c.contains("SameSite=Strict"), c);
        }
        // the session hint is deliberately readable by JS and carries no secret
        String hint = all.stream().filter(c -> c.startsWith("ch_session")).findFirst().orElseThrow();
        assertTrue(!hint.contains("HttpOnly") && hint.startsWith("ch_session=1"), hint);
        String body = res.getResponse().getContentAsString();
        assertTrue(body.contains("\"role\":\"STUDENT\""));
        assertTrue(!body.contains("password") && !body.contains("Hash"), "no secrets in response");
    }

    @Test
    void me_withAccessCookie_returnsUser() throws Exception {
        String email = registerActiveStudent();
        Cookie access = loginOk(email).getResponse().getCookie("ch_access");
        mvc.perform(get("/api/auth/me").cookie(access))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.role").value("STUDENT"));
    }

    @Test
    void session_probe_alwaysAnswers200_soTheBrowserConsoleStaysClean() throws Exception {
        // anonymous
        mvc.perform(get("/api/auth/session")).andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false))
                .andExpect(jsonPath("$.user").doesNotExist());
        // forged / expired token
        mvc.perform(get("/api/auth/session").cookie(new Cookie("ch_access", "forged.jwt.value")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.authenticated").value(false));
        // valid session
        String email = registerActiveStudent();
        Cookie access = loginOk(email).getResponse().getCookie("ch_access");
        mvc.perform(get("/api/auth/session").cookie(access)).andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.role").value("STUDENT"));
        // suspended account behaves like no session
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(u);
        mvc.perform(get("/api/auth/session").cookie(access)).andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false));
    }

    @Test
    void me_withoutCookie_unauthorized() throws Exception {
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void me_withForgedCookie_unauthorized() throws Exception {
        mvc.perform(get("/api/auth/me").cookie(new Cookie("ch_access", "forged.jwt.value")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void login_wrongPasswordAndUnknownEmail_giveIdenticalGenericError() throws Exception {
        String email = registerActiveStudent();
        String wrongPw = postJson("/api/auth/login", login(email, "Wr0ng!Passw0rd"))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        String unknown = postJson("/api/auth/login", login(uniqueEmail(), "Wr0ng!Passw0rd"))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        assertEquals(mapper.readTree(wrongPw).get("message"), mapper.readTree(unknown).get("message"));
    }

    @Test
    void login_locksAccountAfterRepeatedFailures() throws Exception {
        String email = registerActiveStudent();
        for (int i = 0; i < 5; i++) {
            postJson("/api/auth/login", login(email, "Wr0ng!Passw0rd")).andExpect(status().isUnauthorized());
        }
        // even the correct password is refused while locked
        postJson("/api/auth/login", login(email, PW)).andExpect(status().isLocked());
    }

    @Test
    void login_withWrongRoleTab_isRejectedLikeBadCredentials() throws Exception {
        String email = registerActiveStudent();
        Map<String, Object> body = login(email, PW);
        body.put("role", "ADMIN");
        postJson("/api/auth/login", body).andExpect(status().isUnauthorized());
    }

    @Test
    void login_suspendedAccount_forbidden() throws Exception {
        String email = registerActiveStudent();
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(u);
        postJson("/api/auth/login", login(email, PW)).andExpect(status().isForbidden());
    }

    @Test
    void suspendedUser_losesAccessImmediately_evenWithValidToken() throws Exception {
        String email = registerActiveStudent();
        Cookie access = loginOk(email).getResponse().getCookie("ch_access");
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(u);
        mvc.perform(get("/api/auth/me").cookie(access)).andExpect(status().isUnauthorized());
    }

    // ----------------------------------------------------------------
    // authorization

    @Test
    void studentCannotReachAdminOrRecruiterAreas() throws Exception {
        String email = registerActiveStudent();
        Cookie access = loginOk(email).getResponse().getCookie("ch_access");
        mvc.perform(get("/api/admin/dashboard").cookie(access)).andExpect(status().isForbidden());
        mvc.perform(get("/api/recruiters/me").cookie(access)).andExpect(status().isForbidden());
    }

    @Test
    void anonymousCannotReachProtectedAreas() throws Exception {
        mvc.perform(get("/api/admin/dashboard")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/students/me")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- refresh /
    // logout / csrf

    @Test
    void refresh_rotatesToken_andReuseOfOldTokenRevokesEverySession() throws Exception {
        String email = registerActiveStudent();
        Cookie refresh1 = loginOk(email).getResponse().getCookie("ch_refresh");

        MvcResult rotated = mvc.perform(post("/api/auth/refresh").cookie(refresh1).with(csrf()))
                .andExpect(status().isOk()).andReturn();
        Cookie refresh2 = rotated.getResponse().getCookie("ch_refresh");
        assertTrue(!refresh1.getValue().equals(refresh2.getValue()), "refresh token must rotate");

        // replaying the old token = theft signal
        mvc.perform(post("/api/auth/refresh").cookie(refresh1).with(csrf())).andExpect(status().isUnauthorized());
        // ...which also kills the legitimately rotated token
        mvc.perform(post("/api/auth/refresh").cookie(refresh2).with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void refresh_withoutCookie_unauthorized() throws Exception {
        mvc.perform(post("/api/auth/refresh").with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void logout_revokesRefreshToken_andClearsCookies() throws Exception {
        String email = registerActiveStudent();
        Cookie refresh = loginOk(email).getResponse().getCookie("ch_refresh");

        MvcResult out = mvc.perform(post("/api/auth/logout").cookie(refresh).with(csrf()))
                .andExpect(status().isNoContent()).andReturn();
        assertTrue(out.getResponse().getHeaders("Set-Cookie").stream().allMatch(c -> c.contains("Max-Age=0")));

        mvc.perform(post("/api/auth/refresh").cookie(refresh).with(csrf())).andExpect(status().isUnauthorized());
    }

    @Test
    void logout_withoutCsrfToken_isRejected() throws Exception {
        mvc.perform(post("/api/auth/logout")).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- password
    // reset

    @Test
    void forgotPassword_answersTheSameForKnownAndUnknownEmails() throws Exception {
        String email = registerActiveStudent();
        String known = postJson("/api/auth/forgot-password", Map.of("email", email))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String unknown = postJson("/api/auth/forgot-password", Map.of("email", uniqueEmail()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertEquals(known, unknown);
    }

    @Test
    void resetPassword_flow_changesPassword_signsOutDevices_andTokenIsSingleUse() throws Exception {
        String email = registerActiveStudent();
        Cookie oldRefresh = loginOk(email).getResponse().getCookie("ch_refresh");
        User u = users.findByEmailIgnoreCase(email).orElseThrow();

        String raw = tokens.issue(u.getId(), TokenType.PASSWORD_RESET, Duration.ofMinutes(30)).raw();
        String newPw = "N3w!Secure#Passw0rd";
        Map<String, Object> reset = Map.of("token", raw, "password", newPw, "confirmPassword", newPw);
        postJson("/api/auth/reset-password", reset).andExpect(status().isOk());

        postJson("/api/auth/login", login(email, PW)).andExpect(status().isUnauthorized());
        postJson("/api/auth/login", login(email, newPw)).andExpect(status().isOk());
        mvc.perform(post("/api/auth/refresh").cookie(oldRefresh).with(csrf())).andExpect(status().isUnauthorized());

        postJson("/api/auth/reset-password", reset).andExpect(status().isBadRequest()); // single use
    }

    @Test
    void resetPassword_withWeakPassword_badRequest() throws Exception {
        String email = registerActiveStudent();
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        String raw = tokens.issue(u.getId(), TokenType.PASSWORD_RESET, Duration.ofMinutes(30)).raw();
        postJson("/api/auth/reset-password", Map.of("token", raw, "password", "weak", "confirmPassword", "weak"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void resetPassword_withEmailVerificationToken_badRequest() throws Exception {
        String email = registerActiveStudent();
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        String raw = tokens.issue(u.getId(), TokenType.EMAIL_VERIFY, Duration.ofMinutes(30)).raw();
        postJson("/api/auth/reset-password", Map.of("token", raw, "password", PW, "confirmPassword", PW))
                .andExpect(status().isBadRequest());
    }

    @Test
    void otpPasswordReset_flow_hidesOtpFromResponse_verifiesAndResetsPassword() throws Exception {
        String email = registerActiveStudent();
        User u = users.findByEmailIgnoreCase(email).orElseThrow();

        String otpRes = postJson("/api/auth/forgot-password/otp", Map.of("identifier", email))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(!otpRes.matches(".*\\b\\d{6}\\b.*"), "OTP must never be leaked in API response");

        // Issue a known OTP via TokenService and verify multi-step verify -> reset
        String knownOtp = "654321";
        tokens.issueOtp(u.getId(), TokenType.PASSWORD_RESET, knownOtp, Duration.ofMinutes(10));

        postJson("/api/auth/verify-otp", Map.of("identifier", email, "otp", "000000"))
                .andExpect(status().isBadRequest());
        postJson("/api/auth/verify-otp", Map.of("identifier", email, "otp", knownOtp))
                .andExpect(status().isOk());

        String newPw = "N3w!Otp#Passw0rd";
        postJson("/api/auth/reset-password/otp",
                Map.of("identifier", email, "otp", knownOtp, "password", newPw, "confirmPassword", newPw))
                .andExpect(status().isOk());

        postJson("/api/auth/login", login(email, newPw)).andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- misc

    @Test
    void unknownRoute_returnsJsonErrorWithoutStackTrace() throws Exception {
        String email = registerActiveStudent();
        Cookie access = loginOk(email).getResponse().getCookie("ch_access");
        mvc.perform(get("/api/does-not-exist").cookie(access))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(content().string(not(containsString("Exception"))));
    }

    @Test
    void malformedJson_returnsBadRequest() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{not json"))
                .andExpect(status().isBadRequest());
    }
}
