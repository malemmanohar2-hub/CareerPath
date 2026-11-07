package com.campushire.ai;

import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Per-student limits for the assistant: {@value #PER_MINUTE} messages a minute and {@value #PER_DAY} in any rolling 24 hours, in memory
 * (per server, like the login limiter). Each student keeps at most PER_DAY timestamps. Idle students are dropped at most once a minute
 * and the map is capped (least recently used goes first), so it cannot grow without bound.
 */
@Component
public class AssistantRateLimiter {

    public static final int PER_MINUTE = 12;
    public static final int PER_DAY = 100;
    static final long MINUTE = 60_000L;
    static final long DAY = 24L * 60 * 60 * 1000;
    static final int MAX_TRACKED = 20_000;

    /** retryAfterSeconds is 0 when allowed; otherwise how long until the next message is accepted. */
    public record Decision(boolean allowed, long retryAfterSeconds, boolean dailyLimit) {}

    private final int perMinute;
    private final int perDay;
    private final LongSupplier clock;
    private final LinkedHashMap<Long, ArrayDeque<Long>> hits = new LinkedHashMap<>(16, 0.75f, true); // access order = LRU
    private long lastPurge;

    @Autowired
    public AssistantRateLimiter() {
        this(PER_MINUTE, PER_DAY, System::currentTimeMillis);
    }

    public AssistantRateLimiter(int perMinute, int perDay, LongSupplier clock) {
        this.perMinute = perMinute;
        this.perDay = perDay;
        this.clock = clock;
        this.lastPurge = clock.getAsLong();
    }

    public int dailyLimit() {
        return perDay;
    }

    /** Counts this message and says whether it is allowed. A refused message is not counted. */
    public synchronized Decision tryAcquire(Long userId) {
        long now = clock.getAsLong();
        purgeIfDue(now);
        ArrayDeque<Long> q = hits.computeIfAbsent(userId, k -> new ArrayDeque<>());
        dropOld(q, now);
        if (q.size() >= perDay) {
            return new Decision(false, secondsUntil(q.peekFirst() + DAY - now), true);
        }
        long oldestInMinute = -1;
        int inMinute = 0;
        Iterator<Long> it = q.descendingIterator(); // newest first
        while (it.hasNext()) {
            long t = it.next();
            if (now - t >= MINUTE) {
                break;
            }
            inMinute++;
            oldestInMinute = t;
        }
        if (inMinute >= perMinute) {
            return new Decision(false, secondsUntil(oldestInMinute + MINUTE - now), false);
        }
        q.addLast(now);
        evictIfFull();
        return new Decision(true, 0, false);
    }

    /** Messages counted in the last 24 hours. */
    public synchronized int usedToday(Long userId) {
        ArrayDeque<Long> q = hits.get(userId);
        if (q == null) {
            return 0;
        }
        dropOld(q, clock.getAsLong());
        return q.size();
    }

    public synchronized int tracked() {
        return hits.size();
    }

    /** Forgets everything (tests). */
    public synchronized void reset() {
        hits.clear();
    }

    private static void dropOld(ArrayDeque<Long> q, long now) {
        while (!q.isEmpty() && now - q.peekFirst() >= DAY) {
            q.pollFirst();
        }
    }

    private void purgeIfDue(long now) {
        if (now - lastPurge < MINUTE) {
            return;
        }
        lastPurge = now;
        hits.values().removeIf(q -> q.isEmpty() || now - q.peekLast() >= DAY);
    }

    private void evictIfFull() {
        while (hits.size() > MAX_TRACKED) {
            Iterator<Long> eldest = hits.keySet().iterator();
            eldest.next();
            eldest.remove();
        }
    }

    private static long secondsUntil(long millis) {
        return Math.max(1, (millis + 999) / 1000);
    }

    /** Friendly 429 text that says when to retry. */
    public String message(Decision d) {
        long s = d.retryAfterSeconds();
        if (d.dailyLimit()) {
            long hours = Math.max(1, (s + 3599) / 3600);
            return "You have used all " + perDay + " messages for today. You can ask again in about "
                    + hours + (hours == 1 ? " hour." : " hours.");
        }
        return "You are sending messages too quickly. Please wait " + s + (s == 1 ? " second" : " seconds") + " and try again.";
    }
}
