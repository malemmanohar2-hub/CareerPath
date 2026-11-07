package com.campushire.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.campushire.exception.ApiError;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Per-IP throttle for the unauthenticated auth endpoints (login, register, reset...).
 * Uses the TCP peer address only; X-Forwarded-For is deliberately not trusted because it can be spoofed.
 * Behind a reverse proxy, configure server.forward-headers-strategy so getRemoteAddr() is the real client.
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private static final int MAX_TRACKED = 20_000;

    private final ConcurrentHashMap<String, Bucket> buckets = new ConcurrentHashMap<>();
    private final int perMinute;
    private final ObjectMapper mapper;

    public RateLimitFilter(int perMinute, ObjectMapper mapper) {
        this.perMinute = perMinute;
        this.mapper = mapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !"POST".equals(request.getMethod()) || !path.startsWith("/api/auth/") || path.equals("/api/auth/logout");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (buckets.size() > MAX_TRACKED) {
            buckets.clear(); // crude memory guard against address-spraying
        }
        String key = request.getRemoteAddr() + "|" + request.getRequestURI();
        Bucket bucket = buckets.computeIfAbsent(key, k -> Bucket.builder()
                .addLimit(Bandwidth.builder().capacity(perMinute).refillGreedy(perMinute, Duration.ofMinutes(1)).build())
                .build());
        if (bucket.tryConsume(1)) {
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(429);
        response.setHeader("Retry-After", "60");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        mapper.writeValue(response.getOutputStream(), new ApiError(Instant.now(), 429, "Too Many Requests",
                "Too many requests. Please wait a minute and try again.", List.of()));
    }
}
