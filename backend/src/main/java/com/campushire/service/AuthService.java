package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.dto.EmailRequest;
import com.campushire.dto.LoginRequest;
import com.campushire.dto.LoginResult;
import com.campushire.dto.MessageResponse;
import com.campushire.dto.RecruiterRegistrationRequest;
import com.campushire.dto.ResetPasswordRequest;
import com.campushire.dto.StudentRegistrationRequest;
import com.campushire.dto.UserResponse;
import com.campushire.entity.Company;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.RefreshToken;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.VerificationToken;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.TokenType;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.RefreshTokenRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.repository.VerificationTokenRepository;
import com.campushire.security.JwtService;
import jakarta.annotation.PostConstruct;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {

    private static final String BAD_CREDENTIALS = "Invalid email or password.";
    private static final String BAD_TOKEN = "This link is invalid or has expired.";

    /** Personal mail providers: a recruiter must register with an official company address. */
    private static final Set<String> FREE_MAIL_DOMAINS = Set.of(
            "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "ymail.com", "outlook.com", "hotmail.com",
            "live.com", "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
            "rediffmail.com", "mail.com", "gmx.com");

    private final UserRepository users;
    private final RoleRepository roles;
    private final StudentProfileRepository students;
    private final CompanyRepository companies;
    private final RecruiterProfileRepository recruiters;
    private final RefreshTokenRepository refreshTokens;
    private final VerificationTokenRepository verificationTokens;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final TokenService tokens;
    private final EmailService email;
    private final AuditService audit;
    private final AppProperties props;
    private final SettingsService settings;

    /** Used to burn the same CPU time when an email is unknown, so timing does not reveal which emails exist. */
    private String dummyHash;

    @PostConstruct
    void init() {
        dummyHash = encoder.encode(UUID.randomUUID().toString());
    }

    // ------------------------------------------------------------------ registration

    @Transactional
    public MessageResponse registerStudent(StudentRegistrationRequest r, String ip) {
        if (!settings.bool(SettingsService.STUDENT_REGISTRATION)) {
            throw ApiException.forbidden("Student registration is closed at the moment. Please contact the placement office.");
        }
        requirePasswordsMatch(r.password(), r.confirmPassword());
        String mail = normalizeEmail(r.email());
        assertEmailFree(mail);

        String college = r.collegeName().trim();
        String roll = r.rollNumber().trim();
        if (students.existsByCollegeNameIgnoreCaseAndRollNumberIgnoreCase(college, roll)) {
            throw ApiException.conflict("This roll number is already registered for that college.", "rollNumber");
        }

        User user = newUser(RoleName.STUDENT, mail, r.fullName(), r.phone(), r.password());
        users.save(user);

        StudentProfile profile = new StudentProfile();
        profile.setUser(user);
        profile.setRollNumber(roll);
        profile.setCollegeName(college);
        profile.setDepartment(r.department().trim());
        profile.setAcademicYear(r.academicYear());
        students.save(profile);

        sendVerificationEmail(user);
        audit.log(user.getId(), "STUDENT_REGISTERED", "USER", user.getId(), ip);
        return new MessageResponse("Registration successful. Please check your email to verify your account.");
    }

    @Transactional
    public MessageResponse registerRecruiter(RecruiterRegistrationRequest r, String ip) {
        if (!settings.bool(SettingsService.RECRUITER_REGISTRATION)) {
            throw ApiException.forbidden("Company registration is closed at the moment. Please contact the placement office.");
        }
        requirePasswordsMatch(r.password(), r.confirmPassword());
        String mail = normalizeEmail(r.email());
        String domain = mail.substring(mail.indexOf('@') + 1);

        if (props.auth().blockFreeEmailForRecruiters() && FREE_MAIL_DOMAINS.contains(domain)) {
            throw ApiException.badRequest("Please use your official company email address.", "email");
        }
        assertEmailFree(mail);

        String companyName = r.companyName().trim();
        Company company = companies.findByNameIgnoreCase(companyName).orElse(null);
        if (company == null) {
            company = new Company();
            company.setName(companyName);
            company.setWebsite(r.companyWebsite().trim());
            company.setEmailDomain(domain);
            company.setVerificationStatus(CompanyStatus.PENDING);
            companies.save(company);
        } else {
            // Anyone could type an existing company's name, so a join must come from the same email domain.
            boolean sameDomain = domain.equalsIgnoreCase(company.getEmailDomain());
            boolean usable = company.getVerificationStatus() == CompanyStatus.PENDING
                    || company.getVerificationStatus() == CompanyStatus.APPROVED;
            if (!sameDomain || !usable) {
                throw ApiException.conflict("This company is already registered. "
                        + "Please contact the placement office for access.", "companyName");
            }
        }

        User user = newUser(RoleName.RECRUITER, mail, r.fullName(), r.phone(), r.password());
        users.save(user);

        RecruiterProfile profile = new RecruiterProfile();
        profile.setUser(user);
        profile.setCompany(company);
        profile.setDesignation(r.designation().trim());
        recruiters.save(profile);

        sendVerificationEmail(user);
        audit.log(user.getId(), "RECRUITER_REGISTERED", "USER", user.getId(), ip);
        for (User admin : users.findByRole_NameAndStatus(RoleName.ADMIN, UserStatus.ACTIVE)) {
            email.queue(admin, "NEW_COMPANY_REGISTRATION", "CampusHire: new company registration - " + companyName,
                    "Dear " + admin.getFullName() + ",\n\n" + user.getFullName() + " has registered the company \""
                            + companyName + "\" (" + mail + "). Open Recruiter Verification in CampusHire to review it.\n\n"
                            + "Regards,\nCampusHire", "newco:" + user.getId());
        }
        return new MessageResponse("Registration successful. Verify your email; the placement office will then "
                + "review your company before you can post jobs.");
    }

    // ------------------------------------------------------------------ verification

    @Transactional
    public MessageResponse verifyEmail(String rawToken) {
        VerificationToken token = verificationTokens.findByTokenHash(TokenService.hash(rawToken))
                .filter(t -> t.getType() == TokenType.EMAIL_VERIFY)
                .orElseThrow(() -> ApiException.badRequest(BAD_TOKEN, "token"));
        User user = users.findById(token.getUserId()).orElseThrow(() -> ApiException.badRequest(BAD_TOKEN, "token"));

        if (token.getUsedAt() != null) {
            // Idempotent: a double click or a mail scanner pre-fetching the link must not show an error.
            if (user.isEmailVerified()) {
                return new MessageResponse("Your email is already verified. You can log in.");
            }
            throw ApiException.badRequest(BAD_TOKEN, "token");
        }
        if (token.getExpiresAt().isBefore(Instant.now())) {
            throw ApiException.badRequest(BAD_TOKEN, "token");
        }

        token.setUsedAt(Instant.now());
        user.setEmailVerified(true);
        if (user.getStatus() == UserStatus.PENDING_VERIFICATION) {
            user.setStatus(UserStatus.ACTIVE);
        }
        audit.log(user.getId(), "EMAIL_VERIFIED", "USER", user.getId(), null);
        return new MessageResponse("Email verified. You can now log in.");
    }

    /** Always answers the same way so the endpoint cannot be used to discover which emails are registered. */
    @Transactional
    public MessageResponse resendVerification(EmailRequest r) {
        users.findByEmailIgnoreCase(normalizeEmail(r.email()))
                .filter(u -> !u.isEmailVerified() && u.getStatus() == UserStatus.PENDING_VERIFICATION)
                .ifPresent(this::sendVerificationEmail);
        return new MessageResponse("If that account exists and is unverified, a new verification email has been sent.");
    }

    // ------------------------------------------------------------------ login / session

    /** noRollbackFor: the failed-attempt counter must be saved even though we throw. */
    @Transactional(noRollbackFor = ApiException.class)
    public LoginResult login(LoginRequest r, String ip, String userAgent) {
        User user = users.findByEmailIgnoreCase(normalizeEmail(r.email())).orElse(null);
        if (user == null) {
            encoder.matches(r.password(), dummyHash);
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }

        Instant now = Instant.now();
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            throw ApiException.locked("Too many failed attempts. Try again in a few minutes.");
        }

        if (!encoder.matches(r.password(), user.getPasswordHash())) {
            int failures = user.getFailedLoginCount() + 1;
            if (failures >= props.auth().maxFailedLogins()) {
                user.setLockedUntil(now.plus(Duration.ofMinutes(props.auth().lockMinutes())));
                user.setFailedLoginCount(0);
                audit.log(user.getId(), "ACCOUNT_LOCKED", "USER", user.getId(), ip);
            } else {
                user.setFailedLoginCount(failures);
            }
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }

        // Role tab mismatch looks identical to a wrong password so roles cannot be probed.
        if (r.role() != null && r.role() != user.getRole().getName()) {
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }
        switch (user.getStatus()) {
            case PENDING_VERIFICATION ->
                    throw ApiException.forbidden("Please verify your email before logging in.");
            case SUSPENDED ->
                    throw ApiException.forbidden("This account has been suspended. Contact the placement office.");
            case DELETED -> throw ApiException.unauthorized(BAD_CREDENTIALS);
            default -> { }
        }

        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        audit.log(user.getId(), "LOGIN", "USER", user.getId(), ip);
        return issueSession(user, ip, userAgent);
    }

    /** Rotates the refresh token. Presenting an already-used token means theft: every session is revoked. */
    @Transactional(noRollbackFor = ApiException.class)
    public LoginResult refresh(String rawRefreshToken, String ip, String userAgent) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw ApiException.unauthorized("Session expired. Please log in again.");
        }
        RefreshToken stored = refreshTokens.findByTokenHash(TokenService.hash(rawRefreshToken))
                .orElseThrow(() -> ApiException.unauthorized("Session expired. Please log in again."));
        Instant now = Instant.now();

        if (stored.getRevokedAt() != null) {
            refreshTokens.revokeAllForUser(stored.getUserId(), now);
            audit.log(stored.getUserId(), "REFRESH_TOKEN_REUSE", "USER", stored.getUserId(), ip);
            throw ApiException.unauthorized("Session expired. Please log in again.");
        }
        if (stored.getExpiresAt().isBefore(now)) {
            throw ApiException.unauthorized("Session expired. Please log in again.");
        }
        User user = users.findById(stored.getUserId())
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .orElseThrow(() -> ApiException.unauthorized("Session expired. Please log in again."));

        stored.setRevokedAt(now);
        return issueSession(user, ip, userAgent);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        refreshTokens.findByTokenHash(TokenService.hash(rawRefreshToken)).ifPresent(t -> {
            if (t.getRevokedAt() == null) {
                t.setRevokedAt(Instant.now());
            }
        });
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        User user = users.findById(userId).orElseThrow(() -> ApiException.unauthorized("Authentication required."));
        return toResponse(user);
    }

    // ------------------------------------------------------------------ password reset

    @Transactional
    public MessageResponse forgotPassword(EmailRequest r, String ip) {
        users.findByEmailIgnoreCase(normalizeEmail(r.email()))
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .ifPresent(user -> {
                    TokenService.IssuedToken t = tokens.issue(user.getId(), TokenType.PASSWORD_RESET,
                            Duration.ofMinutes(props.auth().resetTokenMinutes()));
                    String link = props.frontendUrl() + "/reset-password?token=" + t.raw();
                    email.queue(user, "PASSWORD_RESET", "Reset your CampusHire password",
                            "Dear " + user.getFullName() + ",\n\n"
                                    + "We received a request to reset your CampusHire password. Use the link below "
                                    + "within " + props.auth().resetTokenMinutes() + " minutes:\n\n" + link + "\n\n"
                                    + "If you did not request this, you can ignore this email; your password "
                                    + "will not change.\n\nRegards,\nCampusHire Placement Team",
                            "reset:" + t.id());
                    audit.log(user.getId(), "PASSWORD_RESET_REQUESTED", "USER", user.getId(), ip);
                });
        return new MessageResponse("If that email is registered, a password reset link has been sent.");
    }

    @Transactional
    public MessageResponse resetPassword(ResetPasswordRequest r, String ip) {
        requirePasswordsMatch(r.password(), r.confirmPassword());
        VerificationToken token = verificationTokens.findByTokenHash(TokenService.hash(r.token()))
                .filter(t -> t.getType() == TokenType.PASSWORD_RESET)
                .filter(t -> t.getUsedAt() == null && t.getExpiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> ApiException.badRequest(BAD_TOKEN, "token"));
        User user = users.findById(token.getUserId()).orElseThrow(() -> ApiException.badRequest(BAD_TOKEN, "token"));

        Instant now = Instant.now();
        token.setUsedAt(now);
        user.setPasswordHash(encoder.encode(r.password()));
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        refreshTokens.revokeAllForUser(user.getId(), now); // a reset signs out every device
        audit.log(user.getId(), "PASSWORD_RESET", "USER", user.getId(), ip);
        return new MessageResponse("Your password has been reset. Please log in.");
    }

    /** Verifies the current password, sets the new one, signs out every device and re-issues this device's session. */
    @Transactional
    public LoginResult changePassword(Long userId, String currentPassword, String newPassword, String confirm,
                                      String ip, String userAgent) {
        requirePasswordsMatch(newPassword, confirm);
        User user = users.findById(userId).orElseThrow(() -> ApiException.unauthorized("Authentication required."));
        if (!encoder.matches(currentPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("Current password is incorrect.", "currentPassword");
        }
        if (encoder.matches(newPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("Choose a password different from your current one.", "newPassword");
        }
        user.setPasswordHash(encoder.encode(newPassword));
        refreshTokens.revokeAllForUser(user.getId(), Instant.now());
        audit.log(user.getId(), "PASSWORD_CHANGED", "USER", user.getId(), ip);
        return issueSession(users.findById(userId).orElseThrow(), ip, userAgent);
    }

    // ------------------------------------------------------------------ helpers

    private LoginResult issueSession(User user, String ip, String userAgent) {
        String raw = TokenService.newRawToken();
        RefreshToken rt = new RefreshToken();
        rt.setUserId(user.getId());
        rt.setTokenHash(TokenService.hash(raw));
        rt.setExpiresAt(Instant.now().plus(Duration.ofDays(props.jwt().refreshTtlDays())));
        rt.setIpAddress(ip);
        rt.setUserAgent(userAgent == null ? null : userAgent.substring(0, Math.min(userAgent.length(), 255)));
        refreshTokens.save(rt);
        return new LoginResult(toResponse(user), jwt.createAccessToken(user), raw);
    }

    private UserResponse toResponse(User user) {
        CompanyStatus companyStatus = null;
        if (user.getRole().getName() == RoleName.RECRUITER) {
            companyStatus = recruiters.findByUserId(user.getId())
                    .map(rp -> rp.getCompany().getVerificationStatus()).orElse(null);
        }
        return new UserResponse(user.getId(), user.getFullName(), user.getEmail(), user.getRole().getName(),
                user.getStatus(), user.isEmailVerified(), companyStatus);
    }

    private User newUser(RoleName role, String mail, String fullName, String phone, String rawPassword) {
        User user = new User();
        user.setRole(roles.findByName(role).orElseThrow(() -> new IllegalStateException("Role missing: " + role)));
        user.setEmail(mail);
        user.setFullName(fullName.trim());
        user.setPhone(phone == null ? null : phone.trim());
        user.setPasswordHash(encoder.encode(rawPassword));
        user.setStatus(UserStatus.PENDING_VERIFICATION);
        return user;
    }

    private void sendVerificationEmail(User user) {
        TokenService.IssuedToken t = tokens.issue(user.getId(), TokenType.EMAIL_VERIFY,
                Duration.ofHours(props.auth().verifyTokenHours()));
        String link = props.frontendUrl() + "/verify-email?token=" + t.raw();
        email.queue(user, "VERIFY_EMAIL", "Verify your CampusHire account",
                "Dear " + user.getFullName() + ",\n\n"
                        + "Welcome to CampusHire. Please verify your email address using the link below "
                        + "(valid for " + props.auth().verifyTokenHours() + " hours):\n\n" + link + "\n\n"
                        + "If you did not create this account, you can ignore this email.\n\n"
                        + "Regards,\nCampusHire Placement Team",
                "verify:" + t.id());
    }

    private void assertEmailFree(String mail) {
        if (users.existsByEmailIgnoreCase(mail)) {
            throw ApiException.conflict("An account with this email already exists.", "email");
        }
    }

    private static void requirePasswordsMatch(String password, String confirm) {
        if (!password.equals(confirm)) {
            throw ApiException.badRequest("Passwords do not match.", "confirmPassword");
        }
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
