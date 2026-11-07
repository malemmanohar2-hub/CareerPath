package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.notification.NotificationStreamRegistry;
import com.campushire.repository.NotificationRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.NotificationService;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The push to open streams happens AFTER the transaction commits. The other integration tests roll back, so this one commits for real
 * (one throw-away user, removed again afterwards) and watches what an open stream receives.
 */
@SpringBootTest
@ActiveProfiles("test")
class LivePushAfterCommitTest {

    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired NotificationRepository notificationRepo;
    @Autowired NotificationService notifications;
    @Autowired NotificationStreamRegistry registry;
    @Autowired TransactionTemplate tx;

    private Long userId;

    static class Capture extends SseEmitter {
        final List<String> sent = Collections.synchronizedList(new ArrayList<>());

        Capture() {
            super(60_000L);
        }

        @Override
        public void send(SseEventBuilder builder) throws IOException {
            StringBuilder text = new StringBuilder();
            builder.build().forEach(d -> text.append(d.getData()));
            sent.add(text.toString());
        }
    }

    @AfterEach
    void cleanUp() {
        if (userId != null) {
            tx.executeWithoutResult(s -> {
                notificationRepo.deleteAll(notificationRepo.findAll().stream().filter(n -> userId.equals(n.getUserId())).toList());
                users.deleteById(userId);
            });
        }
    }

    private Long newUser() {
        User u = new User();
        u.setRole(roles.findByName(RoleName.STUDENT).orElseThrow());
        u.setEmail("live" + UUID.randomUUID().toString().substring(0, 8) + "@campushire.test");
        u.setFullName("Live Test");
        u.setPasswordHash("x".repeat(60));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        return users.saveAndFlush(u).getId();
    }

    @Test
    void aCommittedNotificationIsPushedWithTheNewUnreadCountAndReadingPushesTheCountDown() {
        userId = newUser();
        Capture stream = new Capture();
        registry.add(userId, stream);

        notifications.create(userId, "EXAM_ASSIGNED", "New exam", "You have an exam.", "/student/exams", "live:test:1");

        String all = String.join("", stream.sent);
        assertTrue(all.contains("event:notification"), all);
        assertTrue(all.contains("\"type\":\"EXAM_ASSIGNED\""), all);
        assertTrue(all.contains("\"link\":\"/student/exams\""), all);
        assertTrue(all.contains("\"read\":false"), all);
        assertTrue(all.contains("event:unread"), all);
        assertTrue(all.contains("{\"count\":1}"), all);

        stream.sent.clear();
        notifications.markAllRead(userId);
        assertEquals(1, stream.sent.size(), stream.sent.toString());
        assertTrue(stream.sent.get(0).contains("{\"count\":0}"));

        // a duplicate (same dedupe key) creates nothing and pushes nothing
        stream.sent.clear();
        notifications.create(userId, "EXAM_ASSIGNED", "New exam", "You have an exam.", "/student/exams", "live:test:1");
        assertTrue(stream.sent.isEmpty());
    }

    @Test
    void aFailingStreamNeverBreaksTheNotificationItself() {
        userId = newUser();
        registry.add(userId, new SseEmitter(60_000L) {
            @Override
            public void send(SseEventBuilder builder) throws IOException {
                throw new IOException("Broken pipe");
            }
        });

        notifications.create(userId, "EXAM_ASSIGNED", "New exam", "You have an exam.", "/student/exams", "live:test:2");

        assertEquals(1, notifications.unreadCount(userId));
    }
}
