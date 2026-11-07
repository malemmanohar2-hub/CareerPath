package com.campushire.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class AssistantRateLimiterTest {

    private final AtomicLong now = new AtomicLong(1_000_000_000L);
    private final AssistantRateLimiter limiter = new AssistantRateLimiter(12, 100, now::get);

    @Test
    void allowsTwelveAMinuteThenSaysHowLongToWait() {
        for (int i = 0; i < 12; i++) {
            assertTrue(limiter.tryAcquire(1L).allowed(), "message " + (i + 1));
            now.addAndGet(1000);
        }
        // the first message was 12 s ago, so 48 s remain
        AssistantRateLimiter.Decision d = limiter.tryAcquire(1L);
        assertFalse(d.allowed());
        assertFalse(d.dailyLimit());
        assertEquals(48, d.retryAfterSeconds());
        assertTrue(limiter.message(d).contains("48 seconds"));
        now.addAndGet(48_000);
        assertTrue(limiter.tryAcquire(1L).allowed());
    }

    @Test
    void aRefusedMessageIsNotCounted() {
        for (int i = 0; i < 12; i++) {
            limiter.tryAcquire(1L);
        }
        assertEquals(12, limiter.usedToday(1L));
        assertFalse(limiter.tryAcquire(1L).allowed());
        assertEquals(12, limiter.usedToday(1L));
    }

    @Test
    void stopsAtAHundredADayAndSaysWhenToReturn() {
        int sent = 0;
        while (sent < 100) {
            assertTrue(limiter.tryAcquire(7L).allowed());
            sent++;
            now.addAndGet(10_000); // 6 a minute: under the per-minute limit
        }
        AssistantRateLimiter.Decision d = limiter.tryAcquire(7L);
        assertFalse(d.allowed());
        assertTrue(d.dailyLimit());
        assertTrue(limiter.message(d).contains("100 messages for today"));
        assertTrue(limiter.message(d).contains("hour"));
        assertEquals(100, limiter.usedToday(7L));
        now.addAndGet(24L * 60 * 60 * 1000);
        assertTrue(limiter.tryAcquire(7L).allowed());
        assertEquals(1, limiter.usedToday(7L));
    }

    @Test
    void studentsAreIndependent() {
        for (int i = 0; i < 12; i++) {
            limiter.tryAcquire(1L);
        }
        assertFalse(limiter.tryAcquire(1L).allowed());
        assertTrue(limiter.tryAcquire(2L).allowed());
        assertEquals(0, limiter.usedToday(99L));
    }

    @Test
    void idleStudentsAreForgotten() {
        for (long u = 0; u < 50; u++) {
            limiter.tryAcquire(u);
        }
        assertEquals(50, limiter.tracked());
        now.addAndGet(25L * 60 * 60 * 1000);
        limiter.tryAcquire(1000L); // triggers the periodic clean-up
        assertEquals(1, limiter.tracked());
    }

    @Test
    void theMapStaysBounded() {
        for (long u = 0; u < AssistantRateLimiter.MAX_TRACKED + 500; u++) {
            limiter.tryAcquire(u);
        }
        assertTrue(limiter.tracked() <= AssistantRateLimiter.MAX_TRACKED);
    }
}
