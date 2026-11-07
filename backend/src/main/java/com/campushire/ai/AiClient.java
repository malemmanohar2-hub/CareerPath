package com.campushire.ai;

import java.util.List;
import java.util.function.Consumer;

/**
 * The only door to the language model. Production uses {@link AnthropicAiClient} (official Anthropic Java SDK); BASIC mode and
 * the unit/integration tests never touch it, and tests plug in a fake. Implementations must never log message content or the key,
 * and must report failures as {@link AiException} with a message that is safe to show to a student.
 */
public interface AiClient {

    /** True when a key is configured, i.e. the assistant runs in AI mode. */
    boolean isConfigured();

    /** The model id in use, or null when not configured. */
    String model();

    /**
     * Streams an answer. {@code onDelta} receives text pieces in order; it may throw {@link AiCancelledException} to stop early
     * (the client went away). Returns the stop reason: end_turn, max_tokens or refusal.
     */
    String streamChat(String system, List<ChatTurn> messages, Consumer<String> onDelta);

    /** One non-streaming completion (resume improve / review). Throws {@link AiException} on failure or refusal. */
    String complete(String system, String user, int maxTokens);

    record ChatTurn(String role, String content) {
        public boolean isUser() {
            return "user".equals(role);
        }
    }

    /** Thrown by a delta consumer to abandon the stream; never an error. */
    class AiCancelledException extends RuntimeException {
        public AiCancelledException() {
            super("cancelled", null, false, false);
        }
    }
}
