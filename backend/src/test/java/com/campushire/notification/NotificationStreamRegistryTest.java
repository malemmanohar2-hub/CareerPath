package com.campushire.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.converter.json.MappingJacksonValue;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

class NotificationStreamRegistryTest {

    /** Records what was sent instead of writing to a socket; can be told to behave like a closed connection. */
    static class RecordingEmitter extends SseEmitter {
        final List<String> sent = new ArrayList<>();
        final boolean dead;

        RecordingEmitter(boolean dead) {
            super(60_000L);
            this.dead = dead;
        }

        @Override
        public void send(SseEventBuilder builder) throws IOException {
            if (dead) {
                throw new IOException("Broken pipe");
            }
            StringBuilder text = new StringBuilder();
            builder.build().forEach(d -> text.append(d.getData() instanceof MappingJacksonValue m ? m.getValue() : d.getData()));
            sent.add(text.toString());
        }
    }

    private final NotificationStreamRegistry registry = new NotificationStreamRegistry(new ObjectMapper());

    @Test
    void publishReachesEveryStreamOfTheUserAndNobodyElse() {
        RecordingEmitter tab1 = new RecordingEmitter(false);
        RecordingEmitter tab2 = new RecordingEmitter(false);
        RecordingEmitter other = new RecordingEmitter(false);
        registry.add(1L, tab1);
        registry.add(1L, tab2);
        registry.add(2L, other);

        registry.publish(1L, "unread", Map.of("count", 4));

        for (RecordingEmitter e : new RecordingEmitter[] {tab1, tab2}) {
            String all = String.join("", e.sent);
            assertTrue(all.contains("event:unread"), all);
            assertTrue(all.contains("{\"count\":4}"), all);
        }
        assertTrue(other.sent.isEmpty());
        assertEquals(2, registry.streamCount(1L));
        assertTrue(registry.hasStreams(2L));
        assertFalse(registry.hasStreams(3L));
    }

    @Test
    void aDeadStreamIsDroppedWithoutAffectingTheOthersOrThrowing() {
        RecordingEmitter alive = new RecordingEmitter(false);
        RecordingEmitter dead = new RecordingEmitter(true);
        registry.add(7L, dead);
        registry.add(7L, alive);

        registry.publish(7L, "notification", Map.of("id", 1));

        assertEquals(1, registry.streamCount(7L));
        assertFalse(alive.sent.isEmpty());
        registry.publish(7L, "notification", Map.of("id", 2)); // the dead one is gone, nothing fails
        assertEquals(2, alive.sent.size());
    }

    @Test
    void whenTheLastStreamDiesTheUserIsForgotten() {
        registry.add(9L, new RecordingEmitter(true));
        registry.publish(9L, "unread", Map.of("count", 0));
        assertFalse(registry.hasStreams(9L));
        assertEquals(0, registry.streamCount(9L));
    }

    @Test
    void heartbeatSendsACommentAndDropsDeadStreams() {
        RecordingEmitter alive = new RecordingEmitter(false);
        RecordingEmitter dead = new RecordingEmitter(true);
        registry.add(5L, alive);
        registry.add(6L, dead);

        registry.heartbeat();

        assertTrue(String.join("", alive.sent).contains("ping"), alive.sent.toString());
        assertEquals(1, registry.streamCount(5L));
        assertEquals(0, registry.streamCount(6L));
    }

    @Test
    void aCompletedStreamIsRemovedAndNeverBreaksPublishing() {
        SseEmitter real = registry.register(11L);
        assertEquals(1, registry.streamCount(11L));
        assertEquals(NotificationStreamRegistry.TIMEOUT_MS, real.getTimeout());
        real.complete();
        registry.publish(11L, "unread", Map.of("count", 1)); // sending to a finished emitter fails internally and is swallowed
        assertEquals(0, registry.streamCount(11L));
    }
}
