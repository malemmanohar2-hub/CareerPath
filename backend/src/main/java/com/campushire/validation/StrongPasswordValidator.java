package com.campushire.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class StrongPasswordValidator implements ConstraintValidator<StrongPassword, String> {

    /** Reusable by services that need the same rule outside bean validation (e.g. admin seeding). */
    public static boolean isStrong(String pw) {
        if (pw == null || pw.length() < 10 || pw.length() > 64) {
            return false;
        }
        boolean upper = false, lower = false, digit = false, special = false;
        for (char c : pw.toCharArray()) {
            if (Character.isUpperCase(c)) upper = true;
            else if (Character.isLowerCase(c)) lower = true;
            else if (Character.isDigit(c)) digit = true;
            else if (!Character.isWhitespace(c)) special = true;
        }
        return upper && lower && digit && special;
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        // null/blank is handled by @NotBlank so the user sees one message, not two
        return value == null || isStrong(value);
    }
}
