package com.campushire.repository;

import com.campushire.entity.ApplicationScore;
import com.campushire.entity.enums.ReviewCriterion;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ApplicationScoreRepository extends JpaRepository<ApplicationScore, Long> {

    List<ApplicationScore> findByApplicationIdIn(Collection<Long> applicationIds);

    Optional<ApplicationScore> findByApplicationIdAndCriterion(Long applicationId, ReviewCriterion criterion);
}
