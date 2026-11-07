package com.campushire.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Typed view of the "campushire.*" block in application.yml. */
@ConfigurationProperties(prefix = "campushire")
public record AppProperties(
        String frontendUrl,
        Storage storage,
        Jwt jwt,
        Cookie cookie,
        Cors cors,
        Auth auth,
        Mail mail,
        Admin admin) {

    public record Storage(String root) {}

    public record Jwt(String secret, int accessTtlMinutes, int refreshTtlDays) {}

    public record Cookie(boolean secure) {}

    public record Cors(List<String> allowedOrigins) {}

    public record Auth(int maxFailedLogins, int lockMinutes, int verifyTokenHours, int resetTokenMinutes,
                       boolean blockFreeEmailForRecruiters, int rateLimitPerMinute) {}

    public record Mail(String from, boolean devConsole) {}

    public record Admin(String email, String password, String name) {}
}
