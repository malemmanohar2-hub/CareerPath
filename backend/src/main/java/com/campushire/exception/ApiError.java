package com.campushire.exception;

import java.time.Instant;
import java.util.List;

/** Uniform error body returned by every endpoint. Never contains stack traces or internals. */
public record ApiError(Instant timestamp, int status, String error, String message, List<FieldIssue> fieldErrors) {
}
