package com.campushire.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 10-64 chars with upper, lower, digit and special character. (64 max keeps well under BCrypt's 72-byte limit.) */
@Documented
@Constraint(validatedBy = StrongPasswordValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
public @interface StrongPassword {
    String message() default "Password must be 10-64 characters and include upper case, lower case, a number and a special character";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
