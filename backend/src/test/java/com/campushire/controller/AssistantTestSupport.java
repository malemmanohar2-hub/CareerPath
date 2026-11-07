package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.fail;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

/** Helpers for the assistant tests: sends a chat request and collects the server-sent events it produces. */
abstract class AssistantTestSupport extends AdvancedTestBase {

    record Sse(String event, JsonNode data) {}

    static Map<String, String> msg(String role, String content) {
        return Map.of("role", role, "content", content);
    }

    static Map<String, Object> chatBody(String question) {
        return Map.of("messages", List.of(msg("user", question)));
    }

    /** Sends the chat request, expects a stream to start, waits for the terminal event and returns every event in order. */
    List<Sse> chat(Account who, Object body) throws Exception {
        MvcResult result = mvc.perform(post("/api/students/assistant/chat").cookie(who.cookie()).with(csrf())
                .accept(MediaType.TEXT_EVENT_STREAM).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body))).andExpect(request().asyncStarted()).andReturn();
        return events(result);
    }

    List<Sse> events(MvcResult result) throws Exception {
        long end = System.currentTimeMillis() + 8000;
        String content;
        while (true) {
            content = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
            if (content.contains("event:done") || content.contains("event:error")) {
                break;
            }
            if (System.currentTimeMillis() > end) {
                fail("the stream never finished; got so far: " + content);
            }
            Thread.sleep(15);
        }
        Thread.sleep(40);
        content = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        return parse(content);
    }

    List<Sse> parse(String content) throws Exception {
        List<Sse> out = new ArrayList<>();
        for (String block : content.split("\n\n")) {
            String event = null;
            String data = null;
            for (String line : block.split("\n")) {
                if (line.startsWith("event:")) {
                    event = line.substring(6).trim();
                } else if (line.startsWith("data:")) {
                    data = line.substring(5);
                }
            }
            if (event != null) {
                out.add(new Sse(event, data == null ? null : mapper.readTree(data)));
            }
        }
        return out;
    }

    static List<String> names(List<Sse> events) {
        return events.stream().map(Sse::event).toList();
    }

    static String text(List<Sse> events) {
        StringBuilder sb = new StringBuilder();
        events.stream().filter(e -> e.event().equals("delta")).forEach(e -> sb.append(e.data().get("text").asText()));
        return sb.toString();
    }
}
