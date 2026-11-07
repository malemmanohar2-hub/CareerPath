package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.AnnouncementRequest;
import com.campushire.dto.Phase9Dtos.AnnouncementView;
import com.campushire.dto.Phase9Dtos.DriveRequest;
import com.campushire.dto.Phase9Dtos.DriveView;
import com.campushire.dto.Phase9Dtos.ResourceRequest;
import com.campushire.dto.Phase9Dtos.ResourceView;
import com.campushire.entity.Announcement;
import com.campushire.entity.Job;
import com.campushire.entity.PlacementDrive;
import com.campushire.entity.Resource;
import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.AnnouncementRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.PlacementDriveRepository;
import com.campushire.repository.ResourceRepository;
import com.campushire.repository.UserRepository;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Placement-office content: announcements, placement drives and preparation resources. Everyone logged in can read; only the office writes. */
@Service
@RequiredArgsConstructor
public class ContentService {

    private final AnnouncementRepository announcements;
    private final PlacementDriveRepository drives;
    private final ResourceRepository resources;
    private final JobRepository jobs;
    private final UserRepository users;
    private final NotificationService notifications;
    private final AuditService audit;
    private final EntityManager em;

    // ================================================================== announcements

    @Transactional
    public AnnouncementView createAnnouncement(Long adminId, AnnouncementRequest r) {
        if (r.expiresAt() != null && !r.expiresAt().isAfter(Instant.now())) {
            throw ApiException.badRequest("The expiry time must be in the future.", "expiresAt");
        }
        Announcement a = new Announcement();
        fill(a, r);
        a.setCreatedBy(adminId);
        announcements.saveAndFlush(a);
        audit.log(adminId, "ANNOUNCEMENT_CREATED", "ANNOUNCEMENT", a.getId(), null);
        notifyAudience(a);
        return view(a);
    }

    @Transactional
    public AnnouncementView updateAnnouncement(Long adminId, Long id, AnnouncementRequest r) {
        Announcement a = announcements.findById(id).orElseThrow(() -> ApiException.notFound("Announcement not found."));
        fill(a, r);
        audit.log(adminId, "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT", id, null);
        return view(a);
    }

    @Transactional
    public void deleteAnnouncement(Long adminId, Long id) {
        Announcement a = announcements.findById(id).orElseThrow(() -> ApiException.notFound("Announcement not found."));
        announcements.delete(a);
        audit.log(adminId, "ANNOUNCEMENT_DELETED", "ANNOUNCEMENT", id, null);
    }

    @Transactional(readOnly = true)
    public PageResponse<AnnouncementView> announcementsForAdmin(int page, int size) {
        Page<Announcement> p = announcements.all(PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        return new PageResponse<>(p.getContent().stream().map(ContentService::view).toList(), p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages());
    }

    /** What this person should see on their dashboard: current notices addressed to them, pinned first. */
    @Transactional(readOnly = true)
    public List<AnnouncementView> announcementsFor(RoleName role) {
        if (role == RoleName.ADMIN) {
            return announcements.currentForOffice(Instant.now(), PageRequest.of(0, 20)).stream().map(ContentService::view).toList();
        }
        String audience = role == RoleName.STUDENT ? "STUDENTS" : "RECRUITERS";
        return announcements.visibleTo(audience, Instant.now(), PageRequest.of(0, 20)).stream().map(ContentService::view).toList();
    }

    private void fill(Announcement a, AnnouncementRequest r) {
        a.setTitle(r.title().trim());
        a.setBody(r.body().trim());
        a.setAudience(r.audience());
        a.setPinned(r.pinned());
        a.setExpiresAt(r.expiresAt());
    }

    /** A short in-app notification to everyone addressed. No email: a notice board is not worth a mailbox flood. */
    private void notifyAudience(Announcement a) {
        String text = a.getBody().length() > 200 ? a.getBody().substring(0, 197) + "..." : a.getBody();
        String key = "announcement:" + a.getId();
        if (!"RECRUITERS".equals(a.getAudience())) {
            for (User u : users.findByRole_NameAndStatus(RoleName.STUDENT, UserStatus.ACTIVE)) {
                notifications.create(u.getId(), "ANNOUNCEMENT", a.getTitle(), text, "/student", key);
            }
        }
        if (!"STUDENTS".equals(a.getAudience())) {
            for (User u : users.findByRole_NameAndStatus(RoleName.RECRUITER, UserStatus.ACTIVE)) {
                notifications.create(u.getId(), "ANNOUNCEMENT", a.getTitle(), text, "/recruiter", key);
            }
        }
    }

    private static AnnouncementView view(Announcement a) {
        boolean expired = a.getExpiresAt() != null && !a.getExpiresAt().isAfter(Instant.now());
        return new AnnouncementView(a.getId(), a.getTitle(), a.getBody(), a.getAudience(), a.isPinned(), a.getExpiresAt(), a.getCreatedAt(), expired);
    }

    // ================================================================== placement drives

    @Transactional
    public DriveView createDrive(Long adminId, DriveRequest r) {
        checkDates(r);
        PlacementDrive d = new PlacementDrive();
        fill(d, r);
        d.setCreatedBy(adminId);
        drives.saveAndFlush(d);
        audit.log(adminId, "DRIVE_CREATED", "DRIVE", d.getId(), null);
        return driveView(d, Map.of(), Map.of(), Map.of());
    }

    @Transactional
    public DriveView updateDrive(Long adminId, Long id, DriveRequest r) {
        PlacementDrive d = drives.findById(id).orElseThrow(() -> ApiException.notFound("Drive not found."));
        checkDates(r);
        fill(d, r);
        audit.log(adminId, "DRIVE_UPDATED", "DRIVE", id, null);
        return listDrives().stream().filter(v -> v.id().equals(id)).findFirst().orElseThrow();
    }

    /** Jobs stay; they are simply no longer attached to the drive. */
    @Transactional
    public void deleteDrive(Long adminId, Long id) {
        PlacementDrive d = drives.findById(id).orElseThrow(() -> ApiException.notFound("Drive not found."));
        em.createQuery("update Job j set j.driveId = null where j.driveId = :id").setParameter("id", id).executeUpdate();
        em.flush();
        em.clear();
        drives.deleteById(d.getId());
        audit.log(adminId, "DRIVE_DELETED", "DRIVE", id, null);
    }

    @Transactional(readOnly = true)
    public List<DriveView> listDrives() {
        List<PlacementDrive> all = drives.findAllByOrderByStartDateDescIdDesc();
        return withStats(all);
    }

    @Transactional(readOnly = true)
    public List<DriveView> upcomingDrives() {
        return withStats(drives.upcoming(LocalDate.now()));
    }

    /** Replaces the set of jobs attached to the drive: listed jobs join, jobs that were attached but are not listed leave. */
    @Transactional
    public DriveView setDriveJobs(Long adminId, Long id, List<Long> jobIds) {
        PlacementDrive d = drives.findById(id).orElseThrow(() -> ApiException.notFound("Drive not found."));
        Set<Long> wanted = new LinkedHashSet<>(jobIds);
        List<Job> found = jobs.findAllById(wanted);
        if (found.size() != wanted.size()) {
            throw ApiException.notFound("One or more jobs were not found.");
        }
        em.createQuery("update Job j set j.driveId = null where j.driveId = :id").setParameter("id", id).executeUpdate();
        if (!wanted.isEmpty()) {
            em.createQuery("update Job j set j.driveId = :id where j.id in :ids").setParameter("id", id).setParameter("ids", wanted).executeUpdate();
        }
        em.flush();
        em.clear();
        audit.log(adminId, "DRIVE_JOBS_SET", "DRIVE", id, null);
        return withStats(List.of(drives.findById(d.getId()).orElseThrow())).get(0);
    }

    @Transactional(readOnly = true)
    public List<Long> driveJobIds(Long id) {
        drives.findById(id).orElseThrow(() -> ApiException.notFound("Drive not found."));
        return em.createQuery("select j.id from Job j where j.driveId = :id order by j.id", Long.class).setParameter("id", id).getResultList();
    }

    private List<DriveView> withStats(List<PlacementDrive> list) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Long, Long> jobCounts = counts("select j.driveId, count(j) from Job j where j.driveId is not null group by j.driveId");
        Map<Long, Long> appCounts = counts("select j.driveId, count(a) from Application a, Job j where a.jobId = j.id and j.driveId is not null group by j.driveId");
        Map<Long, Long> accepted = counts("select j.driveId, count(o) from Offer o, Application a, Job j where o.applicationId = a.id and a.jobId = j.id "
                + "and o.status = com.campushire.entity.enums.OfferStatus.ACCEPTED and j.driveId is not null group by j.driveId");
        return list.stream().map(d -> driveView(d, jobCounts, appCounts, accepted)).toList();
    }

    private Map<Long, Long> counts(String jpql) {
        Map<Long, Long> m = new HashMap<>();
        for (Object[] row : em.createQuery(jpql, Object[].class).getResultList()) {
            m.put((Long) row[0], (Long) row[1]);
        }
        return m;
    }

    private static DriveView driveView(PlacementDrive d, Map<Long, Long> jobs, Map<Long, Long> apps, Map<Long, Long> accepted) {
        return new DriveView(d.getId(), d.getTitle(), d.getDescription(), d.getStartDate(), d.getEndDate(), d.getStatus(),
                jobs.getOrDefault(d.getId(), 0L), apps.getOrDefault(d.getId(), 0L), accepted.getOrDefault(d.getId(), 0L), d.getCreatedAt());
    }

    private static void checkDates(DriveRequest r) {
        if (r.endDate().isBefore(r.startDate())) {
            throw ApiException.badRequest("The end date cannot be before the start date.", "endDate");
        }
    }

    private static void fill(PlacementDrive d, DriveRequest r) {
        d.setTitle(r.title().trim());
        d.setDescription(ProfileService.blankToNull(r.description()));
        d.setStartDate(r.startDate());
        d.setEndDate(r.endDate());
        d.setStatus(r.status());
    }

    // ================================================================== resources

    @Transactional
    public ResourceView createResource(Long adminId, ResourceRequest r) {
        Resource x = new Resource();
        fill(x, r);
        x.setCreatedBy(adminId);
        resources.saveAndFlush(x);
        audit.log(adminId, "RESOURCE_CREATED", "RESOURCE", x.getId(), null);
        return view(x);
    }

    @Transactional
    public ResourceView updateResource(Long adminId, Long id, ResourceRequest r) {
        Resource x = resources.findById(id).orElseThrow(() -> ApiException.notFound("Resource not found."));
        fill(x, r);
        audit.log(adminId, "RESOURCE_UPDATED", "RESOURCE", id, null);
        return view(x);
    }

    @Transactional
    public void deleteResource(Long adminId, Long id) {
        Resource x = resources.findById(id).orElseThrow(() -> ApiException.notFound("Resource not found."));
        resources.delete(x);
        audit.log(adminId, "RESOURCE_DELETED", "RESOURCE", id, null);
    }

    @Transactional(readOnly = true)
    public PageResponse<ResourceView> listResources(String category, String q, int page, int size) {
        String cat = category == null || category.isBlank() ? null : category.trim().toUpperCase(Locale.ROOT);
        if (cat != null && !cat.matches("GENERAL|APTITUDE|CODING|INTERVIEW|RESUME|COMPANY_PREP")) {
            throw ApiException.badRequest("Invalid category: " + category, "category");
        }
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
        Page<Resource> p = resources.search(cat, like, PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100)));
        return new PageResponse<>(p.getContent().stream().map(ContentService::view).toList(), p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages());
    }

    private static void fill(Resource x, ResourceRequest r) {
        x.setTitle(r.title().trim());
        x.setDescription(ProfileService.blankToNull(r.description()));
        x.setUrl(r.url().trim());
        x.setCategory(r.category());
    }

    private static ResourceView view(Resource x) {
        return new ResourceView(x.getId(), x.getTitle(), x.getDescription(), x.getUrl(), x.getCategory(), x.getCreatedAt());
    }
}
