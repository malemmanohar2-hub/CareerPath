package com.campushire.dto;

import com.campushire.entity.enums.RoleName;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** {@code role} is the login-page tab the user picked. It is only a consistency check, never a grant. */
public record LoginRequest(
        @NotBlank @Email @Size(max = 190) String email,
        @NotBlank @Size(max = 128) String password,
        RoleName role) {
}
