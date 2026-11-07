package com.campushire.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * "campushire.ai.*". An empty api-key means BASIC mode: no SDK client is built and nothing leaves the server.
 * The key is never logged and never exposed (see {@link #toString()}).
 */
@ConfigurationProperties(prefix = "campushire.ai")
public record AiProperties(
        String apiKey,
        @DefaultValue("claude-opus-5-5") String model,
        @DefaultValue("2000") int maxTokens,
        @DefaultValue("low") String effort,
        @DefaultValue("90") int timeoutSeconds) {

    public boolean hasKey() {
        return apiKey != null && !apiKey.isBlank();
    }

    @Override
    public String toString() {
        return "AiProperties[model=" + model + ", maxTokens=" + maxTokens + ", effort=" + effort + ", keyConfigured=" + hasKey() + "]";
    }
}
