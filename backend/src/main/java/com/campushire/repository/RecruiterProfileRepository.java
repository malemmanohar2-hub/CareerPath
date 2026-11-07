package com.campushire.repository;

import com.campushire.entity.RecruiterProfile;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecruiterProfileRepository extends JpaRepository<RecruiterProfile, Long> {
    Optional<RecruiterProfile> findByUserId(Long userId);

    java.util.List<RecruiterProfile> findByCompanyId(Long companyId);
}
