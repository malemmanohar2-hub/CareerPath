package com.campushire.ai;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Runs the assistant's streaming work in the calling thread. MockMvc's response object is not thread safe, so with a real executor
 * the stream thread and the request thread can race on it (a test-harness artefact: containers serialise this); in the caller's
 * thread the events are buffered by the emitter and flushed in order, which is deterministic.
 */
@TestConfiguration
public class SameThreadAssistantConfig {

    @Bean
    @Primary
    public AssistantExecutor sameThreadAssistantExecutor() {
        return new AssistantExecutor() {
            @Override
            public void execute(Runnable task) {
                task.run();
            }
        };
    }
}
