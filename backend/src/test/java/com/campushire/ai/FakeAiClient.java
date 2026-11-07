package com.campushire.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** A scriptable stand-in for the language model: no network, no key. Tests set what it should do and read what it was given. */
public class FakeAiClient implements AiClient {

    public volatile boolean configured;
    public volatile String model = "fake-model";
    public volatile List<String> deltas = List.of();
    public volatile String stopReason = "end_turn";
    /** Thrown after the deltas were delivered (null = no failure). */
    public volatile RuntimeException failAfterDeltas;
    public volatile String completion = "";
    public volatile RuntimeException failComplete;

    public volatile String lastSystem;
    public volatile List<ChatTurn> lastMessages;
    public volatile String lastCompleteSystem;
    public volatile String lastCompleteUser;
    public volatile int completeCalls;

    public void reset() {
        configured = false;
        deltas = List.of();
        stopReason = "end_turn";
        failAfterDeltas = null;
        completion = "";
        failComplete = null;
        lastSystem = null;
        lastMessages = null;
        lastCompleteSystem = null;
        lastCompleteUser = null;
        completeCalls = 0;
    }

    @Override
    public boolean isConfigured() {
        return configured;
    }

    @Override
    public String model() {
        return configured ? model : null;
    }

    @Override
    public String streamChat(String system, List<ChatTurn> messages, Consumer<String> onDelta) {
        lastSystem = system;
        lastMessages = new ArrayList<>(messages);
        for (String d : deltas) {
            onDelta.accept(d);
        }
        if (failAfterDeltas != null) {
            throw failAfterDeltas;
        }
        return stopReason;
    }

    @Override
    public String complete(String system, String user, int maxTokens) {
        completeCalls++;
        lastCompleteSystem = system;
        lastCompleteUser = user;
        if (failComplete != null) {
            throw failComplete;
        }
        return completion;
    }
}
