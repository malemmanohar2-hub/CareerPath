package com.campushire.controller;

import com.campushire.ai.AssistantService;
import com.campushire.dto.AssistantDtos.AssistantStatus;
import com.campushire.dto.AssistantDtos.ChatRequest;
import com.campushire.security.AuthUser;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** The student assistant (STUDENT role only, via /api/students/**). Chat is streamed as server-sent events over POST. */
@RestController
@RequestMapping("/api/students/assistant")
@RequiredArgsConstructor
public class StudentAssistantController {

    private final AssistantService assistant;

    @GetMapping("/status")
    public AssistantStatus status(@AuthenticationPrincipal AuthUser u) {
        return assistant.status(u.id());
    }

    /**
     * Events: meta, delta (repeated), done or error. Validation and rate-limit failures are normal 400/429 responses before the
     * stream starts (so no produces= here: a client that sends Accept: text/event-stream would
     * otherwise get a 406 instead of the JSON error). The proxy hints stop nginx-style buffering from holding deltas back.
     */
    @PostMapping("/chat")
    public SseEmitter chat(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ChatRequest body, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        return assistant.chat(u.id(), body);
    }
}
