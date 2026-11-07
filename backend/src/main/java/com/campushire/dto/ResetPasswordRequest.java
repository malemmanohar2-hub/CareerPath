package com.campushire.dto;

import com.campushire.validation.StrongPassword;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ResetPasswordRequest(
        @NotBlank @Size(max = 200) String token,
        @NotBlank @StrongPassword String password,
        @NotBlank String confirmPassword) {
}
