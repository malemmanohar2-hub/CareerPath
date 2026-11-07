package com.campushire.exception;

import java.util.List;
import org.springframework.http.HttpStatus;

/** Business-rule failure that maps to a specific HTTP status and a safe, user-facing message. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final List<FieldIssue> fieldErrors;

    public ApiException(HttpStatus status, String message, List<FieldIssue> fieldErrors) {
        super(message);
        this.status = status;
        this.fieldErrors = fieldErrors;
    }

    public HttpStatus getStatus() { return status; }

    public List<FieldIssue> getFieldErrors() { return fieldErrors; }

    public static ApiException badRequest(String message, String field) {
        return new ApiException(HttpStatus.BAD_REQUEST, message,
                field == null ? List.of() : List.of(new FieldIssue(field, message)));
    }

    public static ApiException unauthorized(String message) {
        return new ApiException(HttpStatus.UNAUTHORIZED, message, List.of());
    }

    public static ApiException forbidden(String message) {
        return new ApiException(HttpStatus.FORBIDDEN, message, List.of());
    }

    public static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, message, List.of());
    }

    public static ApiException conflict(String message, String field) {
        return new ApiException(HttpStatus.CONFLICT, message,
                field == null ? List.of() : List.of(new FieldIssue(field, message)));
    }

    public static ApiException locked(String message) {
        return new ApiException(HttpStatus.LOCKED, message, List.of());
    }

    public static ApiException tooManyRequests(String message) {
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS, message, List.of());
    }
}
