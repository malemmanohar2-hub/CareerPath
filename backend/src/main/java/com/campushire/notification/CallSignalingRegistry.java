package com.campushire.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The signalling side of the in-app interview video call. A call has at most two participants (the recruiter and the student of
 * one interview) and each has at most one open stream: a second stream by the same person replaces the first, which is told with
 * an {@code replaced} event and closed. The registry only relays small JSON messages between the two; it never inspects media and
 * nothing here can throw into the caller or block it when the other person is offline.
 *
 * <p>Events sent on a stream: {@code ready} (first, with whether the peer is already there), {@code peer} (the other person
 * opened or closed their stream), {@code signal} (an offer, answer or ICE candidate relayed from the other person) and
 * {@code replaced}. Access control is the caller's job; the registry trusts the interview id and side it is given.
 */
@Component
@Slf4j
public class CallSignalingRegistry {

    /** Same lifetime as the notification streams; the browser reconnects on its own. */
    public static final long TIMEOUT_MS = NotificationStreamRegistry.TIMEOUT_MS;

    public enum Participant {
        RECRUITER, STUDENT;

        public Participant other() {
            return this == RECRUITER ? STUDENT : RECRUITER;
        }
    }

    private record Key(Long interviewId, Participant who) {}

    private final Map<Key, SseEmitter> streams = new ConcurrentHashMap<>();
    private final ObjectMapper mapper;

    public CallSignalingRegistry(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    /** Opens the participant's stream (replacing an older one) and removes it again when it completes, times out or fails. */
    public SseEmitter register(Long interviewId, Participant who) {
        SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
        add(interviewId, who, emitter);
        return emitter;
    }

    /** Registers an existing emitter (also used by tests). Sends it {@code ready} and tells the peer. */
    public void add(Long interviewId, Participant who, SseEmitter emitter) {
        Key key = new Key(interviewId, who);
        SseEmitter old = streams.put(key, emitter);
        emitter.onCompletion(() -> remove(key, emitter));
        emitter.onTimeout(() -> remove(key, emitter));
        emitter.onError(e -> remove(key, emitter));

        boolean peerPresent = isPresent(interviewId, who.other());
        send(key, emitter, SseEmitter.event().name("ready").data(json(readyPayload(who, peerPresent))));

        if (old != null) {
            // The other tab of the same person: close it quietly. The peer saw this person as present all along, but its
            // connection to the old tab is dead, so it is told to start over (absent, then present again).
            try {
                old.send(SseEmitter.event().name("replaced").data("{}"));
            } catch (IOException | RuntimeException ignored) {
                // already gone
            }
            complete(old);
            if (peerPresent) {
                notifyPeer(interviewId, who, false);
                notifyPeer(interviewId, who, true);
            }
        } else if (peerPresent) {
            notifyPeer(interviewId, who, true);
        }
    }

    /** The participant hung up: close their stream now and tell the other person at once (no waiting for the heartbeat to notice). */
    public void leave(Long interviewId, Participant who) {
        Key key = new Key(interviewId, who);
        SseEmitter current = streams.get(key);
        if (current != null && streams.remove(key, current)) {
            notifyPeer(interviewId, who, false);
            complete(current);
        }
    }

    public boolean isPresent(Long interviewId, Participant who) {
        return streams.containsKey(new Key(interviewId, who));
    }

    public int openStreams() {
        return streams.size();
    }

    /**
     * Relays one signalling message from {@code from} to the other participant's stream.
     *
     * @return true when the peer is connected and the message was written to its stream; false when they are offline
     *         (the message is dropped) or the write failed
     */
    public boolean relay(Long interviewId, Participant from, String type, JsonNode payload) {
        Key peer = new Key(interviewId, from.other());
        SseEmitter target = streams.get(peer);
        if (target == null) {
            return false;
        }
        try {
            ObjectNode data = mapper.createObjectNode();
            data.put("type", type);
            data.set("payload", payload);
            return send(peer, target, SseEmitter.event().name("signal").data(mapper.writeValueAsString(data)));
        } catch (Exception e) {
            log.warn("Could not relay a call signal: {}", e.getClass().getSimpleName());
            return false;
        }
    }

    /** A comment line keeps proxies from closing a quiet connection. */
    @Scheduled(initialDelayString = "${campushire.stream.heartbeat-initial-delay-ms:20000}",
            fixedRateString = "${campushire.stream.heartbeat-interval-ms:20000}")
    public void heartbeat() {
        for (Map.Entry<Key, SseEmitter> e : streams.entrySet()) {
            send(e.getKey(), e.getValue(), SseEmitter.event().comment("ping"));
        }
    }

    // ------------------------------------------------------------------ internals

    private ObjectNode readyPayload(Participant me, boolean peerPresent) {
        ObjectNode n = mapper.createObjectNode();
        n.put("me", me.name());
        n.put("peerPresent", peerPresent);
        return n;
    }

    private String json(JsonNode node) {
        try {
            return mapper.writeValueAsString(node);
        } catch (Exception e) {
            return "{}";
        }
    }

    private void notifyPeer(Long interviewId, Participant who, boolean present) {
        Key peer = new Key(interviewId, who.other());
        SseEmitter target = streams.get(peer);
        if (target != null) {
            ObjectNode n = mapper.createObjectNode();
            n.put("present", present);
            send(peer, target, SseEmitter.event().name("peer").data(json(n)));
        }
    }

    private boolean send(Key key, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
            return true;
        } catch (IOException | RuntimeException ex) {
            remove(key, emitter);
            complete(emitter);
            return false;
        }
    }

    private static void complete(SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (RuntimeException ignored) {
            // already finished
        }
    }

    /** Drops this exact emitter (a replaced stream finishing later must not remove its successor) and tells the peer. */
    private void remove(Key key, SseEmitter emitter) {
        if (streams.remove(key, emitter)) {
            notifyPeer(key.interviewId(), key.who(), false);
        }
    }
}
