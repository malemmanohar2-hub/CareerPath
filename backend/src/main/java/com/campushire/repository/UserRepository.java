package com.campushire.repository;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    Optional<User> findByPhone(String phone);

    @Query("SELECT u FROM User u WHERE u.phone IS NOT NULL AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(u.phone, ' ', ''), '-', ''), '(', ''), ')', ''), '+', '') LIKE CONCAT('%', :digits)")
    List<User> findByPhoneDigits(@Param("digits") String digits);

    boolean existsByRole_Name(RoleName name);

    List<User> findByRole_NameAndStatus(RoleName name, com.campushire.entity.enums.UserStatus status);

    long countByRole_NameAndStatus(RoleName name, com.campushire.entity.enums.UserStatus status);

    long countByStatus(com.campushire.entity.enums.UserStatus status);
}
