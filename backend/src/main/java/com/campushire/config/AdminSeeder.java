package com.campushire.config;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.campushire.validation.StrongPasswordValidator;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Admin accounts can never be created through the public API. The first one is seeded from environment
 * variables (ADMIN_EMAIL / ADMIN_PASSWORD) when no admin exists yet. The password is never logged.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class AdminSeeder implements ApplicationRunner {

    private final AppProperties props;
    private final UserRepository users;
    private final RoleRepository roles;
    private final PasswordEncoder encoder;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        String email = props.admin().email();
        String password = props.admin().password();
        if (email == null || email.isBlank() || password == null || password.isBlank()) {
            return;
        }
        if (users.existsByRole_Name(RoleName.ADMIN)) {
            return;
        }
        if (!StrongPasswordValidator.isStrong(password)) {
            log.warn("ADMIN_PASSWORD does not meet the password policy; admin account was NOT created.");
            return;
        }
        User admin = new User();
        admin.setRole(roles.findByName(RoleName.ADMIN).orElseThrow());
        admin.setEmail(email.trim().toLowerCase(Locale.ROOT));
        admin.setFullName(props.admin().name());
        admin.setPasswordHash(encoder.encode(password));
        admin.setStatus(UserStatus.ACTIVE);
        admin.setEmailVerified(true);
        users.save(admin);
        log.info("Seeded initial admin account for {}", admin.getEmail());
    }
}
