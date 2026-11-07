package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.config.AppProperties;
import com.campushire.entity.Offer;
import com.campushire.entity.enums.OfferStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.OfferRepository;
import com.campushire.repository.PlacementCredentialRepository;
import com.campushire.security.VerifyRateLimiter;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Verified placement certificates and the public, unauthenticated verification endpoint. */
class CertificateIntegrationTest extends AdvancedTestBase {

    private static final String NOT_VERIFIED = "This certificate could not be verified.";

    @Autowired OfferRepository offerRepo;
    @Autowired AuditLogRepository audits;
    @Autowired AppProperties props;
    @Autowired VerifyRateLimiter limiter;
    @SpyBean PlacementCredentialRepository credentialRepo;

    @BeforeEach
    void freshLimiter() {
        limiter.reset();
    }

    private record Placed(Account hr, Account student, long offerId) {}

    private Placed offerFor(Account hr, Account student, boolean publish) throws Exception {
        addResume(student, "Java developer");
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        long app = apply(student, job);
        move(hr, app, "SHORTLISTED");
        move(hr, app, "SELECTED");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("applicationId", app);
        m.put("packageLpa", 8.5);
        m.put("designation", "Software Engineer");
        m.put("joiningDate", LocalDate.now().plusMonths(2).toString());
        m.put("location", "Hyderabad");
        m.put("terms", "Probation of six months.");
        m.put("validUntil", Instant.now().plus(7, ChronoUnit.DAYS).toString());
        m.put("publish", publish);
        long offer = body(send(post("/api/recruiters/offers"), hr, m).andExpect(status().isCreated())).get("id").asLong();
        return new Placed(hr, student, offer);
    }

    private Placed accepted() throws Exception {
        Placed p = offerFor(newRecruiter(), newStudent("Asha Rao", true, "Java"), true);
        send(post("/api/students/offers/" + p.offerId() + "/respond"), p.student(), Map.of("accept", true)).andExpect(status().isOk());
        return p;
    }

    private JsonNode certify(Placed p) throws Exception {
        return body(send(post("/api/students/offers/" + p.offerId() + "/certificate"), p.student(), Map.of()).andExpect(status().isOk()));
    }

    private ResultActions lookup(String code, String ip) throws Exception {
        MockHttpServletRequestBuilder b = get("/api/public/verify/{code}", code);
        return mvc.perform(b.with(r -> {
            r.setRemoteAddr(ip);
            return r;
        }));
    }

    private ResultActions lookup(String code) throws Exception {
        return lookup(code, "198.51.100." + (Math.abs(code.hashCode()) % 200 + 1));
    }

    // ---------------------------------------------------------------- issuing

    @Test
    void onlyAnAcceptedOfferCanBeCertified() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        Placed draft = offerFor(hr, s, false);
        send(post("/api/students/offers/" + draft.offerId() + "/certificate"), s, Map.of()).andExpect(status().isNotFound()); // drafts are invisible to the student

        send(post("/api/recruiters/offers/" + draft.offerId() + "/publish"), hr, Map.of()).andExpect(status().isOk());
        send(post("/api/students/offers/" + draft.offerId() + "/certificate"), s, Map.of()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Only an accepted offer can be certified"));

        send(post("/api/students/offers/" + draft.offerId() + "/respond"), s, Map.of("accept", false)).andExpect(status().isOk());
        send(post("/api/students/offers/" + draft.offerId() + "/certificate"), s, Map.of()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Only an accepted offer can be certified"));
        assertEquals(0, credentialRepo.count());
    }

    @Test
    void anAcceptedOfferGetsACertificateWithTheContractFields() throws Exception {
        Placed p = accepted();
        JsonNode c = certify(p);
        assertTrue(Pattern.matches("[A-Za-z0-9]{24}", c.get("code").asText()), c.get("code").asText());
        assertEquals("Asha Rao", c.get("studentName").asText());
        assertEquals("Test College", c.get("college").asText());
        assertEquals(DEPT, c.get("department").asText());
        assertTrue(c.get("company").asText().startsWith("Corp"));
        assertEquals("Software Engineer", c.get("role").asText());
        assertEquals(8.5, c.get("packageLpa").asDouble());
        assertEquals(LocalDate.now().plusMonths(2).toString(), c.get("joiningDate").asText());
        assertFalse(c.get("issuedAt").asText().isBlank());
        assertEquals(props.frontendUrl().replaceAll("/+$", "") + "/verify/" + c.get("code").asText(), c.get("verifyUrl").asText());
        assertTrue(audits.findAll().stream().anyMatch(a -> "CERTIFICATE_ISSUED".equals(a.getAction())));
    }

    @Test
    void issuingIsIdempotentAndKeepsTheSameCode() throws Exception {
        Placed p = accepted();
        String first = certify(p).get("code").asText();
        String second = certify(p).get("code").asText();
        assertEquals(first, second);
        assertEquals(1, credentialRepo.count());
        assertEquals(1, audits.findAll().stream().filter(a -> "CERTIFICATE_ISSUED".equals(a.getAction())).count(), "audited once");
    }

    @Test
    void differentOffersGetDifferentRandomCodes() throws Exception {
        Set<String> codes = new TreeSet<>();
        for (int i = 0; i < 3; i++) {
            codes.add(certify(accepted()).get("code").asText());
        }
        assertEquals(3, codes.size());
    }

    @Test
    void anotherStudentsOfferIsNotFoundAndOtherRolesAreRefused() throws Exception {
        Placed p = accepted();
        Account other = newStudent("Ravi Teja", true, "Java");
        send(post("/api/students/offers/" + p.offerId() + "/certificate"), other, Map.of()).andExpect(status().isNotFound());
        send(post("/api/students/offers/999999999/certificate"), other, Map.of()).andExpect(status().isNotFound());
        send(post("/api/students/offers/" + p.offerId() + "/certificate"), p.hr(), Map.of()).andExpect(status().isForbidden());
        send(post("/api/students/offers/" + p.offerId() + "/certificate"), newAdmin(), Map.of()).andExpect(status().isForbidden());
        mvc.perform(post("/api/students/offers/" + p.offerId() + "/certificate")).andExpect(status().isForbidden()); // no login, no CSRF token
        assertEquals(0, credentialRepo.count());
    }

    // ---------------------------------------------------------------- listing

    @Test
    void theListShowsTheStudentsOwnCertificatesWithThePackageAndCreatesNothing() throws Exception {
        Placed p = accepted();
        as(get("/api/students/certificates"), p.student()).andExpect(status().isOk()).andExpect(jsonPath("$", empty()));
        assertEquals(0, credentialRepo.count(), "listing never creates a credential, even for an accepted offer");

        String code = certify(p).get("code").asText();
        as(get("/api/students/certificates"), p.student()).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].code").value(code))
                .andExpect(jsonPath("$[0].studentName").value("Asha Rao"))
                .andExpect(jsonPath("$[0].role").value("Software Engineer"))
                .andExpect(jsonPath("$[0].packageLpa").value(8.5))
                .andExpect(jsonPath("$[0].verifyUrl", endsWith("/verify/" + code)));

        Account other = newStudent("Ravi Teja", true, "Java");
        as(get("/api/students/certificates"), other).andExpect(status().isOk()).andExpect(jsonPath("$", empty()));
        as(get("/api/students/certificates"), p.hr()).andExpect(status().isForbidden());
        mvc.perform(get("/api/students/certificates")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- public verification

    @Test
    void anyoneCanVerifyAValidCodeWithoutLoggingInAndSeesNothingSensitive() throws Exception {
        Placed p = accepted();
        String code = certify(p).get("code").asText();
        String raw = lookup(code).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.studentName").value("Asha Rao"))
                .andExpect(jsonPath("$.college").value("Test College"))
                .andExpect(jsonPath("$.department").value(DEPT))
                .andExpect(jsonPath("$.company", startsWith("Corp")))
                .andExpect(jsonPath("$.role").value("Software Engineer"))
                .andExpect(jsonPath("$.issuedAt").exists())
                .andReturn().getResponse().getContentAsString();

        List<String> fields = new ArrayList<>();
        mapper.readTree(raw).fieldNames().forEachRemaining(fields::add);
        assertEquals(new TreeSet<>(List.of("valid", "studentName", "college", "department", "company", "role", "issuedAt")), new TreeSet<>(fields));
        assertFalse(raw.contains("8.5"), "no package");
        assertFalse(raw.toLowerCase().contains("lpa"));
        assertFalse(raw.contains(p.student().email()), "no email");
        assertFalse(raw.contains("9876543210"), "no phone");
        assertFalse(raw.contains("\"id\"") || raw.contains("offerId") || raw.contains("studentId") || raw.contains("applicationId"), "no ids");
        assertFalse(raw.contains("joiningDate"));
    }

    @Test
    void aBadOrUnknownCodeIsTheSame404() throws Exception {
        Placed p = accepted();
        String real = certify(p).get("code").asText();
        String unknownWellFormed = "Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2"; // right shape, never issued
        String lowercased = real.toLowerCase();                   // codes are case sensitive
        assertNotEquals(real, lowercased);
        List<String> bad = List.of(unknownWellFormed, "short", real + "x", "has-dash-and-_-underscore1234", "0000000000000000000000000");
        for (String code : bad) {
            lookup(code).andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.message").value(NOT_VERIFIED))
                    .andExpect(header().string("Cache-Control", containsString("no-store")));
        }
        lookup(lowercased).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_VERIFIED));
        lookup(real).andExpect(status().isOk());
    }

    @Test
    void aMalformedCodeNeverReachesTheDatabase() throws Exception {
        for (String bad : List.of("short", "has-dash-and-_-underscore1234", "SELECT * FROM users WHERE 1=1", "cafécafécafécafécaféca", "a".repeat(25), "a".repeat(23))) {
            lookup(bad).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_VERIFIED));
        }
        verify(credentialRepo, never()).findByCode(anyString());
        lookup("Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2").andExpect(status().isNotFound());
        verify(credentialRepo, times(1)).findByCode("Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2");
    }

    @Test
    void aCodeStopsVerifyingWhenItsOfferIsNoLongerAccepted() throws Exception {
        Placed p = accepted();
        String code = certify(p).get("code").asText();
        lookup(code).andExpect(status().isOk());
        Offer o = offerRepo.findById(p.offerId()).orElseThrow();
        o.setStatus(OfferStatus.WITHDRAWN);
        offerRepo.saveAndFlush(o);
        lookup(code).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_VERIFIED));
        as(get("/api/students/certificates"), p.student()).andExpect(status().isOk()).andExpect(jsonPath("$", empty()));
    }

    @Test
    void thirtyLookupsPerMinuteThenTooManyRequests() throws Exception {
        String ip = "203.0.113.77";
        for (int i = 0; i < 30; i++) {
            lookup("Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2", ip).andExpect(status().isNotFound());
        }
        lookup("Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2", ip).andExpect(status().isTooManyRequests())
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(header().string("Retry-After", "60"));
        lookup("short", ip).andExpect(status().isTooManyRequests()); // malformed lookups count too
        lookup("Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2", "203.0.113.78").andExpect(status().isNotFound()); // another address is unaffected
    }

    @Test
    void verificationIsGetOnly() throws Exception {
        mvc.perform(post("/api/public/verify/Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2")).andExpect(status().is4xxClientError());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/public/verify/Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2"))
                .andExpect(status().is4xxClientError());
    }
}
