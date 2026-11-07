package com.campushire.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.http.StreamResponse;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.BadRequestException;
import com.anthropic.errors.InternalServerException;
import com.anthropic.errors.NotFoundException;
import com.anthropic.errors.PermissionDeniedException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.errors.UnauthorizedException;
import com.anthropic.errors.UnprocessableEntityException;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.RawMessageStreamEvent;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.TextBlock;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Talks to Claude through the official Anthropic Java SDK. The SDK client is built only when an API key is configured.
 * Adaptive thinking is the model's default and is left alone; no temperature/top_p/top_k is ever sent (rejected by current models).
 * Message content and the key are never logged; only the HTTP status / error class of a failure is.
 */
@Component
@Slf4j
public class AnthropicAiClient implements AiClient {

    private final AiProperties props;
    private final AnthropicClient client; // null in BASIC mode

    public AnthropicAiClient(AiProperties props) {
        this.props = props;
        this.client = props.hasKey()
                ? AnthropicOkHttpClient.builder()
                        .apiKey(props.apiKey().trim())
                        .timeout(Duration.ofSeconds(Math.max(10, props.timeoutSeconds())))
                        .maxRetries(2)
                        .build()
                : null;
    }

    @PreDestroy
    void close() {
        if (client != null) {
            client.close();
        }
    }

    @Override
    public boolean isConfigured() {
        return client != null;
    }

    @Override
    public String model() {
        return client == null ? null : props.model();
    }

    @Override
    public String streamChat(String system, List<ChatTurn> messages, Consumer<String> onDelta) {
        requireClient();
        MessageCreateParams.Builder b = baseParams(system, props.maxTokens());
        for (ChatTurn t : messages) {
            if (t.isUser()) {
                b.addUserMessage(t.content());
            } else {
                b.addAssistantMessage(t.content());
            }
        }
        AtomicReference<String> stop = new AtomicReference<>();
        try (StreamResponse<RawMessageStreamEvent> stream = client.messages().createStreaming(b.build())) {
            stream.stream().forEach(event -> {
                event.contentBlockDelta()
                        .flatMap(e -> e.delta().text())
                        .ifPresent(t -> {
                            if (!t.text().isEmpty()) {
                                onDelta.accept(t.text());
                            }
                        });
                event.messageDelta().ifPresent(m -> m.delta().stopReason().ifPresent(r -> stop.set(normaliseStop(r))));
            });
        } catch (AnthropicException e) {
            throw map(e);
        }
        return stop.get() == null ? "end_turn" : stop.get();
    }

    @Override
    public String complete(String system, String user, int maxTokens) {
        requireClient();
        MessageCreateParams params = baseParams(system, maxTokens).addUserMessage(user).build();
        try {
            Message message = client.messages().create(params);
            if (message.stopReason().map(r -> StopReason.REFUSAL.equals(r)).orElse(false)) {
                throw new AiException(AiException.Kind.REFUSED, "The AI could not help with that text. Try rewording it.");
            }
            return message.content().stream()
                    .flatMap(block -> block.text().stream())
                    .map(TextBlock::text)
                    .collect(Collectors.joining())
                    .trim();
        } catch (AnthropicException e) {
            throw map(e);
        }
    }

    // ------------------------------------------------------------------ helpers

    private MessageCreateParams.Builder baseParams(String system, long maxTokens) {
        MessageCreateParams.Builder b = MessageCreateParams.builder()
                .model(props.model())
                .maxTokens(maxTokens)
                .system(system);
        OutputConfig.Effort effort = effort(props.effort());
        if (effort != null) {
            b.outputConfig(OutputConfig.builder().effort(effort).build());
        }
        return b;
    }

    static OutputConfig.Effort effort(String value) {
        if (value == null) {
            return null;
        }
        return switch (value.trim().toLowerCase(Locale.ROOT)) {
            case "low" -> OutputConfig.Effort.LOW;
            case "medium" -> OutputConfig.Effort.MEDIUM;
            case "high" -> OutputConfig.Effort.HIGH;
            case "xhigh" -> OutputConfig.Effort.XHIGH;
            case "max" -> OutputConfig.Effort.MAX;
            default -> null;
        };
    }

    private void requireClient() {
        if (client == null) {
            throw new AiException(AiException.Kind.NOT_CONFIGURED, "The AI assistant is not enabled on this server.");
        }
    }

    /** Contract stop reasons: end_turn, max_tokens, refusal. Anything else is folded into the closest one. */
    static String normaliseStop(StopReason r) {
        if (StopReason.REFUSAL.equals(r)) {
            return "refusal";
        }
        if (StopReason.MAX_TOKENS.equals(r) || StopReason.MODEL_CONTEXT_WINDOW_EXCEEDED.equals(r)) {
            return "max_tokens";
        }
        return "end_turn";
    }

    /** Typed SDK exceptions to friendly, secret-free messages. Only the status / class is logged. */
    static AiException map(AnthropicException e) {
        if (e instanceof RateLimitException) {
            log.warn("AI provider answered 429 (rate limited)");
            return new AiException(AiException.Kind.RATE_LIMITED,
                    "The AI service is receiving too many requests right now. Please try again in a minute.");
        }
        if (e instanceof UnauthorizedException || e instanceof PermissionDeniedException) {
            log.error("AI provider rejected the configured credentials ({})", e.getClass().getSimpleName());
            return new AiException(AiException.Kind.AUTH,
                    "The AI assistant is not set up correctly. Please let your placement office know.");
        }
        if (e instanceof NotFoundException) {
            log.error("AI provider reports the configured model is unavailable");
            return new AiException(AiException.Kind.MODEL_UNAVAILABLE,
                    "The configured AI model is not available. Please let your placement office know.");
        }
        if (e instanceof BadRequestException || e instanceof UnprocessableEntityException) {
            log.warn("AI provider rejected the request ({})", e.getClass().getSimpleName());
            return new AiException(AiException.Kind.REJECTED, "The AI service could not process this request.");
        }
        if (e instanceof InternalServerException) {
            log.warn("AI provider answered with a server error");
            return new AiException(AiException.Kind.OVERLOADED, "The AI service is temporarily unavailable. Please try again shortly.");
        }
        if (e instanceof AnthropicServiceException s) {
            log.warn("AI provider answered with HTTP {}", s.statusCode());
            if (s.statusCode() == 529) {
                return new AiException(AiException.Kind.OVERLOADED, "The AI service is overloaded right now. Please try again shortly.");
            }
            if (s.statusCode() == 402) {
                return new AiException(AiException.Kind.AUTH, "The AI assistant is unavailable at the moment. Please let your placement office know.");
            }
            return new AiException(AiException.Kind.OTHER, "The AI service had a problem answering. Please try again.");
        }
        if (e instanceof AnthropicIoException) {
            log.warn("AI provider could not be reached");
            return new AiException(AiException.Kind.UNREACHABLE,
                    "Could not reach the AI service. Please check the connection and try again.");
        }
        log.warn("AI call failed ({})", e.getClass().getSimpleName());
        return new AiException(AiException.Kind.OTHER, "The AI service had a problem answering. Please try again.");
    }
}
