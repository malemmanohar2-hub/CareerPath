package com.campushire.ai;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

/** Replaces the real Anthropic client in integration tests. Import it with {@code @Import(FakeAiConfig.class)}. */
@TestConfiguration
@Import(SameThreadAssistantConfig.class)
public class FakeAiConfig {

    @Bean
    @Primary
    public FakeAiClient fakeAiClient() {
        return new FakeAiClient();
    }
}
