package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.AnnouncementRequest;
import com.campushire.dto.Phase9Dtos.AnnouncementView;
import com.campushire.dto.Phase9Dtos.DriveJobsRequest;
import com.campushire.dto.Phase9Dtos.DriveRequest;
import com.campushire.dto.Phase9Dtos.DriveView;
import com.campushire.dto.Phase9Dtos.ResourceRequest;
import com.campushire.dto.Phase9Dtos.ResourceView;
import com.campushire.dto.Phase9Dtos.SettingView;
import com.campushire.dto.Phase9Dtos.SettingsUpdate;
import com.campushire.security.AuthUser;
import com.campushire.service.AuditService;
import com.campushire.service.ContentService;
import com.campushire.service.SettingsService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN only (URL rule): the placement office manages announcements, drives, resources and settings. */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminContentController {

    private final ContentService content;
    private final SettingsService settings;
    private final AuditService audit;

    // ---- announcements

    @GetMapping("/announcements")
    public PageResponse<AnnouncementView> announcements(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return content.announcementsForAdmin(page, size);
    }

    @PostMapping("/announcements")
    @ResponseStatus(HttpStatus.CREATED)
    public AnnouncementView createAnnouncement(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody AnnouncementRequest body) {
        return content.createAnnouncement(me.id(), body);
    }

    @PutMapping("/announcements/{id}")
    public AnnouncementView updateAnnouncement(@AuthenticationPrincipal AuthUser me, @PathVariable Long id, @Valid @RequestBody AnnouncementRequest body) {
        return content.updateAnnouncement(me.id(), id, body);
    }

    @DeleteMapping("/announcements/{id}")
    public ResponseEntity<Void> deleteAnnouncement(@AuthenticationPrincipal AuthUser me, @PathVariable Long id) {
        content.deleteAnnouncement(me.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- placement drives

    @GetMapping("/drives")
    public List<DriveView> drives() {
        return content.listDrives();
    }

    @PostMapping("/drives")
    @ResponseStatus(HttpStatus.CREATED)
    public DriveView createDrive(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody DriveRequest body) {
        return content.createDrive(me.id(), body);
    }

    @PutMapping("/drives/{id}")
    public DriveView updateDrive(@AuthenticationPrincipal AuthUser me, @PathVariable Long id, @Valid @RequestBody DriveRequest body) {
        return content.updateDrive(me.id(), id, body);
    }

    @DeleteMapping("/drives/{id}")
    public ResponseEntity<Void> deleteDrive(@AuthenticationPrincipal AuthUser me, @PathVariable Long id) {
        content.deleteDrive(me.id(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/drives/{id}/jobs")
    public List<Long> driveJobs(@PathVariable Long id) {
        return content.driveJobIds(id);
    }

    @PutMapping("/drives/{id}/jobs")
    public DriveView setDriveJobs(@AuthenticationPrincipal AuthUser me, @PathVariable Long id, @Valid @RequestBody DriveJobsRequest body) {
        return content.setDriveJobs(me.id(), id, body.jobIds());
    }

    // ---- resources

    @PostMapping("/resources")
    @ResponseStatus(HttpStatus.CREATED)
    public ResourceView createResource(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody ResourceRequest body) {
        return content.createResource(me.id(), body);
    }

    @PutMapping("/resources/{id}")
    public ResourceView updateResource(@AuthenticationPrincipal AuthUser me, @PathVariable Long id, @Valid @RequestBody ResourceRequest body) {
        return content.updateResource(me.id(), id, body);
    }

    @DeleteMapping("/resources/{id}")
    public ResponseEntity<Void> deleteResource(@AuthenticationPrincipal AuthUser me, @PathVariable Long id) {
        content.deleteResource(me.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- settings

    @GetMapping("/settings")
    public List<SettingView> settings() {
        return settings.all();
    }

    @PutMapping("/settings")
    public List<SettingView> updateSettings(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody SettingsUpdate body) {
        settings.update(me.id(), body.values(), audit);
        return settings.all();
    }
}
