package com.campushire.notification;

import static com.campushire.notification.CallSignalingRegistry.Participant.RECRUITER;
import static com.campushire.notification.CallSignalingRegistry.Participant.STUDENT;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.notification.NotificationStreamRegistryTest.RecordingEmitter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Registry-level tests of the call signalling relay: two registered streams, no sockets. */
class CallSignalingRegistryTest {

    private static final long CALL = 7L;

    private final ObjectMapper mapper = new ObjectMapper();
    private final CallSignalingRegistry registry = new CallSignalingRegistry(mapper);

    private String all(RecordingEmitter e) {
        return String.join("\n", e.sent);
    }

    private long count(RecordingEmitter e, String needle) {
        return e.sent.stream().filter(s -> s.contains(needle)).count();
    }

    private JsonNode payload(String json) throws Exception {
        return mapper.readTree(json);
    }

    @Test
    void theFirstEventIsReadyAndSaysWhetherThePeerIsAlreadyThere() {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        assertEquals(1, recruiter.sent.size());
        assertTrue(all(recruiter).contains("event:ready"), all(recruiter));
        assertTrue(all(recruiter).contains("{\"me\":\"RECRUITER\",\"peerPresent\":false}"), all(recruiter));

        RecordingEmitter student = new RecordingEmitter(false);
        registry.add(CALL, STUDENT, student);
        assertTrue(all(student).contains("{\"me\":\"STUDENT\",\"peerPresent\":true}"), all(student));
    }

    @Test
    void thePeerIsToldWhenTheOtherSideAppearsAndNobodyElseHearsAboutIt() {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter strangerCall = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(99L, RECRUITER, strangerCall);

        RecordingEmitter student = new RecordingEmitter(false);
        registry.add(CALL, STUDENT, student);

        assertEquals(1, count(recruiter, "event:peer"));
        assertTrue(all(recruiter).contains("{\"present\":true}"), all(recruiter));
        assertEquals(1, strangerCall.sent.size(), "another interview's stream only got its own ready event");
        assertEquals(0, count(student, "event:peer"), "the newcomer learns about the peer from ready, not from a peer event");
        assertTrue(registry.isPresent(CALL, RECRUITER));
        assertTrue(registry.isPresent(CALL, STUDENT));
        assertFalse(registry.isPresent(CALL, RECRUITER) && registry.isPresent(12345L, RECRUITER));
    }

    @Test
    void hangingUpTellsThePeerAtOnceAndFreesTheSeat() {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter student = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, student);
        long peerEventsBefore = count(student, "event:peer");

        registry.leave(CALL, RECRUITER);

        assertFalse(registry.isPresent(CALL, RECRUITER));
        assertTrue(registry.isPresent(CALL, STUDENT), "the other person stays connected");
        assertEquals(peerEventsBefore + 1, count(student, "event:peer"));
        assertTrue(all(student).contains("{\"present\":false}"), all(student));

        // Hanging up twice, or when nobody is connected, is harmless and does not notify again.
        registry.leave(CALL, RECRUITER);
        registry.leave(555L, STUDENT);
        assertEquals(peerEventsBefore + 1, count(student, "event:peer"));
    }

    @Test
    void anOfferFromTheRecruiterReachesTheStudentAndNotBackToTheSender() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter student = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, student);
        int recruiterBefore = recruiter.sent.size();
        int studentBefore = student.sent.size();

        boolean delivered = registry.relay(CALL, RECRUITER, "offer", payload("{\"type\":\"offer\",\"sdp\":\"v=0\"}"));

        assertTrue(delivered);
        assertEquals(studentBefore + 1, student.sent.size());
        String last = student.sent.get(student.sent.size() - 1);
        assertTrue(last.contains("event:signal"), last);
        JsonNode data = payload(last.substring(last.indexOf("{")));
        assertEquals("offer", data.get("type").asText());
        assertEquals("v=0", data.get("payload").get("sdp").asText());
        assertEquals(recruiterBefore, recruiter.sent.size(), "the sender never receives its own message");

        // and the answer travels the other way
        assertTrue(registry.relay(CALL, STUDENT, "answer", payload("{\"sdp\":\"v=1\"}")));
        assertTrue(recruiter.sent.get(recruiter.sent.size() - 1).contains("\"type\":\"answer\""));
        assertEquals(studentBefore + 1, student.sent.size());
    }

    @Test
    void aSignalForAnOfflinePeerIsDroppedWithoutAnyError() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        int before = recruiter.sent.size();

        assertFalse(registry.relay(CALL, RECRUITER, "offer", payload("{}")));
        assertFalse(registry.relay(555L, STUDENT, "candidate", payload("{}")), "no call at all");
        assertEquals(before, recruiter.sent.size());
    }

    @Test
    void aSignalIsNeverDeliveredToAnotherInterview() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter otherStudent = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL + 1, STUDENT, otherStudent);

        assertFalse(registry.relay(CALL, RECRUITER, "offer", payload("{}")));
        assertEquals(1, otherStudent.sent.size());
    }

    @Test
    void aSecondStreamOfTheSamePersonReplacesTheFirst() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter studentTab1 = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, studentTab1);
        long peerEventsBefore = count(recruiter, "event:peer");

        RecordingEmitter studentTab2 = new RecordingEmitter(false);
        registry.add(CALL, STUDENT, studentTab2);

        assertEquals(1, count(studentTab1, "event:replaced"), all(studentTab1));
        assertTrue(all(studentTab1).contains("{}"));
        assertEquals(0, count(studentTab2, "event:replaced"));
        assertTrue(all(studentTab2).contains("\"peerPresent\":true"));
        // the recruiter is told to start over: the old tab's connection is dead, so absent and then present again
        assertEquals(peerEventsBefore + 2, count(recruiter, "event:peer"), all(recruiter));
        List<String> peers = recruiter.sent.stream().filter(s -> s.contains("event:peer")).toList();
        assertTrue(peers.get(peers.size() - 2).contains("{\"present\":false}"), peers.toString());
        assertTrue(peers.get(peers.size() - 1).contains("{\"present\":true}"), peers.toString());
        assertEquals(2, registry.openStreams());

        // messages now go to the new tab only
        assertTrue(registry.relay(CALL, RECRUITER, "offer", payload("{\"sdp\":\"new\"}")));
        assertEquals(0, count(studentTab1, "\"type\":\"offer\""));
        assertEquals(1, count(studentTab2, "\"type\":\"offer\""));
    }

    @Test
    void aStreamThatDiesIsForgottenAndThePeerIsToldTheyLeft() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter dyingStudent = new RecordingEmitter(false) {
            boolean closed;

            @Override
            public void send(SseEventBuilder builder) throws java.io.IOException {
                if (closed) {
                    throw new java.io.IOException("Broken pipe");
                }
                super.send(builder);
                closed = sent.size() >= 2; // ready, then one more, then the connection is gone
            }
        };
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, dyingStudent);
        assertTrue(registry.relay(CALL, RECRUITER, "offer", payload("{}"))); // second message; the connection drops after it

        registry.heartbeat(); // the next write fails, the stream is dropped

        assertFalse(registry.isPresent(CALL, STUDENT));
        assertTrue(registry.isPresent(CALL, RECRUITER));
        String lastPeerEvent = recruiter.sent.stream().filter(s -> s.contains("event:peer")).reduce((a, b) -> b).orElseThrow();
        assertTrue(lastPeerEvent.contains("{\"present\":false}"), lastPeerEvent);
        assertFalse(registry.relay(CALL, RECRUITER, "offer", payload("{}")), "nobody is there any more");
    }

    @Test
    void relayingToADeadStreamNeverThrows() throws Exception {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter dead = new RecordingEmitter(true);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, dead);

        assertFalse(registry.relay(CALL, RECRUITER, "offer", payload("{}")));
        assertFalse(registry.isPresent(CALL, STUDENT));
    }

    @Test
    void theHeartbeatWritesACommentToEveryOpenStream() {
        RecordingEmitter recruiter = new RecordingEmitter(false);
        RecordingEmitter student = new RecordingEmitter(false);
        registry.add(CALL, RECRUITER, recruiter);
        registry.add(CALL, STUDENT, student);

        registry.heartbeat();

        assertTrue(all(recruiter).contains(":ping"), all(recruiter));
        assertTrue(all(student).contains(":ping"), all(student));
    }

    @Test
    void registerHandsBackAnEmitterThatIsAlreadyTracked() {
        SseEmitter emitter = registry.register(CALL, STUDENT);
        assertNotNull(emitter);
        assertTrue(registry.isPresent(CALL, STUDENT));
    }
}
