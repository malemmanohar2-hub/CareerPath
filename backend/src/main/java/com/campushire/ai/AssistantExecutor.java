package com.campushire.ai;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;

/**
 * The threads that run the model call and stream the answer, so a slow provider never holds a servlet thread. Small and bounded:
 * a full queue rejects the task and the student gets a "busy, try again" 429. It is deliberately NOT exposed as a general
 * {@code Executor} bean, which would replace Spring Boot's own task executor. Tests swap it for one that runs in the caller's thread.
 */
@Component
public class AssistantExecutor implements DisposableBean {

    private final ThreadPoolExecutor pool;

    public AssistantExecutor() {
        AtomicInteger n = new AtomicInteger();
        this.pool = new ThreadPoolExecutor(2, 16, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(32), r -> {
            Thread t = new Thread(r, "assistant-" + n.incrementAndGet());
            t.setDaemon(true);
            return t;
        });
    }

    /** @throws java.util.concurrent.RejectedExecutionException when every thread is busy and the queue is full */
    public void execute(Runnable task) {
        pool.execute(task);
    }

    @Override
    public void destroy() {
        pool.shutdownNow();
    }
}
