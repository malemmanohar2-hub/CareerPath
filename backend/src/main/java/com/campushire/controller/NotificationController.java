package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.NotificationDtos.NotificationResponse;
import com.campushire.dto.NotificationDtos.PreferencesRequest;
import com.campushire.dto.NotificationDtos.PreferencesResponse;
import com.campushire.dto.NotificationDtos.ReadyEvent;
import com.campushire.dto.NotificationDtos.UnreadCount;
import com.campushire.notification.NotificationStreamRegistry;
import com.campushire.security.AuthUser;
import com.campushire.service.NotificationPreferenceService;
import com.campushire.service.NotificationService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Any logged-in role: each user sees only their own notifications. */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notifications;
    private final NotificationPreferenceService preferences;
    private final NotificationStreamRegistry streams;

    @GetMapping
    public PageResponse<NotificationResponse> list(@AuthenticationPrincipal AuthUser u,
                                                   @RequestParam(defaultValue = "false") boolean unreadOnly,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "20") int size) {
        return notifications.list(u.id(), unreadOnly, page, size);
    }

    /** Cheap endpoint the app polls to keep the bell badge current. */
    @GetMapping("/unread-count")
    public UnreadCount unreadCount(@AuthenticationPrincipal AuthUser u) {
        return new UnreadCount(notifications.unreadCount(u.id()));
    }

    @PatchMapping("/{id}/read")
    public NotificationResponse read(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return notifications.markRead(u.id(), id);
    }

    @PostMapping("/read-all")
    public ResponseEntity<Void> readAll(@AuthenticationPrincipal AuthUser u) {
        notifications.markAllRead(u.id());
        return ResponseEntity.noContent().build();
    }

    /**
     * Live stream (server-sent events) of this user's notifications. The cookie authenticates it like any other request;
     * it is a GET, so no CSRF header is needed. The proxy hints stop nginx-style buffering from holding events back.
     */
    @GetMapping(value = "/stream", produces = "text/event-stream")
    public SseEmitter stream(@AuthenticationPrincipal AuthUser u, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        SseEmitter emitter = streams.register(u.id());
        streams.publishTo(u.id(), emitter, "ready", new ReadyEvent(notifications.unreadCount(u.id())));
        return emitter;
    }

    @GetMapping("/preferences")
    public PreferencesResponse preferences(@AuthenticationPrincipal AuthUser u) {
        return preferences.get(u.id());
    }

    @PutMapping("/preferences")
    public PreferencesResponse updatePreferences(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody PreferencesRequest body) {
        return preferences.update(u.id(), body);
    }
}
