package com.campushire.repository;

import com.campushire.entity.PlacementCredential;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PlacementCredentialRepository extends JpaRepository<PlacementCredential, Long> {

    Optional<PlacementCredential> findByCode(String code);

    boolean existsByCode(String code);

    Optional<PlacementCredential> findByOfferId(Long offerId);

    List<PlacementCredential> findByStudentIdOrderByIssuedAtDescIdDesc(Long studentId);
}
