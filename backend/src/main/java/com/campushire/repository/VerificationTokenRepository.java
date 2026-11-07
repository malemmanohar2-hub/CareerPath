package com.campushire.repository;

import com.campushire.entity.VerificationToken;
import com.campushire.entity.enums.TokenType;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VerificationTokenRepository extends JpaRepository<VerificationToken, Long> {
    Optional<VerificationToken> findByTokenHash(String tokenHash);

    /** Invalidates every still-open token of this type so only the newest link works. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update VerificationToken t set t.usedAt = :now "
            + "where t.userId = :userId and t.type = :type and t.usedAt is null")
    int invalidateOpenTokens(@Param("userId") Long userId, @Param("type") TokenType type, @Param("now") Instant now);
}
