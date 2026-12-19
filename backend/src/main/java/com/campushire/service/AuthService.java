package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.dto.EmailRequest;
import com.campushire.dto.ForgotPasswordOtpRequest;
import com.campushire.dto.LoginRequest;
import com.campushire.dto.LoginResult;
import com.campushire.dto.MessageResponse;
import com.campushire.dto.RecruiterRegistrationRequest;
import com.campushire.dto.ResetPasswordOtpRequest;
import com.campushire.dto.ResetPasswordRequest;
import com.campushire.dto.StudentRegistrationRequest;
import com.campushire.dto.UserResponse;
import com.campushire.dto.VerifyOtpRequest;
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
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

    private static final String BAD_CREDENTIALS = "Invalid email or password.";
    private static final String BAD_TOKEN = "This link is invalid or has expired.";
    private static final SecureRandom OTP_RANDOM = new SecureRandom();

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

        // Email verification bypassed: auto-activate new student
        audit.log(user.getId(), "STUDENT_REGISTERED", "USER", user.getId(), ip);
        return new MessageResponse("Registration successful. Please log in.");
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

        // Email verification bypassed: auto-activate new recruiter
        audit.log(user.getId(), "RECRUITER_REGISTERED", "USER", user.getId(), ip);
        for (User admin : users.findByRole_NameAndStatus(RoleName.ADMIN, UserStatus.ACTIVE)) {
            email.queue(admin, "NEW_COMPANY_REGISTRATION", "CampusHire: new company registration - " + companyName,
                    "Dear " + admin.getFullName() + ",\n\n" + user.getFullName() + " has registered the company \""
                            + companyName + "\" (" + mail + "). Open Recruiter Verification in CampusHire to review it.\n\n"
                            + "Regards,\nCampusHire", "newco:" + user.getId());
        }
        return new MessageResponse("Registration successful. Please log in; the placement office will "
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
        List<User> candidates = findUsersByIdentifier(r.email());
        if (candidates.isEmpty()) {
            encoder.matches(r.password(), dummyHash);
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }

        // Filter by role tab if role was provided
        List<User> roleMatched = candidates.stream()
                .filter(u -> r.role() == null || u.getRole().getName() == r.role())
                .toList();

        if (roleMatched.isEmpty()) {
            encoder.matches(r.password(), dummyHash);
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }

        Instant now = Instant.now();

        // If exactly one account matches, check lockout before verifying password so repeated guesses keep returning 423.
        if (roleMatched.size() == 1) {
            User single = roleMatched.get(0);
            if (single.getLockedUntil() != null && single.getLockedUntil().isAfter(now)) {
                throw ApiException.locked("Too many failed attempts. Try again in a few minutes.");
            }
        }

        // When multiple accounts share the same phone number, match by password!
        User user = null;
        for (User candidate : roleMatched) {
            if (encoder.matches(r.password(), candidate.getPasswordHash())) {
                user = candidate;
                break;
            }
        }

        if (user == null) {
            if (roleMatched.size() == 1) {
                User single = roleMatched.get(0);
                int failures = single.getFailedLoginCount() + 1;
                if (failures >= props.auth().maxFailedLogins()) {
                    single.setLockedUntil(now.plus(Duration.ofMinutes(props.auth().lockMinutes())));
                    single.setFailedLoginCount(0);
                    audit.log(single.getId(), "ACCOUNT_LOCKED", "USER", single.getId(), ip);
                } else {
                    single.setFailedLoginCount(failures);
                }
            }
            throw ApiException.unauthorized(BAD_CREDENTIALS);
        }

        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            throw ApiException.locked("Too many failed attempts. Try again in a few minutes.");
        }

        if (user.getStatus() == UserStatus.PENDING_VERIFICATION) {
            user.setStatus(UserStatus.ACTIVE);
            user.setEmailVerified(true);
        }
        switch (user.getStatus()) {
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

    @Transactional
    public MessageResponse forgotPasswordOtp(ForgotPasswordOtpRequest r, String ip) {
        List<User> userList = findUsersByIdentifier(r.identifier()).stream()
                .filter(u -> u.getStatus() == UserStatus.ACTIVE || u.getStatus() == UserStatus.PENDING_VERIFICATION)
                .toList();
        if (userList.isEmpty()) {
            return new MessageResponse("If an active account exists with that phone number or email, an OTP has been sent.");
        }

        Duration ttl = Duration.ofMinutes(15);

        for (User user : userList) {
            // Generate a unique, cryptographically secure 6-digit OTP per account to avoid duplicate hash collision
            String userOtp;
            do {
                userOtp = String.format(Locale.ROOT, "%06d", OTP_RANDOM.nextInt(1_000_000));
            } while (verificationTokens.findByTokenHash(TokenService.hash(userOtp)).isPresent());

            TokenService.IssuedToken t = tokens.issueOtp(user.getId(), TokenType.PASSWORD_RESET, userOtp, ttl);
            log.info("=== [CampusHire OTP] Generated Password Reset OTP for user '{}' (id: {}, email: {}) ===",
                    user.getFullName(), user.getId(), user.getEmail());

            // Queue real-time email
            email.queue(user, "PASSWORD_RESET_OTP", "CampusHire: Password Reset OTP",
                    "Dear " + user.getFullName() + ",\n\n"
                            + "Your OTP to reset your CampusHire account password is:\n\n"
                            + "    " + userOtp + "\n\n"
                            + "This OTP is valid for 15 minutes. If you did not request this, please ignore this email.\n\n"
                            + "Regards,\nCampusHire Placement Team",
                    "otp:" + t.id());

            audit.log(user.getId(), "PASSWORD_RESET_OTP_REQUESTED", "USER", user.getId(), ip);
        }

        User primary = userList.get(0);
        String targetMask = maskEmail(primary.getEmail());

        return new MessageResponse("A 6-digit verification OTP has been sent to your registered email address (" + targetMask + "). Please check your inbox (and Spam folder).");
    }

    @Transactional(readOnly = true)
    public MessageResponse verifyOtp(VerifyOtpRequest r) {
        List<User> userList = findUsersByIdentifier(r.identifier());
        if (userList.isEmpty()) {
            throw ApiException.badRequest("Invalid request or OTP.", "otp");
        }

        String hash = TokenService.hash(r.otp().trim());
        Instant now = Instant.now();

        boolean valid = false;
        for (User user : userList) {
            Optional<VerificationToken> opt = verificationTokens.findByTokenHash(hash)
                    .filter(t -> t.getType() == TokenType.PASSWORD_RESET)
                    .filter(t -> t.getUserId().equals(user.getId()))
                    .filter(t -> t.getUsedAt() == null && t.getExpiresAt().isAfter(now));
            if (opt.isPresent()) {
                valid = true;
                break;
            }
        }

        if (!valid) {
            throw ApiException.badRequest("Invalid or expired OTP. Please check your email and try again.", "otp");
        }

        return new MessageResponse("OTP verified successfully. You can now set your new password.");
    }

    @Transactional
    public MessageResponse resetPasswordOtp(ResetPasswordOtpRequest r, String ip) {
        requirePasswordsMatch(r.password(), r.confirmPassword());
        List<User> userList = findUsersByIdentifier(r.identifier());
        if (userList.isEmpty()) {
            throw ApiException.badRequest("Invalid request or OTP.", "otp");
        }

        String hash = TokenService.hash(r.otp().trim());
        Instant now = Instant.now();

        VerificationToken validToken = null;
        User matchedUser = null;
        for (User user : userList) {
            Optional<VerificationToken> opt = verificationTokens.findByTokenHash(hash)
                    .filter(t -> t.getType() == TokenType.PASSWORD_RESET)
                    .filter(t -> t.getUserId().equals(user.getId()))
                    .filter(t -> t.getUsedAt() == null && t.getExpiresAt().isAfter(now));
            if (opt.isPresent()) {
                validToken = opt.get();
                matchedUser = user;
                break;
            }
        }

        if (validToken == null || matchedUser == null) {
            throw ApiException.badRequest("Invalid or expired OTP. Please request a new one.", "otp");
        }

        validToken.setUsedAt(now);
        String encoded = encoder.encode(r.password());

        // Update password for the matched user account
        matchedUser.setPasswordHash(encoded);
        matchedUser.setFailedLoginCount(0);
        matchedUser.setLockedUntil(null);
        refreshTokens.revokeAllForUser(matchedUser.getId(), now);
        audit.log(matchedUser.getId(), "PASSWORD_RESET_OTP_SUCCESS", "USER", matchedUser.getId(), ip);

        return new MessageResponse("Your password has been changed successfully. Please log in.");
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
        user.setStatus(UserStatus.ACTIVE);
        user.setEmailVerified(true);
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

    public List<User> findUsersByIdentifier(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return List.of();
        }
        String clean = identifier.trim();
        if (clean.contains("@")) {
            return users.findByEmailIgnoreCase(normalizeEmail(clean))
                    .map(List::of)
                    .orElseGet(List::of);
        }
        String digits = clean.replaceAll("[^0-9]", "");
        if (!digits.isBlank()) {
            String searchDigits = digits.length() >= 10 ? digits.substring(digits.length() - 10) : digits;
            List<User> matched = users.findByPhoneDigits(searchDigits);
            if (!matched.isEmpty()) {
                return matched;
            }
        }
        return users.findByPhone(clean).map(List::of).orElseGet(List::of);
    }

    public User findUserByIdentifier(String identifier) {
        List<User> list = findUsersByIdentifier(identifier);
        return list.isEmpty() ? null : list.get(0);
    }

    private static String maskPhone(String phone) {
        if (phone == null || phone.length() < 4) return phone;
        String digits = phone.replaceAll("[^0-9]", "");
        if (digits.length() <= 4) return phone;
        return digits.substring(0, 2) + "******" + digits.substring(digits.length() - 2);
    }

    private static String maskEmail(String email) {
        int at = email.indexOf('@');
        if (at <= 2) return email;
        return email.substring(0, 2) + "***" + email.substring(at);
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
