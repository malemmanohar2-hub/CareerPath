package com.campushire.controller;

import com.campushire.dto.InterviewDtos.CallInfo;
import com.campushire.dto.InterviewDtos.FeedbackRequest;
import com.campushire.dto.InterviewDtos.InterviewView;
import com.campushire.dto.InterviewDtos.RescheduleRequest;
import com.campushire.dto.InterviewDtos.ScheduleRequest;
import com.campushire.dto.InterviewDtos.SignalRequest;
import com.campushire.dto.InterviewDtos.StatusRequest;
import com.campushire.dto.InterviewDtos.UpdateRequest;
import com.campushire.entity.enums.InterviewStatus;
import com.campushire.security.AuthUser;
import com.campushire.service.InterviewCallService;
import com.campushire.service.InterviewService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/interviews")
@RequiredArgsConstructor
public class InterviewController {

    private final InterviewService interviews;
    private final InterviewCallService calls;

    @PostMapping
    @PreAuthorize("hasRole('RECRUITER')")
    @ResponseStatus(HttpStatus.CREATED)
    public InterviewView schedule(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ScheduleRequest body) {
        return interviews.schedule(u.id(), body);
    }

    /** Student: own interviews. Recruiter: their company's. Admin: all (read-only). Optional [from, to) for calendar months. */
    @GetMapping("/me")
    public List<InterviewView> mine(@AuthenticationPrincipal AuthUser u,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
        return interviews.list(u.id(), u.role(), from, to);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('RECRUITER')")
    public InterviewView update(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody UpdateRequest body) {
        return interviews.update(u.id(), id, body);
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasRole('RECRUITER')")
    public InterviewView status(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody StatusRequest body) {
        return interviews.changeStatus(u.id(), id, InterviewStatus.valueOf(body.status()));
    }

    @PostMapping("/{id}/feedback")
    @PreAuthorize("hasRole('RECRUITER')")
    @ResponseStatus(HttpStatus.CREATED)
    public InterviewView feedback(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody FeedbackRequest body) {
        return interviews.addFeedback(u.id(), id, body);
    }

    @PostMapping("/{id}/reschedule-request")
    @PreAuthorize("hasRole('STUDENT')")
    public InterviewView requestReschedule(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody RescheduleRequest body) {
        return interviews.requestReschedule(u.id(), id, body.reason());
    }

    // ------------------------------------------------------------------ in-app video call (participants only; everyone else gets 404)

    @GetMapping("/{id}/call")
    public CallInfo call(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return calls.info(u.id(), u.role(), id);
    }

    /** Server-sent events carrying presence and WebRTC signalling for this call; same treatment as the notification stream. */
    @GetMapping(value = "/{id}/call/stream", produces = "text/event-stream")
    public SseEmitter callStream(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, HttpServletResponse response) {
        SseEmitter emitter = calls.openStream(u.id(), u.role(), id);
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        return emitter;
    }

    @PostMapping("/{id}/call/signal")
    public ResponseEntity<Void> callSignal(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody SignalRequest body) {
        calls.signal(u.id(), u.role(), id, body);
        return ResponseEntity.noContent().build();
    }
}
