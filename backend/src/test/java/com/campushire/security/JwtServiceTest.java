package com.campushire.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.config.AppProperties;
import com.campushire.entity.User;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

    private static final String SECRET = "unit-test-secret-that-is-at-least-32-bytes-long!";

    private static AppProperties props(String secret) {
        return new AppProperties("http://localhost:5173", null, new AppProperties.Jwt(secret, 15, 7),
                new AppProperties.Cookie(false), new AppProperties.Cors(List.of()),
                null, null, null);
    }

    private static User user(long id) {
        User u = new User();
        u.setId(id);
        return u;
    }

    @Test
    void roundTripReturnsUserId() {
        JwtService jwt = new JwtService(props(SECRET));
        String token = jwt.createAccessToken(user(42L));
        assertEquals(42L, jwt.parseUserId(token).orElseThrow());
    }

    @Test
    void rejectsTamperedToken() {
        JwtService jwt = new JwtService(props(SECRET));
        String token = jwt.createAccessToken(user(42L));
        String tampered = token.substring(0, token.length() - 2) + (token.endsWith("AA") ? "BB" : "AA");
        assertTrue(jwt.parseUserId(tampered).isEmpty());
    }

    @Test
    void rejectsTokenSignedWithDifferentKey() {
        JwtService jwt = new JwtService(props(SECRET));
        String forged = Jwts.builder().issuer("campushire").subject("1")
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor("a-completely-different-secret-key-0123456789".getBytes(StandardCharsets.UTF_8)))
                .compact();
        assertTrue(jwt.parseUserId(forged).isEmpty());
    }

    @Test
    void rejectsExpiredToken() {
        JwtService jwt = new JwtService(props(SECRET));
        String expired = Jwts.builder().issuer("campushire").subject("1")
                .expiration(new Date(System.currentTimeMillis() - 1_000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();
        assertTrue(jwt.parseUserId(expired).isEmpty());
    }

    @Test
    void rejectsGarbage() {
        JwtService jwt = new JwtService(props(SECRET));
        assertTrue(jwt.parseUserId("not-a-jwt").isEmpty());
    }

    @Test
    void refusesToStartWithShortSecret() {
        assertThrows(IllegalStateException.class, () -> new JwtService(props("too-short")));
    }
}
