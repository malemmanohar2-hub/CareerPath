package com.campushire.validation;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class StrongPasswordValidatorTest {

    @Test
    void acceptsPasswordWithAllCharacterClasses() {
        assertTrue(StrongPasswordValidator.isStrong("Str0ng!Passw0rd"));
    }

    @Test
    void rejectsTooShort() {
        assertFalse(StrongPasswordValidator.isStrong("Aa1!aaa"));
    }

    @Test
    void rejectsTooLongForBcrypt() {
        assertFalse(StrongPasswordValidator.isStrong("Aa1!" + "a".repeat(61)));
    }

    @Test
    void rejectsMissingUppercase() {
        assertFalse(StrongPasswordValidator.isStrong("str0ng!passw0rd"));
    }

    @Test
    void rejectsMissingLowercase() {
        assertFalse(StrongPasswordValidator.isStrong("STR0NG!PASSW0RD"));
    }

    @Test
    void rejectsMissingDigit() {
        assertFalse(StrongPasswordValidator.isStrong("Strong!Password"));
    }

    @Test
    void rejectsMissingSpecialCharacter() {
        assertFalse(StrongPasswordValidator.isStrong("Strong1Password"));
    }

    @Test
    void rejectsNull() {
        assertFalse(StrongPasswordValidator.isStrong(null));
    }
}
