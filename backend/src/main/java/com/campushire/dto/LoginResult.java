package com.campushire.dto;

/** Internal hand-off from the service to the controller, which turns the tokens into HttpOnly cookies. */
public record LoginResult(UserResponse user, String accessToken, String refreshToken) {
}
