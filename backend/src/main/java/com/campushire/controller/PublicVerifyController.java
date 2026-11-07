package com.campushire.controller;

import com.campushire.dto.AdvancedDtos.PublicVerification;
import com.campushire.exception.ApiException;
import com.campushire.security.VerifyRateLimiter;
import com.campushire.service.CredentialService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** No login (GET only, permit-all in SecurityConfig). Rate limited per client address; never cached. */
@RestController
@RequestMapping("/api/public/verify")
@RequiredArgsConstructor
public class PublicVerifyController {

    private final CredentialService credentials;
    private final VerifyRateLimiter limiter;

    @GetMapping("/{code}")
    public ResponseEntity<PublicVerification> verify(@PathVariable String code, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store"); // also on the 404 and 429 answers below
        if (!limiter.tryAcquire(request.getRemoteAddr())) {
            response.setHeader("Retry-After", "60");
            throw ApiException.tooManyRequests("Too many lookups. Please wait a minute and try again.");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(credentials.verify(code));
    }
}
