package com.campushire.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import com.campushire.entity.Company;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * Phase 10 security audit. Instead of checking a handful of endpoints by hand, this walks EVERY route the application
 * registers and proves it is behind login, behind the right role and behind CSRF protection, so a new endpoint can never be
 * added unprotected without a test failing. It also probes tokens, injection, mass assignment, error leakage and headers.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SecurityAuditIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    /** The only routes reachable without logging in. Anything else must answer 401. */
    private static final Set<String> PUBLIC_POST = Set.of("/api/auth/login", "/api/auth/verify-email", "/api/auth/resend-verification",
            "/api/auth/forgot-password", "/api/auth/forgot-password/otp", "/api/auth/verify-otp",
            "/api/auth/reset-password", "/api/auth/reset-password/otp", "/api/auth/refresh", "/api/auth/logout");
    private static final Set<String> PUBLIC_GET = Set.of("/api/auth/csrf", "/api/auth/session", "/api/public/settings",
            "/api/public/verify/{code}");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired CompanyRepository companies;
    @Autowired RecruiterProfileRepository recruiterProfiles;
    @Autowired StudentProfileRepository studentProfiles;

    record Route(HttpMethod method, String pattern) {
        String path() {
            return pattern.replaceAll("\\{[^}]+}", "1");
        }

        boolean isPublic() {
            if (method == HttpMethod.POST) {
                return pattern.startsWith("/api/auth/register/") || PUBLIC_POST.contains(pattern);
            }
            return method == HttpMethod.GET && PUBLIC_GET.contains(pattern);
        }

        boolean unsafe() {
            return method != HttpMethod.GET && method != HttpMethod.HEAD && method != HttpMethod.OPTIONS;
        }
    }

    // ---------------------------------------------------------------- helpers

    private List<Route> routes() {
        List<Route> out = new ArrayList<>();
        for (RequestMappingInfo info : mappings.getHandlerMethods().keySet()) {
            Set<RequestMethod> methods = info.getMethodsCondition().getMethods();
            for (String pattern : info.getPatternValues()) {
                if (!pattern.startsWith("/api/")) {
                    continue;
                }
                if (methods.isEmpty()) {
                    out.add(new Route(HttpMethod.GET, pattern));
                }
                for (RequestMethod m : methods) {
                    out.add(new Route(HttpMethod.valueOf(m.name()), pattern));
                }
            }
        }
        out.sort(Comparator.comparing(Route::pattern).thenComparing(r -> r.method().name()));
        return out;
    }

    private MockHttpServletRequestBuilder build(Route r) {
        return request(r.method(), r.path()).contentType(MediaType.APPLICATION_JSON).content("{}");
    }

    private record Account(Cookie cookie, String email) {}

    private Account account(RoleName role) throws Exception {
        String email = role.name().toLowerCase() + UUID.randomUUID().toString().substring(0, 8) + "@audit.test";
        User u = new User();
        u.setRole(roles.findByName(role).orElseThrow());
        u.setEmail(email);
        u.setFullName("Audit " + role);
        u.setPasswordHash(encoder.encode(PW));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        return login(email);
    }

    private Account login(String email) throws Exception {
        MockHttpServletResponse res = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", email, "password", PW)))).andReturn().getResponse();
        assertEquals(200, res.getStatus(), "login failed");
        return new Account(res.getCookie("ch_access"), email);
    }

    /** A recruiter whose company the placement office has approved, so company-only endpoints really run. */
    private Account approvedRecruiter() throws Exception {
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
        assertEquals(201, status(post("/api/auth/register/recruiter").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(reg))));
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
        Company c = recruiterProfiles.findByUserId(u.getId()).orElseThrow().getCompany();
        c.setVerificationStatus(CompanyStatus.APPROVED);
        companies.saveAndFlush(c);
        return login(email);
    }

    /** A fully registered, active student (with a profile), so student-only endpoints really run. */
    private Account realStudent() throws Exception {
        String email = "stud" + UUID.randomUUID().toString().substring(0, 8) + "@audit.test";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Real Student");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "IT");
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        assertEquals(201, status(post("/api/auth/register/student").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(reg))));
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
        return login(email);
    }

    private int status(MockHttpServletRequestBuilder b) throws Exception {
        return mvc.perform(b).andReturn().getResponse().getStatus();
    }

    // ================================================================ route-by-route

    @Test
    void theAuditSeesEveryRouteAndTheListLooksRight() {
        List<Route> all = routes();
        assertTrue(all.size() >= 100, "expected the full API to be registered, found " + all.size());
        assertTrue(all.stream().anyMatch(r -> r.pattern().equals("/api/admin/reports/{type}")));
        assertTrue(all.stream().anyMatch(r -> r.pattern().equals("/api/recruiters/candidates")));
        long publicRoutes = all.stream().filter(Route::isPublic).count();
        assertTrue(publicRoutes <= 17, "the public surface must stay small, found " + publicRoutes);
    }

    @Test
    void everyRouteExceptThePublicOnesRefusesAnAnonymousCallerWith401() throws Exception {
        List<String> leaks = new ArrayList<>();
        int checked = 0;
        for (Route r : routes()) {
            if (r.isPublic()) {
                continue;
            }
            MockHttpServletRequestBuilder b = build(r);
            if (r.unsafe()) {
                b = b.with(csrf()); // isolate the login check from the CSRF check
            }
            int s = status(b);
            checked++;
            if (s != 401) {
                leaks.add(r.method() + " " + r.pattern() + " -> " + s);
            }
        }
        assertTrue(checked > 90, "checked only " + checked);
        assertTrue(leaks.isEmpty(), "routes reachable without logging in:\n" + String.join("\n", leaks));
    }

    @Test
    void theRoleAreasRefuseTheOtherRolesWith403() throws Exception {
        Account student = account(RoleName.STUDENT);
        Account recruiter = account(RoleName.RECRUITER);
        Account admin = account(RoleName.ADMIN);
        List<String> leaks = new ArrayList<>();
        int checked = 0;
        for (Route r : routes()) {
            RoleName owner = r.pattern().startsWith("/api/admin/") ? RoleName.ADMIN
                    : r.pattern().startsWith("/api/students/") ? RoleName.STUDENT
                    : r.pattern().startsWith("/api/recruiters/") ? RoleName.RECRUITER : null;
            if (owner == null) {
                continue;
            }
            for (Map.Entry<RoleName, Account> who : Map.of(RoleName.STUDENT, student, RoleName.RECRUITER, recruiter, RoleName.ADMIN, admin).entrySet()) {
                if (who.getKey() == owner) {
                    continue;
                }
                MockHttpServletRequestBuilder b = build(r).cookie(who.getValue().cookie());
                if (r.unsafe()) {
                    b = b.with(csrf());
                }
                int s = status(b);
                checked++;
                if (s != 403) {
                    leaks.add(who.getKey() + " reached " + r.method() + " " + r.pattern() + " -> " + s);
                }
            }
        }
        assertTrue(checked > 150, "checked only " + checked);
        assertTrue(leaks.isEmpty(), "role boundaries broken:\n" + String.join("\n", leaks));
    }

    @Test
    void everyStateChangingRouteDemandsTheCsrfToken() throws Exception {
        Account admin = account(RoleName.ADMIN);
        List<String> leaks = new ArrayList<>();
        int checked = 0;
        for (Route r : routes()) {
            if (!r.unsafe() || r.isPublic()) {
                continue;
            }
            int s = status(build(r).cookie(admin.cookie())); // logged in, but no CSRF token
            checked++;
            if (s != 403) {
                leaks.add(r.method() + " " + r.pattern() + " -> " + s);
            }
        }
        assertTrue(checked > 40, "checked only " + checked);
        assertTrue(leaks.isEmpty(), "state-changing routes without CSRF protection:\n" + String.join("\n", leaks));
    }

    @Test
    void thePublicRoutesNeverCrashAndLoginSkipsCsrfOnlyBecauseItHasNoSessionYet() throws Exception {
        for (Route r : routes()) {
            if (!r.isPublic()) {
                continue;
            }
            int s = status(build(r));
            assertTrue(s < 500, r.method() + " " + r.pattern() + " crashed with " + s);
        }
        assertEquals(400, status(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{}")), "reaches validation, not a CSRF wall");
    }

    // ================================================================ tokens

    @Test
    void aTamperedForgedOrGarbageTokenIsRejected() throws Exception {
        Account a = account(RoleName.STUDENT);
        String token = a.cookie().getValue();
        assertEquals(200, status(get("/api/notifications").cookie(a.cookie())));

        String flipped = token.substring(0, token.length() - 3) + (token.endsWith("AAA") ? "BBB" : "AAA");
        assertEquals(401, status(get("/api/notifications").cookie(new Cookie("ch_access", flipped))), "signature changed");

        String[] parts = token.split("\\.");
        String payloadAdmin = Base64.getUrlEncoder().withoutPadding().encodeToString("{\"sub\":\"1\",\"role\":\"ADMIN\"}".getBytes(StandardCharsets.UTF_8));
        assertEquals(401, status(get("/api/admin/analytics").cookie(new Cookie("ch_access", parts[0] + "." + payloadAdmin + "." + parts[2]))), "payload swapped");

        String none = Base64.getUrlEncoder().withoutPadding().encodeToString("{\"alg\":\"none\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8))
                + "." + payloadAdmin + ".";
        assertEquals(401, status(get("/api/admin/analytics").cookie(new Cookie("ch_access", none))), "alg none");

        for (String junk : List.of("", "x", "a.b.c", "....", "Bearer " + token, "null", "undefined", "'; DROP TABLE users; --", "x".repeat(5000))) {
            assertEquals(401, status(get("/api/notifications").cookie(new Cookie("ch_access", junk))), "junk token: " + junk.substring(0, Math.min(20, junk.length())));
        }
        assertEquals(401, status(get("/api/notifications").header("Authorization", "Bearer " + token)), "tokens are accepted from the cookie only");
    }

    @Test
    void aSuspendedAccountLosesAccessImmediatelyEvenWithAValidToken() throws Exception {
        Account a = account(RoleName.STUDENT);
        assertEquals(200, status(get("/api/notifications").cookie(a.cookie())));
        User u = users.findByEmailIgnoreCase(a.email()).orElseThrow();
        u.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(u);
        assertEquals(401, status(get("/api/notifications").cookie(a.cookie())));
    }

    @Test
    void aTokenFromOneRoleDoesNotGrantTheAreaOfAnother() throws Exception {
        Account student = account(RoleName.STUDENT);
        assertEquals(403, status(get("/api/admin/analytics").cookie(student.cookie())));
        assertEquals(403, status(get("/api/recruiters/analytics").cookie(student.cookie())));
    }

    // ================================================================ injection

    @Test
    void searchBoxesSurviveHostileInputWithoutErrorsOrDataLeaks() throws Exception {
        Account admin = account(RoleName.ADMIN);
        Account student = realStudent();
        Account recruiter = approvedRecruiter();

        List<String> payloads = List.of("' OR '1'='1", "'; DROP TABLE users; --", "%", "_", "\\", "\\\\", "\"", "%27%20OR%201=1", "${7*7}", "{{7*7}}",
                "<script>alert(1)</script>", "x".repeat(5000), "a\u0000b", "../../etc/passwd", "Robert'); DROP TABLE students;--");
        Map<String, Account> targets = new LinkedHashMap<>();
        targets.put("/api/admin/students?q=", admin);
        targets.put("/api/admin/applications?q=", admin);
        targets.put("/api/admin/emails?q=", admin);
        targets.put("/api/admin/offers?q=", admin);
        targets.put("/api/admin/audit?actor=", admin);
        targets.put("/api/admin/recruiters?q=", admin);
        targets.put("/api/admin/companies?q=", admin);
        targets.put("/api/resources?q=", student);
        targets.put("/api/students/jobs?q=", student);
        targets.put("/api/recruiters/applications?q=", recruiter);
        targets.put("/api/recruiters/candidates?q=", recruiter);
        long usersBefore = users.count();
        for (Map.Entry<String, Account> t : targets.entrySet()) {
            String path = t.getKey().substring(0, t.getKey().indexOf('?'));
            String param = t.getKey().substring(t.getKey().indexOf('?') + 1, t.getKey().length() - 1);
            for (String p : payloads) {
                int s = status(get(path).param(param, p).cookie(t.getValue().cookie()));
                assertTrue(s == 200 || s == 400, path + " with payload '" + p.substring(0, Math.min(20, p.length())) + "' answered " + s);
            }
        }
        assertEquals(usersBefore, users.count(), "no data was harmed");
        // a SQL-looking search finds nothing instead of everything
        String body = mvc.perform(get("/api/admin/students").param("q", "' OR '1'='1").cookie(admin.cookie())).andReturn().getResponse().getContentAsString();
        assertEquals(0, mapper.readTree(body).get("items").size(), "the quote is data, not code");
    }

    @Test
    void markupInTextFieldsIsRefusedAtTheDoor() throws Exception {
        Account admin = account(RoleName.ADMIN);
        Account student = account(RoleName.STUDENT);
        Map<String, Object> ann = Map.of("title", "<img src=x onerror=alert(1)>", "body", "hi", "audience", "ALL", "pinned", false);
        assertEquals(400, status(post("/api/admin/announcements").cookie(admin.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(ann))));
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("fullName", "<script>alert(1)</script>");
        profile.put("department", "IT");
        profile.put("academicYear", 4);
        profile.put("activeBacklogs", 0);
        profile.put("backlogHistory", 0);
        assertEquals(400, status(put("/api/students/me").cookie(student.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(profile))));
    }

    // ================================================================ mass assignment

    @Test
    void extraFieldsInARegistrationCannotGrantARoleOrSkipVerification() throws Exception {
        String email = "mass" + UUID.randomUUID().toString().substring(0, 8) + "@audit.test";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Mallory Mass");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "IT");
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        reg.put("role", "ADMIN");
        reg.put("status", "ACTIVE");
        reg.put("emailVerified", true);
        reg.put("enrollmentStatus", "VERIFIED");
        reg.put("placementStatus", "PLACED");
        assertEquals(201, status(post("/api/auth/register/student").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(reg))));
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        assertEquals(RoleName.STUDENT, u.getRole().getName());
        var profile = studentProfiles.findByUserId(u.getId()).orElseThrow();
        assertEquals("UNVERIFIED", profile.getEnrollmentStatus());
        assertEquals("NOT_PLACED", profile.getPlacementStatus());
        // and trying to log in on the ADMIN tab is rejected
        assertNotEquals(200, status(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", email, "password", PW, "role", "ADMIN")))));
    }

    @Test
    void aStudentCannotMarkThemselvesVerifiedOrPlacedThroughTheirProfile() throws Exception {
        // the profile row exists only for registered students, so create one the normal way
        String email = "prof" + UUID.randomUUID().toString().substring(0, 8) + "@audit.test";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Pat Profile");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "IT");
        reg.put("academicYear", 4);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        assertEquals(201, status(post("/api/auth/register/student").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(reg))));
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        Account pat = login(email);

        Map<String, Object> update = new LinkedHashMap<>();
        update.put("fullName", "Pat Profile");
        update.put("department", "IT");
        update.put("academicYear", 4);
        update.put("graduationYear", 2026);
        update.put("cgpa", 8.0);
        update.put("activeBacklogs", 0);
        update.put("backlogHistory", 0);
        update.put("enrollmentStatus", "VERIFIED");
        update.put("placementStatus", "PLACED");
        update.put("searchable", false);
        assertEquals(200, status(put("/api/students/me").cookie(pat.cookie()).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(update))));
        var profile = studentProfiles.findByUserId(u.getId()).orElseThrow();
        assertEquals("UNVERIFIED", profile.getEnrollmentStatus());
        assertEquals("NOT_PLACED", profile.getPlacementStatus());
        assertTrue(profile.isSearchable(), "visibility has its own endpoint");
    }

    // ================================================================ error leakage and headers

    @Test
    void errorsNeverRevealStackTracesOrInternalNames() throws Exception {
        Account student = account(RoleName.STUDENT);
        List<MockHttpServletResponse> responses = new ArrayList<>();
        responses.add(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{bad json")).andReturn().getResponse());
        responses.add(mvc.perform(get("/api/applications/not-a-number").cookie(student.cookie())).andReturn().getResponse());
        responses.add(mvc.perform(get("/api/does-not-exist").cookie(student.cookie())).andReturn().getResponse());
        responses.add(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_XML).content("<x/>")).andReturn().getResponse());
        responses.add(mvc.perform(get("/api/students/jobs").param("size", "abc").cookie(student.cookie())).andReturn().getResponse());
        for (MockHttpServletResponse r : responses) {
            String body = r.getContentAsString();
            assertTrue(r.getStatus() >= 400 && r.getStatus() < 500, "expected a client error, got " + r.getStatus() + " " + body);
            for (String forbidden : List.of("Exception", "com.campushire", "org.springframework", "java.lang", "at com.", "Caused by", ".java:")) {
                assertFalse(body.contains(forbidden), "leaked '" + forbidden + "' in: " + body);
            }
        }
    }

    @Test
    void everyResponseCarriesTheBasicSecurityHeaders() throws Exception {
        Account student = account(RoleName.STUDENT);
        for (MockHttpServletResponse r : List.of(
                mvc.perform(get("/api/auth/session")).andReturn().getResponse(),
                mvc.perform(get("/api/notifications").cookie(student.cookie())).andReturn().getResponse(),
                mvc.perform(get("/api/admin/analytics").cookie(student.cookie())).andReturn().getResponse(),
                mvc.perform(get("/api/anything")).andReturn().getResponse())) {
            assertEquals("nosniff", r.getHeader("X-Content-Type-Options"));
            assertEquals("DENY", r.getHeader("X-Frame-Options"));
            assertEquals("no-referrer", r.getHeader("Referrer-Policy"));
        }
        String cache = mvc.perform(get("/api/notifications").cookie(student.cookie())).andReturn().getResponse().getHeader("Cache-Control");
        assertTrue(cache != null && (cache.contains("no-store") || cache.contains("no-cache")), "private data must not be cached: " + cache);
    }

    @Test
    void sessionCookiesAreHttpOnlyAndSameSiteStrict() throws Exception {
        String email = account(RoleName.STUDENT).email();
        MockHttpServletResponse res = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", email, "password", PW)))).andReturn().getResponse();
        List<String> cookies = res.getHeaders("Set-Cookie");
        String access = cookies.stream().filter(c -> c.startsWith("ch_access=")).findFirst().orElseThrow();
        String refresh = cookies.stream().filter(c -> c.startsWith("ch_refresh=")).findFirst().orElseThrow();
        for (String c : List.of(access, refresh)) {
            assertTrue(c.contains("HttpOnly"), "script must not read the session: " + c.substring(0, 20));
            assertTrue(c.contains("SameSite=Strict"), "cross-site requests must not carry it: " + c.substring(0, 20));
        }
        assertTrue(refresh.contains("Path=/api/auth"), "the refresh token is only ever sent to the auth endpoints");
        String xsrf = cookies.stream().filter(c -> c.startsWith("XSRF-TOKEN=")).findFirst().orElse(null);
        if (xsrf != null) {
            assertFalse(xsrf.contains("HttpOnly"), "the page's own script must read the CSRF token");
        }
    }

    @Test
    void theLoginResponseDoesNotRevealWhetherAnEmailExists() throws Exception {
        Account real = account(RoleName.STUDENT);
        MockHttpServletResponse wrongPassword = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", real.email(), "password", "Wrong!Passw0rd1")))).andReturn().getResponse();
        MockHttpServletResponse unknown = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", "nobody" + UUID.randomUUID() + "@audit.test", "password", "Wrong!Passw0rd1")))).andReturn().getResponse();
        assertEquals(wrongPassword.getStatus(), unknown.getStatus());
        assertEquals(mapper.readTree(wrongPassword.getContentAsString()).get("message"), mapper.readTree(unknown.getContentAsString()).get("message"));
        String forgotKnown = mvc.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("email", real.email())))).andReturn().getResponse().getContentAsString();
        String forgotUnknown = mvc.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("email", "ghost" + UUID.randomUUID() + "@audit.test")))).andReturn().getResponse().getContentAsString();
        assertEquals(forgotKnown, forgotUnknown, "password reset must answer the same for everyone");
    }

    @Test
    void unsupportedMethodsAreRefusedWithoutDetail() throws Exception {
        Account admin = account(RoleName.ADMIN);
        for (HttpMethod m : List.of(HttpMethod.TRACE, HttpMethod.PATCH, HttpMethod.DELETE)) {
            int s = status(request(m, "/api/admin/analytics").cookie(admin.cookie()).with(csrf()));
            assertTrue(s == 400 || s == 403 || s == 404 || s == 405, m + " answered " + s); // always a refusal, never a success or a crash
        }
    }

    @Test
    void aRecruiterCannotReachAnotherCompanysRecordsByGuessingNumbers() throws Exception {
        // an approved company with no applications: every id it guesses belongs to someone else (or nobody) and looks the same
        Account recruiter = approvedRecruiter();
        for (String path : List.of("/api/recruiters/applications/1", "/api/recruiters/applications/1/resume", "/api/recruiters/applications/2",
                "/api/recruiters/offers/1/summary", "/api/recruiters/jobs/1", "/api/recruiters/jobs/1/criteria", "/api/recruiters/candidates/999999999")) {
            assertEquals(404, status(get(path).cookie(recruiter.cookie())), path);
        }
    }
}
