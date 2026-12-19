package com.campushire.service;

import com.campushire.entity.VerificationToken;
import com.campushire.entity.enums.TokenType;
import com.campushire.repository.VerificationTokenRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Creates single-use verification / reset tokens. The database only ever sees a SHA-256 hash. */
@Service
@RequiredArgsConstructor
public class TokenService {

    public record IssuedToken(Long id, String raw) {}

    private static final SecureRandom RANDOM = new SecureRandom();

    private final VerificationTokenRepository tokens;

    /** 256 bits of randomness, URL-safe. */
    public static String newRawToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String hash(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Issues a new token and invalidates any earlier still-open token of the same type for the user. */
    @Transactional
    public IssuedToken issue(Long userId, TokenType type, Duration ttl) {
        Instant now = Instant.now();
        tokens.invalidateOpenTokens(userId, type, now);
        String raw = newRawToken();
        VerificationToken t = new VerificationToken();
        t.setUserId(userId);
        t.setType(type);
        t.setTokenHash(hash(raw));
        t.setExpiresAt(now.plus(ttl));
        tokens.save(t);
        return new IssuedToken(t.getId(), raw);
    }

    /** Issues a 6-digit OTP token and invalidates any earlier still-open token of the same type for the user. */
    @Transactional
    public IssuedToken issueOtp(Long userId, TokenType type, String otp, Duration ttl) {
        Instant now = Instant.now();
        tokens.invalidateOpenTokens(userId, type, now);
        VerificationToken t = new VerificationToken();
        t.setUserId(userId);
        t.setType(type);
        t.setTokenHash(hash(otp));
        t.setExpiresAt(now.plus(ttl));
        tokens.save(t);
        return new IssuedToken(t.getId(), otp);
    }
}
