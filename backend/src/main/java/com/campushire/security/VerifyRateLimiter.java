package com.campushire.security;

import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * A small in-memory limiter for the public certificate lookup: at most 30 lookups per client address per minute.
 * Fixed one-minute windows in an insertion-ordered map, so expired windows are always at the front and are dropped first.
 * The map is bounded; when it is still full after dropping expired windows the oldest address is forgotten.
 * The address is the TCP peer ({@code getRemoteAddr()}); X-Forwarded-For is not trusted because anyone can send it.
 */
@Component
public class VerifyRateLimiter {

    public static final int LIMIT_PER_MINUTE = 30;
    static final long WINDOW_MILLIS = 60_000L;
    static final int MAX_TRACKED = 10_000;

    private record Window(long startMillis, int count) {}

    private final LinkedHashMap<String, Window> windows = new LinkedHashMap<>();
    private final LongSupplier clock;

    @Autowired
    public VerifyRateLimiter() {
        this(System::currentTimeMillis);
    }

    VerifyRateLimiter(LongSupplier clock) {
        this.clock = clock;
    }

    /** Counts this lookup and says whether it is allowed. */
    public synchronized boolean tryAcquire(String clientAddress) {
        long now = clock.getAsLong();
        String key = clientAddress == null ? "unknown" : clientAddress;
        Window w = windows.get(key);
        if (w == null || now - w.startMillis() >= WINDOW_MILLIS) {
            windows.remove(key); // re-inserted at the end, keeping the map ordered by window start
            makeRoom(now);
            windows.put(key, new Window(now, 1));
            return true;
        }
        if (w.count() >= LIMIT_PER_MINUTE) {
            return false;
        }
        windows.put(key, new Window(w.startMillis(), w.count() + 1)); // same key: position and order are unchanged
        return true;
    }

    /** Forgets everything (used by tests). */
    public synchronized void reset() {
        windows.clear();
    }

    synchronized int tracked() {
        return windows.size();
    }

    private void makeRoom(long now) {
        Iterator<Map.Entry<String, Window>> it = windows.entrySet().iterator();
        while (it.hasNext() && now - it.next().getValue().startMillis() >= WINDOW_MILLIS) {
            it.remove();
        }
        if (windows.size() >= MAX_TRACKED) {
            Iterator<String> oldest = windows.keySet().iterator();
            oldest.next();
            oldest.remove();
        }
    }
}
