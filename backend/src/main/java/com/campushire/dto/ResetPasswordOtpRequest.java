package com.campushire.dto;

import com.campushire.validation.StrongPassword;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ResetPasswordOtpRequest(
        @NotBlank @Size(max = 190) String identifier,
        @NotBlank @Pattern(regexp = "^[0-9]{6}$", message = "OTP must be a 6-digit number") String otp,
        @NotBlank @StrongPassword String password,
        @NotBlank String confirmPassword) {
}

