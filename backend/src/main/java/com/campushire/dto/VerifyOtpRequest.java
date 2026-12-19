package com.campushire.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record VerifyOtpRequest(
        @NotBlank @Size(max = 190) String identifier,
        @NotBlank @Pattern(regexp = "^[0-9]{6}$", message = "OTP must be a 6-digit number") String otp) {
}

