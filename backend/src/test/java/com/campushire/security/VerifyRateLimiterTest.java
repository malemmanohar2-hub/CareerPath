package com.campushire.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class VerifyRateLimiterTest {

    @Test
    void thirtyLookupsPerMinuteThenRefusedUntilTheWindowPasses() {
        AtomicLong now = new AtomicLong(1_000_000);
        VerifyRateLimiter limiter = new VerifyRateLimiter(now::get);
        for (int i = 0; i < 30; i++) {
            assertTrue(limiter.tryAcquire("10.0.0.1"), "lookup " + (i + 1));
        }
        assertFalse(limiter.tryAcquire("10.0.0.1"));
        assertFalse(limiter.tryAcquire("10.0.0.1"));
        assertTrue(limiter.tryAcquire("10.0.0.2"), "another address has its own allowance");

        now.addAndGet(59_999);
        assertFalse(limiter.tryAcquire("10.0.0.1"), "still inside the same minute");
        now.addAndGet(1);
        assertTrue(limiter.tryAcquire("10.0.0.1"), "a new minute starts a fresh window");
    }

    @Test
    void theMapStaysBoundedAndExpiredWindowsAreDropped() {
        AtomicLong now = new AtomicLong(0);
        VerifyRateLimiter limiter = new VerifyRateLimiter(now::get);
        for (int i = 0; i < VerifyRateLimiter.MAX_TRACKED + 500; i++) {
            limiter.tryAcquire("addr-" + i);
        }
        assertTrue(limiter.tracked() <= VerifyRateLimiter.MAX_TRACKED, "bounded: " + limiter.tracked());

        now.addAndGet(VerifyRateLimiter.WINDOW_MILLIS + 1);
        limiter.tryAcquire("fresh");
        assertEquals(1, limiter.tracked(), "every expired window was cleaned up");
    }

    @Test
    void aMissingAddressIsTreatedAsOneSharedKeyNotACrash() {
        VerifyRateLimiter limiter = new VerifyRateLimiter(() -> 5);
        assertTrue(limiter.tryAcquire(null));
        limiter.reset();
        assertEquals(0, limiter.tracked());
    }
}
