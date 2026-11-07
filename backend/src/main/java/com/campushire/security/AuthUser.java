package com.campushire.security;

import com.campushire.entity.enums.RoleName;

/** Authenticated principal placed in the SecurityContext for each request. */
public record AuthUser(Long id, String email, RoleName role) {
}
