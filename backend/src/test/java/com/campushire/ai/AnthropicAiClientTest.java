package com.campushire.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import java.util.List;
import org.junit.jupiter.api.Test;

/** No network: the client is only exercised without a key, and the mapping helpers are pure. */
class AnthropicAiClientTest {

    private static final String SECRET = "sk-ant-test-SECRET-1234567890";

    @Test
    void withoutAKeyNoSdkClientIsBuiltAndTheModeIsBasic() {
        AnthropicAiClient client = new AnthropicAiClient(new AiProperties("", "claude-opus-5-5", 2000, "low", 90));
        assertFalse(client.isConfigured());
        assertNull(client.model());
        AiException e = assertThrows(AiException.class, () -> client.complete("s", "u", 100));
        assertEquals(AiException.Kind.NOT_CONFIGURED, e.kind());
        assertThrows(AiException.class, () -> client.streamChat("s", List.of(new AiClient.ChatTurn("user", "hi")), t -> { }));
        assertFalse(new AnthropicAiClient(new AiProperties(null, "m", 1, "low", 90)).isConfigured());
        assertFalse(new AnthropicAiClient(new AiProperties("   ", "m", 1, "low", 90)).isConfigured());
    }

    @Test
    void withAKeyTheClientIsConfiguredButNothingIsSentUntilUsed() {
        AnthropicAiClient client = new AnthropicAiClient(new AiProperties(SECRET, "claude-opus-5-5", 2000, "low", 90));
        assertTrue(client.isConfigured());
        assertEquals("claude-opus-5-5", client.model());
        client.close();
    }

    @Test
    void theKeyNeverAppearsInThePropertiesText() {
        String text = new AiProperties(SECRET, "claude-opus-5-5", 2000, "low", 90).toString();
        assertFalse(text.contains(SECRET));
        assertTrue(text.contains("keyConfigured=true"));
    }

    @Test
    void providerFailuresBecomeFriendlySecretFreeMessages() {
        AnthropicException io = new AnthropicIoException("Connection refused to https://api.anthropic.com with key " + SECRET);
        AiException e = AnthropicAiClient.map(io);
        assertEquals(AiException.Kind.UNREACHABLE, e.kind());
        assertFalse(e.userMessage().contains(SECRET));
        assertFalse(e.userMessage().contains("anthropic.com"));
        assertTrue(e.userMessage().startsWith("Could not reach"));

        AiException other = AnthropicAiClient.map(new AnthropicException("boom " + SECRET));
        assertEquals(AiException.Kind.OTHER, other.kind());
        assertFalse(other.userMessage().contains(SECRET));
    }

    @Test
    void stopReasonsAreFoldedIntoTheContractValues() {
        assertEquals("end_turn", AnthropicAiClient.normaliseStop(StopReason.END_TURN));
        assertEquals("max_tokens", AnthropicAiClient.normaliseStop(StopReason.MAX_TOKENS));
        assertEquals("max_tokens", AnthropicAiClient.normaliseStop(StopReason.MODEL_CONTEXT_WINDOW_EXCEEDED));
        assertEquals("refusal", AnthropicAiClient.normaliseStop(StopReason.REFUSAL));
        assertEquals("end_turn", AnthropicAiClient.normaliseStop(StopReason.STOP_SEQUENCE));
        assertEquals("end_turn", AnthropicAiClient.normaliseStop(StopReason.PAUSE_TURN));
    }

    @Test
    void effortIsReadFromTheConfiguredText() {
        assertEquals(OutputConfig.Effort.LOW, AnthropicAiClient.effort("low"));
        assertEquals(OutputConfig.Effort.XHIGH, AnthropicAiClient.effort(" XHigh "));
        assertNull(AnthropicAiClient.effort(""));
        assertNull(AnthropicAiClient.effort(null));
        assertNull(AnthropicAiClient.effort("turbo"));
    }
}
