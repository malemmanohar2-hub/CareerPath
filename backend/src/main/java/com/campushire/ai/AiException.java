package com.campushire.ai;

/** A model-call failure with a message that is safe to show to a student (no key, no provider detail, no request content). */
public class AiException extends RuntimeException {

    public enum Kind { RATE_LIMITED, NOT_CONFIGURED, AUTH, UNREACHABLE, OVERLOADED, MODEL_UNAVAILABLE, REJECTED, REFUSED, OTHER }

    private final Kind kind;

    public AiException(Kind kind, String userMessage) {
        super(userMessage, null, false, false);
        this.kind = kind;
    }

    public Kind kind() {
        return kind;
    }

    /** Already safe to show. */
    public String userMessage() {
        return getMessage();
    }
}
