package com.campushire.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.campushire.config.AppProperties;
import com.campushire.config.DemoDataSeeder;
import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/**
 * Boots the application with the real production profile on top of the test database, to prove the profile used by the
 * Docker deployment starts, and that it hardens what it claims to: secure cookies, no mail dev-console, no demo seeder and a
 * health endpoint that tells strangers nothing.
 */
// COOKIE_SECURE=true mirrors .env.production.example (a developer's own .env, which sets it to false, must not change this test)
@SpringBootTest(properties = "COOKIE_SECURE=true")
@AutoConfigureMockMvc
@ActiveProfiles({"test", "prod"}) // prod last, so its values win over the test profile's
@Transactional
class ProductionProfileIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired ApplicationContext ctx;
    @Autowired AppProperties props;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;

    @Test
    void theProductionProfileStartsAndHardensTheSettingsItPromises() {
        assertTrue(props.cookie().secure(), "cookies must be Secure in production");
        assertFalse(props.mail().devConsole(), "production must really send mail");
        assertTrue(ctx.getBeansOfType(DemoDataSeeder.class).isEmpty(), "no demo data in production");
    }

    @Test
    void sessionCookiesCarryTheSecureFlag() throws Exception {
        String email = "prod" + UUID.randomUUID().toString().substring(0, 8) + "@audit.test";
        User u = new User();
        u.setRole(roles.findByName(RoleName.STUDENT).orElseThrow());
        u.setEmail(email);
        u.setFullName("Prod Check");
        u.setPasswordHash(encoder.encode(PW));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        MockHttpServletResponse res = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", email, "password", PW)))).andReturn().getResponse();
        assertEquals(200, res.getStatus());
        List<String> cookies = res.getHeaders("Set-Cookie");
        for (String name : List.of("ch_access=", "ch_refresh=")) {
            String c = cookies.stream().filter(x -> x.startsWith(name)).findFirst().orElseThrow();
            assertTrue(c.contains("Secure"), name + " must be Secure: " + c.substring(0, Math.min(40, c.length())));
            assertTrue(c.contains("HttpOnly") && c.contains("SameSite=Strict"));
        }
    }

    @Test
    void theHealthEndpointAnswersButRevealsNothing() throws Exception {
        MockHttpServletResponse res = mvc.perform(get("/actuator/health")).andReturn().getResponse();
        assertEquals(200, res.getStatus());
        assertEquals("{\"status\":\"UP\"}", res.getContentAsString(), "no components, no details");
        assertTrue(List.of(401, 403, 404).contains(mvc.perform(get("/actuator/env")).andReturn().getResponse().getStatus()));
        assertTrue(List.of(401, 403, 404).contains(mvc.perform(get("/actuator/beans")).andReturn().getResponse().getStatus()));
        assertTrue(List.of(401, 403, 404).contains(mvc.perform(get("/actuator/heapdump")).andReturn().getResponse().getStatus()));
    }

    @Test
    void clientErrorsDoNotLeakInternals() throws Exception {
        MockHttpServletResponse res = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{broken")).andReturn().getResponse();
        assertTrue(res.getStatus() >= 400 && res.getStatus() < 500);
        for (String leak : List.of("Exception", "com.campushire", "org.springframework", "Caused by")) {
            assertFalse(res.getContentAsString().contains(leak), "leaked " + leak);
        }
    }
}
