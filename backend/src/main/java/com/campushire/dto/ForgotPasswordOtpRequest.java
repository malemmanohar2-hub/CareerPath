package com.campushire.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ForgotPasswordOtpRequest(
        @NotBlank @Size(max = 190) String identifier) {
}

