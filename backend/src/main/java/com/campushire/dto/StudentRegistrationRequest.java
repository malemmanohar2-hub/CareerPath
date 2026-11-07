package com.campushire.dto;

import com.campushire.validation.StrongPassword;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record StudentRegistrationRequest(
        @NotBlank @Size(min = 2, max = 120) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String fullName,
        @NotBlank @Size(max = 190) @Email(regexp = ".+@.+\\..+", message = "must be a valid email address")
        String email,
        @NotBlank @Size(max = 40) @Pattern(regexp = "^[A-Za-z0-9._/-]+$", message = "may only contain letters, numbers, . _ / -")
        String rollNumber,
        @NotBlank @Size(max = 150) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String collegeName,
        @NotBlank @Size(max = 100) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String department,
        @NotNull @Min(1) @Max(6)
        Integer academicYear,
        @NotBlank @Pattern(regexp = "^[+]?[0-9 ()-]{7,20}$", message = "must be a valid phone number")
        String phone,
        @NotBlank @StrongPassword
        String password,
        @NotBlank
        String confirmPassword) {
}
