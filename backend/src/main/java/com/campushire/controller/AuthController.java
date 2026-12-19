package com.campushire.controller;

import com.campushire.dto.EmailRequest;
import com.campushire.dto.ForgotPasswordOtpRequest;
import com.campushire.dto.LoginRequest;
import com.campushire.dto.LoginResult;
import com.campushire.dto.MessageResponse;
import com.campushire.dto.RecruiterRegistrationRequest;
import com.campushire.dto.ResetPasswordOtpRequest;
import com.campushire.dto.ResetPasswordRequest;
import com.campushire.dto.StudentRegistrationRequest;
import com.campushire.dto.TokenRequest;
import com.campushire.dto.UserResponse;
import com.campushire.dto.VerifyOtpRequest;
import com.campushire.security.AuthUser;
import com.campushire.security.CookieService;
import com.campushire.security.JwtService;
import com.campushire.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService auth;
    private final CookieService cookies;
    private final JwtService jwt;

    @PostMapping("/register/student")
    public ResponseEntity<MessageResponse> registerStudent(@Valid @RequestBody StudentRegistrationRequest body,
                                                           HttpServletRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(auth.registerStudent(body, req.getRemoteAddr()));
    }

    @PostMapping("/register/recruiter")
    public ResponseEntity<MessageResponse> registerRecruiter(@Valid @RequestBody RecruiterRegistrationRequest body,
                                                             HttpServletRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(auth.registerRecruiter(body, req.getRemoteAddr()));
    }

    @PostMapping("/login")
    public ResponseEntity<UserResponse> login(@Valid @RequestBody LoginRequest body, HttpServletRequest req) {
        LoginResult result = auth.login(body, req.getRemoteAddr(), req.getHeader(HttpHeaders.USER_AGENT));
        return withSessionCookies(result);
    }

    @PostMapping("/refresh")
    public ResponseEntity<UserResponse> refresh(
            @CookieValue(name = CookieService.REFRESH_COOKIE, required = false) String refreshToken,
            HttpServletRequest req) {
        LoginResult result = auth.refresh(refreshToken, req.getRemoteAddr(), req.getHeader(HttpHeaders.USER_AGENT));
        return withSessionCookies(result);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = CookieService.REFRESH_COOKIE, required = false) String refreshToken) {
        auth.logout(refreshToken);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, cookies.clearAccess().toString())
                .header(HttpHeaders.SET_COOKIE, cookies.clearRefresh().toString())
                .header(HttpHeaders.SET_COOKIE, cookies.clearSessionHint().toString())
                .build();
    }

    @PostMapping("/verify-email")
    public MessageResponse verifyEmail(@Valid @RequestBody TokenRequest body) {
        return auth.verifyEmail(body.token());
    }

    @PostMapping("/resend-verification")
    public MessageResponse resendVerification(@Valid @RequestBody EmailRequest body) {
        return auth.resendVerification(body);
    }

    @PostMapping("/forgot-password")
    public MessageResponse forgotPassword(@Valid @RequestBody EmailRequest body, HttpServletRequest req) {
        return auth.forgotPassword(body, req.getRemoteAddr());
    }

    @PostMapping("/forgot-password/otp")
    public MessageResponse forgotPasswordOtp(@Valid @RequestBody ForgotPasswordOtpRequest body, HttpServletRequest req) {
        return auth.forgotPasswordOtp(body, req.getRemoteAddr());
    }

    @PostMapping("/verify-otp")
    public MessageResponse verifyOtp(@Valid @RequestBody VerifyOtpRequest body) {
        return auth.verifyOtp(body);
    }

    @PostMapping("/reset-password")
    public MessageResponse resetPassword(@Valid @RequestBody ResetPasswordRequest body, HttpServletRequest req) {
        return auth.resetPassword(body, req.getRemoteAddr());
    }

    @PostMapping("/reset-password/otp")
    public MessageResponse resetPasswordOtp(@Valid @RequestBody ResetPasswordOtpRequest body, HttpServletRequest req) {
        return auth.resetPasswordOtp(body, req.getRemoteAddr());
    }

    /** Logged-in users only (and CSRF-protected). Signs out all other devices and keeps this one signed in. */
    @PostMapping("/change-password")
    public ResponseEntity<UserResponse> changePassword(@AuthenticationPrincipal AuthUser principal,
                                                       @Valid @RequestBody com.campushire.dto.StudentDtos.ChangePasswordRequest body,
                                                       HttpServletRequest req) {
        LoginResult result = auth.changePassword(principal.id(), body.currentPassword(), body.newPassword(),
                body.confirmPassword(), req.getRemoteAddr(), req.getHeader(HttpHeaders.USER_AGENT));
        return withSessionCookies(result);
    }

    /** The SPA calls this on load to learn who is logged in; it never trusts browser storage for the role. */
    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal AuthUser principal) {
        return auth.me(principal.id());
    }

    /**
     * Session probe for the SPA's first page load. It ALWAYS answers 200: {authenticated:true,user} or
     * {authenticated:false}. An expired or missing session is a normal state here, not an error, so the browser
     * console stays clean (a 401 would be logged as a failed request).
     */
    @GetMapping("/session")
    public SessionResponse session(@AuthenticationPrincipal AuthUser principal) {
        if (principal == null) {
            return new SessionResponse(false, null);
        }
        return new SessionResponse(true, auth.me(principal.id()));
    }

    public record SessionResponse(boolean authenticated, UserResponse user) {}

    /** Touching any GET makes the CSRF cookie available; this gives the SPA an explicit, cheap way to do it. */
    @GetMapping("/csrf")
    public ResponseEntity<Void> csrf() {
        return ResponseEntity.noContent().build();
    }

    private ResponseEntity<UserResponse> withSessionCookies(LoginResult result) {
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookies.access(result.accessToken(), jwt.accessTtl()).toString())
                .header(HttpHeaders.SET_COOKIE, cookies.refresh(result.refreshToken()).toString())
                .header(HttpHeaders.SET_COOKIE, cookies.sessionHint().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(result.user());
    }
}
