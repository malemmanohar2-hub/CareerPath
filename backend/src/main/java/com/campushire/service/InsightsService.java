package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.AdminApplicationRow;
import com.campushire.dto.Phase9Dtos.AuditRow;
import com.campushire.dto.Phase9Dtos.CalendarEvent;
import com.campushire.entity.PlacementDrive;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.PlacementDriveRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only views for the placement office: the placement calendar, the audit log and every application across companies. */
@Service
@RequiredArgsConstructor
public class InsightsService {

    private static final Duration MAX_RANGE = Duration.ofDays(100);
    private static final String INTERVIEW_STATES = "com.campushire.entity.enums.InterviewStatus.SCHEDULED, com.campushire.entity.enums.InterviewStatus.RESCHEDULED, "
            + "com.campushire.entity.enums.InterviewStatus.RESCHEDULE_REQUESTED, com.campushire.entity.enums.InterviewStatus.COMPLETED";

    private final EntityManager em;
    private final PlacementDriveRepository drives;

    // ================================================================== placement calendar

    /** Drives, interviews, job deadlines and offer deadlines in [from, to), earliest first. At most 100 days at a time. */
    @Transactional(readOnly = true)
    public List<CalendarEvent> calendar(Instant from, Instant to) {
        if (from == null || to == null || !to.isAfter(from)) {
            throw ApiException.badRequest("Give a valid date range.", "from");
        }
        if (Duration.between(from, to).compareTo(MAX_RANGE) > 0) {
            throw ApiException.badRequest("Ask for at most 100 days at a time.", "to");
        }
        List<CalendarEvent> out = new ArrayList<>();

        LocalDate fromDay = from.atZone(ZoneOffset.UTC).toLocalDate();
        LocalDate toDay = to.atZone(ZoneOffset.UTC).toLocalDate();
        for (PlacementDrive d : drives.overlapping(fromDay, toDay)) {
            out.add(new CalendarEvent("DRIVE", d.getTitle(), d.getStatus().substring(0, 1) + d.getStatus().substring(1).toLowerCase(Locale.ROOT),
                    d.getStartDate().atStartOfDay().toInstant(ZoneOffset.UTC), d.getEndDate().atStartOfDay().toInstant(ZoneOffset.UTC), "/admin/drives"));
        }

        for (Object[] r : em.createQuery("select i.scheduledStart, i.roundType, u.fullName, j.title, c.name from Interview i, Application a, Job j, Company c, StudentProfile sp, User u "
                + "where i.applicationId = a.id and a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u "
                + "and i.scheduledStart >= :from and i.scheduledStart < :to and i.status in (" + INTERVIEW_STATES + ") order by i.scheduledStart", Object[].class)
                .setParameter("from", from).setParameter("to", to).setMaxResults(500).getResultList()) {
            out.add(new CalendarEvent("INTERVIEW", round(r[1]) + " interview: " + r[2], r[3] + " at " + r[4], (Instant) r[0], null, "/admin/interviews"));
        }

        for (Object[] r : em.createQuery("select j.applicationDeadline, j.title, c.name from Job j, Company c where j.companyId = c.id "
                + "and j.status = com.campushire.entity.enums.JobStatus.PUBLISHED and j.applicationDeadline >= :from and j.applicationDeadline < :to "
                + "order by j.applicationDeadline", Object[].class).setParameter("from", from).setParameter("to", to).setMaxResults(300).getResultList()) {
            out.add(new CalendarEvent("JOB_DEADLINE", "Applications close: " + r[1], String.valueOf(r[2]), (Instant) r[0], null, "/admin/jobs"));
        }

        for (Object[] r : em.createQuery("select o.validUntil, u.fullName, c.name from Offer o, Application a, Job j, Company c, StudentProfile sp, User u "
                + "where o.applicationId = a.id and a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u "
                + "and o.status = com.campushire.entity.enums.OfferStatus.PUBLISHED and o.validUntil >= :from and o.validUntil < :to order by o.validUntil", Object[].class)
                .setParameter("from", from).setParameter("to", to).setMaxResults(300).getResultList()) {
            out.add(new CalendarEvent("OFFER_DEADLINE", "Offer expires: " + r[1], String.valueOf(r[2]), (Instant) r[0], null, "/admin/offers"));
        }

        out.sort(Comparator.comparing(CalendarEvent::start));
        return out;
    }

    private static String round(Object type) {
        String t = String.valueOf(type);
        return switch (t) {
            case "HR" -> "HR";
            case "GROUP_DISCUSSION" -> "Group discussion";
            default -> t.substring(0, 1) + t.substring(1).toLowerCase(Locale.ROOT);
        };
    }

    // ================================================================== audit log

    /** Newest first. A missing filter means "any". from/to are inclusive-exclusive on the time of the entry. */
    @Transactional(readOnly = true)
    public PageResponse<AuditRow> audit(String action, String entityType, String actor, Instant from, Instant to, int page, int size) {
        StringBuilder where = new StringBuilder(" where a.createdAt >= :from and a.createdAt < :to");
        if (action != null && !action.isBlank()) where.append(" and a.action = :action");
        if (entityType != null && !entityType.isBlank()) where.append(" and a.entityType = :entityType");
        if (actor != null && !actor.isBlank()) where.append(" and (lower(u.email) like :actor or lower(u.fullName) like :actor)");
        String base = " from AuditLog a left join User u on a.actorId = u.id" + where;

        int pageNo = Math.max(page, 0);
        int pageSize = Math.min(Math.max(size, 1), 100);
        TypedQuery<Object[]> q = em.createQuery("select a, u" + base + " order by a.id desc", Object[].class);
        TypedQuery<Long> total = em.createQuery("select count(a)" + base, Long.class);
        for (TypedQuery<?> t : List.of(q, total)) {
            t.setParameter("from", from == null ? Instant.EPOCH : from);
            t.setParameter("to", to == null ? Instant.parse("2999-01-01T00:00:00Z") : to);
            if (action != null && !action.isBlank()) t.setParameter("action", action.trim());
            if (entityType != null && !entityType.isBlank()) t.setParameter("entityType", entityType.trim());
            if (actor != null && !actor.isBlank()) t.setParameter("actor", "%" + actor.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%");
        }
        q.setFirstResult(pageNo * pageSize).setMaxResults(pageSize);

        List<AuditRow> rows = new ArrayList<>();
        for (Object[] r : q.getResultList()) {
            var a = (com.campushire.entity.AuditLog) r[0];
            var u = (com.campushire.entity.User) r[1];
            rows.add(new AuditRow(a.getId(), u == null ? null : u.getFullName(), u == null ? null : u.getEmail(), u == null ? null : u.getRole().getName().name(),
                    a.getAction(), a.getEntityType(), a.getEntityId(), a.getIpAddress(), a.getCreatedAt()));
        }
        long count = total.getSingleResult();
        return new PageResponse<>(rows, pageNo, pageSize, count, (int) Math.ceil(count / (double) pageSize));
    }

    @Transactional(readOnly = true)
    public List<String> auditActions() {
        return em.createQuery("select distinct a.action from AuditLog a order by a.action", String.class).getResultList();
    }

    // ================================================================== applications across companies

    @Transactional(readOnly = true)
    public PageResponse<AdminApplicationRow> applications(String status, String q, int page, int size) {
        ApplicationStatus st = null;
        if (status != null && !status.isBlank()) {
            try {
                st = ApplicationStatus.valueOf(status.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("Invalid status filter: " + status, "status");
            }
        }
        String like = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%";
        String from = " from Application a, Job j, Company c, StudentProfile sp, User u where a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u"
                + (st != null ? " and a.status = :status" : "")
                + (like != null ? " and (lower(u.fullName) like :q or lower(u.email) like :q or lower(c.name) like :q or lower(j.title) like :q)" : "");
        int pageNo = Math.max(page, 0);
        int pageSize = Math.min(Math.max(size, 1), 100);
        TypedQuery<AdminApplicationRow> rows = em.createQuery("select new com.campushire.dto.Phase9Dtos$AdminApplicationRow(a.id, u.fullName, u.email, sp.department, c.name, j.title, a.status, a.appliedAt, a.updatedAt)"
                + from + " order by a.appliedAt desc, a.id desc", AdminApplicationRow.class);
        TypedQuery<Long> total = em.createQuery("select count(a)" + from, Long.class);
        for (TypedQuery<?> t : List.of(rows, total)) {
            if (st != null) t.setParameter("status", st);
            if (like != null) t.setParameter("q", like);
        }
        rows.setFirstResult(pageNo * pageSize).setMaxResults(pageSize);
        long count = total.getSingleResult();
        return new PageResponse<>(rows.getResultList(), pageNo, pageSize, count, (int) Math.ceil(count / (double) pageSize));
    }
}
