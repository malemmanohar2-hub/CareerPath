package com.campushire.dto;

import com.campushire.validation.StrongPassword;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RecruiterRegistrationRequest(
        @NotBlank @Size(min = 2, max = 120) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String fullName,
        @NotBlank @Size(max = 150) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String companyName,
        @NotBlank @Size(max = 100) @Pattern(regexp = "^[^<>]*$", message = "must not contain < or >")
        String designation,
        @NotBlank @Size(max = 190) @Email(regexp = ".+@.+\\..+", message = "must be a valid email address")
        String email,
        @NotBlank @Size(max = 255) @Pattern(regexp = "^https?://[^\\s<>]+$", message = "must start with http:// or https://")
        String companyWebsite,
        @NotBlank @Pattern(regexp = "^[+]?[0-9 ()-]{7,20}$", message = "must be a valid phone number")
        String phone,
        @NotBlank @StrongPassword
        String password,
        @NotBlank
        String confirmPassword) {
}
