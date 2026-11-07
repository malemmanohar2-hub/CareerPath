package com.campushire.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/** The student assistant (chat). Nothing the student types is stored on the server. */
public final class AssistantDtos {

    private AssistantDtos() {}

    public static final int MAX_MESSAGES = 20;
    public static final int MAX_CONTENT = 4000;

    public record ChatMessage(
            @NotBlank @Pattern(regexp = "user|assistant", message = "role must be user or assistant") String role,
            @NotBlank @Size(max = MAX_CONTENT, message = "must be at most 4000 characters") String content) {}

    public record ChatRequest(
            @NotNull @Size(min = 1, max = MAX_MESSAGES, message = "must contain 1 to 20 messages") List<@NotNull @Valid ChatMessage> messages,
            @Pattern(regexp = "dashboard|resume|practice|jobs|exams|interviews|other", message = "unknown page") String page,
            Boolean includeProfile) {}

    public record AssistantStatus(String mode, String model, int dailyLimit, int usedToday) {}

    // ------------------------------------------------------------------ server-sent event payloads

    public record MetaEvent(String mode, String model) {}

    public record DeltaEvent(String text) {}

    public record DoneEvent(String stopReason, String mode) {}

    public record ErrorEvent(String message) {}
}
