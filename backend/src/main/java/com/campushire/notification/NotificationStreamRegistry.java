package com.campushire.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Open server-sent-event streams, per user (a user can have several, one per browser tab). Publishing is best effort:
 * a dead connection is dropped silently and nothing here can throw into the caller. Streams carry only the person's own
 * notifications, so there is nothing to protect beyond keeping each stream under its owner's id.
 */
@Component
@Slf4j
public class NotificationStreamRegistry {

    /** Emitters time out after 30 minutes; the browser reconnects on its own. */
    public static final long TIMEOUT_MS = 30L * 60 * 1000;

    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> streams = new ConcurrentHashMap<>();
    private final ObjectMapper mapper;

    public NotificationStreamRegistry(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    /** Opens a stream for the user and removes it again when it completes, times out or fails. */
    public SseEmitter register(Long userId) {
        SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
        add(userId, emitter);
        return emitter;
    }

    /** Registers an existing emitter (also used by tests). */
    public void add(Long userId, SseEmitter emitter) {
        streams.compute(userId, (k, list) -> {
            CopyOnWriteArrayList<SseEmitter> l = list == null ? new CopyOnWriteArrayList<>() : list;
            l.add(emitter);
            return l;
        });
        emitter.onCompletion(() -> remove(userId, emitter));
        emitter.onTimeout(() -> remove(userId, emitter));
        emitter.onError(e -> remove(userId, emitter));
    }

    public boolean hasStreams(Long userId) {
        List<SseEmitter> list = streams.get(userId);
        return list != null && !list.isEmpty();
    }

    public int streamCount(Long userId) {
        List<SseEmitter> list = streams.get(userId);
        return list == null ? 0 : list.size();
    }

    /** Sends one named event with a JSON payload to every open stream of the user. Never throws. */
    public void publish(Long userId, String event, Object payload) {
        List<SseEmitter> list = streams.get(userId);
        if (list == null || list.isEmpty()) {
            return;
        }
        String json;
        try {
            json = mapper.writeValueAsString(payload);
        } catch (Exception e) {
            log.warn("Could not serialise live event {}: {}", event, e.getClass().getSimpleName());
            return;
        }
        for (SseEmitter emitter : list) {
            send(userId, emitter, SseEmitter.event().name(event).data(json));
        }
    }

    /** Sends the same event to a single stream (used for the first "ready" event). */
    public void publishTo(Long userId, SseEmitter emitter, String event, Object payload) {
        try {
            send(userId, emitter, SseEmitter.event().name(event).data(mapper.writeValueAsString(payload)));
        } catch (Exception e) {
            remove(userId, emitter);
        }
    }

    /** A comment line keeps proxies from closing a quiet connection. */
    @Scheduled(initialDelayString = "${campushire.stream.heartbeat-initial-delay-ms:20000}",
            fixedRateString = "${campushire.stream.heartbeat-interval-ms:20000}")
    public void heartbeat() {
        for (Map.Entry<Long, CopyOnWriteArrayList<SseEmitter>> e : streams.entrySet()) {
            for (SseEmitter emitter : e.getValue()) {
                send(e.getKey(), emitter, SseEmitter.event().comment("ping"));
            }
        }
    }

    private void send(Long userId, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | RuntimeException ex) {
            remove(userId, emitter);
            try {
                emitter.complete();
            } catch (RuntimeException ignored) {
                // already finished
            }
        }
    }

    private void remove(Long userId, SseEmitter emitter) {
        streams.computeIfPresent(userId, (k, list) -> {
            list.remove(emitter);
            return list.isEmpty() ? null : list;
        });
    }
}
