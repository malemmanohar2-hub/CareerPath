package com.campushire.security;

import com.campushire.config.AppProperties;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** Builds the auth cookies. Tokens are HttpOnly so JavaScript (and therefore XSS) can never read them. */
@Component
public class CookieService {

    public static final String ACCESS_COOKIE = "ch_access";
    public static final String REFRESH_COOKIE = "ch_refresh";
    public static final String SESSION_HINT_COOKIE = "ch_session";
    private static final String REFRESH_PATH = "/api/auth";

    private final AppProperties props;

    public CookieService(AppProperties props) {
        this.props = props;
    }

    public ResponseCookie access(String token, Duration ttl) {
        return build(ACCESS_COOKIE, token, "/", ttl);
    }

    public ResponseCookie refresh(String token) {
        return build(REFRESH_COOKIE, token, REFRESH_PATH, Duration.ofDays(props.jwt().refreshTtlDays()));
    }

    /**
     * Non-HttpOnly hint cookie holding no secret ("1"). It only tells the SPA that a session MAY exist, so an
     * anonymous visitor makes no pointless /auth/me and /auth/refresh calls. It grants nothing: the server
     * still authenticates every request from the HttpOnly cookies.
     */
    public ResponseCookie sessionHint() {
        return ResponseCookie.from(SESSION_HINT_COOKIE, "1")
                .httpOnly(false)
                .secure(props.cookie().secure())
                .sameSite("Strict")
                .path("/")
                .maxAge(Duration.ofDays(props.jwt().refreshTtlDays()))
                .build();
    }

    public ResponseCookie clearSessionHint() {
        return ResponseCookie.from(SESSION_HINT_COOKIE, "")
                .httpOnly(false)
                .secure(props.cookie().secure())
                .sameSite("Strict")
                .path("/")
                .maxAge(Duration.ZERO)
                .build();
    }

    public ResponseCookie clearAccess() {
        return build(ACCESS_COOKIE, "", "/", Duration.ZERO);
    }

    public ResponseCookie clearRefresh() {
        return build(REFRESH_COOKIE, "", REFRESH_PATH, Duration.ZERO);
    }

    private ResponseCookie build(String name, String value, String path, Duration maxAge) {
        return ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(props.cookie().secure())
                .sameSite("Strict")
                .path(path)
                .maxAge(maxAge)
                .build();
    }
}
