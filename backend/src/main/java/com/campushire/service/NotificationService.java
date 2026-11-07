package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.NotificationDtos.NotificationResponse;
import com.campushire.dto.NotificationDtos.UnreadCount;
import com.campushire.entity.Notification;
import com.campushire.exception.ApiException;
import com.campushire.notification.NotificationStreamRegistry;
import com.campushire.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** In-app notifications. Every read/write is scoped to the logged-in user, so ids of other people's items are "not found". */
@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationService {

    private final NotificationRepository notifications;
    private final NotificationStreamRegistry streams;

    /** Creates a notification unless one with the same (user, dedupeKey) already exists. */
    @Transactional
    public void create(Long userId, String type, String title, String message, String link, String dedupeKey) {
        if (dedupeKey != null && notifications.existsByUserIdAndDedupeKey(userId, dedupeKey)) {
            return;
        }
        Notification n = new Notification();
        n.setUserId(userId);
        n.setType(truncate(type, 40));
        n.setTitle(truncate(title, 150));
        n.setMessage(truncate(message == null || message.isBlank() ? title : message, 500));
        n.setLink(link);
        n.setDedupeKey(dedupeKey == null ? null : truncate(dedupeKey, 120));
        notifications.save(n);
        NotificationResponse pushed = toResponse(n);
        afterCommit(() -> pushNotification(userId, pushed));
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationResponse> list(Long userId, boolean unreadOnly, int page, int size) {
        PageRequest pr = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50));
        Page<Notification> result = unreadOnly
                ? notifications.findByUserIdAndReadFalseOrderByCreatedAtDescIdDesc(userId, pr)
                : notifications.findByUserIdOrderByCreatedAtDescIdDesc(userId, pr);
        return new PageResponse<>(result.getContent().stream().map(NotificationService::toResponse).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public long unreadCount(Long userId) {
        return notifications.countByUserIdAndReadFalse(userId);
    }

    @Transactional
    public NotificationResponse markRead(Long userId, Long id) {
        Notification n = notifications.findByIdAndUserId(id, userId).orElseThrow(() -> ApiException.notFound("Notification not found."));
        n.setRead(true);
        afterCommit(() -> pushUnread(userId));
        return toResponse(n);
    }

    @Transactional
    public int markAllRead(Long userId) {
        int changed = notifications.markAllRead(userId);
        afterCommit(() -> pushUnread(userId));
        return changed;
    }

    // ------------------------------------------------------------------ live stream (best effort, after commit)

    /** Runs the action once the surrounding transaction has committed (or right away when there is none). Never throws. */
    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    safely(action);
                }
            });
        } else {
            safely(action);
        }
    }

    private static void safely(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException e) {
            log.warn("Live notification push failed: {}", e.getClass().getSimpleName());
        }
    }

    private void pushNotification(Long userId, NotificationResponse n) {
        if (!streams.hasStreams(userId)) {
            return;
        }
        streams.publish(userId, "notification", n);
        streams.publish(userId, "unread", new UnreadCount(notifications.countByUserIdAndReadFalse(userId)));
    }

    private void pushUnread(Long userId) {
        if (!streams.hasStreams(userId)) {
            return;
        }
        streams.publish(userId, "unread", new UnreadCount(notifications.countByUserIdAndReadFalse(userId)));
    }

    private static NotificationResponse toResponse(Notification n) {
        return new NotificationResponse(n.getId(), n.getType(), n.getTitle(), n.getMessage(), n.getLink(), n.isRead(), n.getCreatedAt());
    }

    private static String truncate(String s, int max) {
        return s == null ? null : s.length() <= max ? s : s.substring(0, max);
    }
}
