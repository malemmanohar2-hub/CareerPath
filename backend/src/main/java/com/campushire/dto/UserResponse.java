package com.campushire.dto;

import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;

/** Safe projection of a user. Never contains the password hash, tokens or lock counters. */
public record UserResponse(
        Long id,
        String fullName,
        String email,
        RoleName role,
        UserStatus status,
        boolean emailVerified,
        CompanyStatus companyStatus) {
}
