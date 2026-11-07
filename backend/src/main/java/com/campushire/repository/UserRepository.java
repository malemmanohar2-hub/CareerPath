package com.campushire.repository;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByRole_Name(RoleName name);

    java.util.List<User> findByRole_NameAndStatus(RoleName name, com.campushire.entity.enums.UserStatus status);

    long countByRole_NameAndStatus(RoleName name, com.campushire.entity.enums.UserStatus status);

    long countByStatus(com.campushire.entity.enums.UserStatus status);
}
