package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.AnnouncementView;
import com.campushire.dto.Phase9Dtos.DriveView;
import com.campushire.dto.Phase9Dtos.PublicSettings;
import com.campushire.dto.Phase9Dtos.ResourceView;
import com.campushire.security.AuthUser;
import com.campushire.service.ContentService;
import com.campushire.service.SettingsService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only content for any logged-in person, plus the few settings the pages need before login. */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class SharedContentController {

    private final ContentService content;
    private final SettingsService settings;

    /** Current announcements addressed to the caller's role (pinned first). */
    @GetMapping("/announcements")
    public List<AnnouncementView> announcements(@AuthenticationPrincipal AuthUser me) {
        return content.announcementsFor(me.role());
    }

    @GetMapping("/drives/upcoming")
    public List<DriveView> upcomingDrives() {
        return content.upcomingDrives();
    }

    @GetMapping("/resources")
    public PageResponse<ResourceView> resources(@RequestParam(required = false) String category, @RequestParam(required = false) String q,
                                                @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return content.listResources(category, q, page, size);
    }

    /** No login needed: institution name, season, site notice and whether sign-ups are open. Nothing sensitive. */
    @GetMapping("/public/settings")
    public PublicSettings publicSettings() {
        return settings.publicSettings();
    }
}
