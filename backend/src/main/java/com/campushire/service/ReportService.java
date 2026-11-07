package com.campushire.service;

import com.campushire.exception.ApiException;
import com.campushire.util.ReportWriters;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The placement office's exports. Each report is a plain table that can be downloaded as Excel, CSV or PDF. Exports contain
 * personal data, so they are admin-only and every one is written to the audit log.
 */
@Service
@RequiredArgsConstructor
public class ReportService {

    /** A report never has more rows than this (the page says so when it is cut). */
    public static final int MAX_ROWS = 20_000;
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC);
    private static final String OFFER = "com.campushire.entity.enums.OfferStatus.";

    public record Table(String title, List<String> headers, List<List<Object>> rows, boolean truncated) {}

    public record Generated(byte[] data, String contentType, String filename) {}

    public record ReportType(String key, String label, String description) {}

    public static final List<ReportType> TYPES = List.of(
            new ReportType("students", "Student list", "Every student with department, CGPA, enrolment and placement status. Can be filtered by department and graduation year."),
            new ReportType("placed-students", "Placed students", "Students who accepted an offer, with company, position and package."),
            new ReportType("department-summary", "Department-wise placement", "Verified students and how many are placed in each department."),
            new ReportType("companies", "Companies", "Every company with its status, jobs, applications, offers and hires."),
            new ReportType("jobs", "Jobs", "Every job with its company, status, deadline and number of applications."),
            new ReportType("applications", "Applications", "Every application with student, company, job and status."),
            new ReportType("offers", "Offers", "Every offer that was made (drafts excluded) with package and outcome."));

    private final EntityManager em;
    private final AuditService audit;

    @Transactional
    public Generated generate(Long adminId, String type, String format, String department, Integer graduationYear, String ip) {
        String fmt = format == null ? "" : format.toLowerCase(Locale.ROOT);
        if (!fmt.equals("xlsx") && !fmt.equals("csv") && !fmt.equals("pdf")) {
            throw ApiException.badRequest("Format must be xlsx, csv or pdf.", "format");
        }
        Table t = table(type, department, graduationYear);
        audit.log(adminId, "REPORT_EXPORTED", "REPORT", null, ip);

        String name = "campushire-" + type + "-" + LocalDate.now(ZoneOffset.UTC).toString().replace("-", "");
        return switch (fmt) {
            case "xlsx" -> new Generated(ReportWriters.xlsx(t.title(), t.headers(), t.rows()),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name + ".xlsx");
            case "csv" -> new Generated(ReportWriters.csv(t.headers(), t.rows()), "text/csv; charset=UTF-8", name + ".csv");
            default -> new Generated(ReportWriters.pdf(t.title() + (t.truncated() ? " (first " + MAX_ROWS + " rows)" : ""), t.headers(), t.rows()), "application/pdf", name + ".pdf");
        };
    }

    /** The report as a table, before it is written in a file format. Public so tests can check the content directly. */
    @Transactional(readOnly = true)
    public Table table(String type, String department, Integer graduationYear) {
        String dept = department == null || department.isBlank() ? null : department.trim();
        return switch (type == null ? "" : type) {
            case "students" -> students(dept, graduationYear);
            case "placed-students" -> placed(dept);
            case "department-summary" -> departmentSummary();
            case "companies" -> companies();
            case "jobs" -> jobs();
            case "applications" -> applications();
            case "offers" -> offers();
            default -> throw ApiException.badRequest("Unknown report: " + type, "type");
        };
    }

    // ------------------------------------------------------------------ the reports

    private Table students(String dept, Integer year) {
        String jpql = "select u.fullName, u.email, sp.rollNumber, sp.collegeName, sp.department, sp.graduationYear, sp.cgpa, sp.activeBacklogs, "
                + "sp.enrollmentStatus, sp.placementStatus from StudentProfile sp, User u where sp.user = u"
                + (dept != null ? " and sp.department = :dept" : "") + (year != null ? " and sp.graduationYear = :year" : "") + " order by u.fullName";
        Query q = em.createQuery(jpql);
        if (dept != null) q.setParameter("dept", dept);
        if (year != null) q.setParameter("year", year);
        return build("Student list", List.of("Name", "Email", "Roll number", "College", "Department", "Graduation year", "CGPA", "Active backlogs", "Enrolment", "Placement"), q);
    }

    private Table placed(String dept) {
        String common = " from %s, Job j, Company c, StudentProfile sp, User u where a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u"
                + (dept != null ? " and sp.department = :dept" : "");
        Query withOffer = em.createQuery("select u.fullName, sp.department, c.name, j.title, o.designation, o.packageLpa, o.joiningDate"
                + String.format(common, "Offer o, Application a") + " and o.applicationId = a.id and o.status = " + OFFER + "ACCEPTED order by c.name, u.fullName");
        // accepted before formal offers existed: no offer record, so no package
        Query direct = em.createQuery("select u.fullName, sp.department, c.name, j.title, j.title, null, null"
                + String.format(common, "Application a") + " and a.status = com.campushire.entity.enums.ApplicationStatus.OFFER_ACCEPTED "
                + "and not exists (select 1 from Offer o where o.applicationId = a.id) order by c.name, u.fullName");
        if (dept != null) {
            withOffer.setParameter("dept", dept);
            direct.setParameter("dept", dept);
        }
        List<List<Object>> rows = new ArrayList<>();
        for (Query q : List.of(withOffer, direct)) {
            q.setMaxResults(MAX_ROWS + 1);
            for (Object o : q.getResultList()) {
                rows.add(cells((Object[]) o));
            }
        }
        boolean cut = rows.size() > MAX_ROWS;
        return new Table("Placed students", List.of("Name", "Department", "Company", "Job", "Position", "Package (LPA)", "Joining date"),
                cut ? rows.subList(0, MAX_ROWS) : rows, cut);
    }

    private Table departmentSummary() {
        List<List<Object>> rows = new ArrayList<>();
        for (Object o : em.createQuery("select sp.department, count(sp), sum(case when sp.placementStatus = 'PLACED' then 1 else 0 end) from StudentProfile sp "
                + "where sp.enrollmentStatus = 'VERIFIED' group by sp.department order by sp.department").getResultList()) {
            Object[] r = (Object[]) o;
            long n = ((Number) r[1]).longValue();
            long p = r[2] == null ? 0 : ((Number) r[2]).longValue();
            rows.add(List.of(r[0], n, p, n - p, AnalyticsService.rate(p, n)));
        }
        return new Table("Department-wise placement", List.of("Department", "Verified students", "Placed", "Not placed", "Placement rate (%)"), rows, false);
    }

    private Table companies() {
        Map<Long, Long> jobs = counts("select j.companyId, count(j) from Job j group by j.companyId");
        Map<Long, Long> apps = counts("select j.companyId, count(a) from Application a, Job j where a.jobId = j.id group by j.companyId");
        Map<Long, Long> offers = counts("select j.companyId, count(o) from Offer o, Application a, Job j where o.applicationId = a.id and a.jobId = j.id and o.status <> " + OFFER + "DRAFT group by j.companyId");
        Map<Long, Long> hires = counts("select j.companyId, count(a) from Application a, Job j where a.jobId = j.id and a.status = com.campushire.entity.enums.ApplicationStatus.OFFER_ACCEPTED group by j.companyId");
        List<List<Object>> rows = new ArrayList<>();
        for (Object o : em.createQuery("select c.id, c.name, c.verificationStatus, c.industry, c.website, c.headquarters from Company c order by c.name").setMaxResults(MAX_ROWS + 1).getResultList()) {
            Object[] r = (Object[]) o;
            Long id = (Long) r[0];
            rows.add(List.of(str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5]), jobs.getOrDefault(id, 0L), apps.getOrDefault(id, 0L), offers.getOrDefault(id, 0L), hires.getOrDefault(id, 0L)));
        }
        return cut("Companies", List.of("Company", "Status", "Industry", "Website", "Headquarters", "Jobs", "Applications", "Offers", "Hires"), rows);
    }

    private Table jobs() {
        Query q = em.createQuery("select j.title, c.name, j.status, j.jobType, j.location, j.openings, j.applicationDeadline, "
                + "(select count(a) from Application a where a.jobId = j.id) from Job j, Company c where j.companyId = c.id order by j.createdAt desc");
        return build("Jobs", List.of("Job", "Company", "Status", "Type", "Location", "Openings", "Applications close", "Applications"), q);
    }

    private Table applications() {
        Query q = em.createQuery("select u.fullName, u.email, sp.department, c.name, j.title, a.status, a.appliedAt from Application a, Job j, Company c, StudentProfile sp, User u "
                + "where a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u order by a.appliedAt desc");
        return build("Applications", List.of("Student", "Email", "Department", "Company", "Job", "Status", "Applied"), q);
    }

    private Table offers() {
        Query q = em.createQuery("select u.fullName, c.name, j.title, o.designation, o.packageLpa, o.status, o.validUntil, o.respondedAt from Offer o, Application a, Job j, Company c, StudentProfile sp, User u "
                + "where o.applicationId = a.id and a.jobId = j.id and j.companyId = c.id and a.studentId = sp.id and sp.user = u and o.status <> " + OFFER + "DRAFT order by o.createdAt desc");
        return build("Offers", List.of("Student", "Company", "Job", "Position", "Package (LPA)", "Status", "Respond by", "Answered"), q);
    }

    // ------------------------------------------------------------------ helpers

    private Table build(String title, List<String> headers, Query q) {
        q.setMaxResults(MAX_ROWS + 1);
        List<List<Object>> rows = new ArrayList<>();
        for (Object o : q.getResultList()) {
            rows.add(cells((Object[]) o));
        }
        return cut(title, headers, rows);
    }

    private static Table cut(String title, List<String> headers, List<List<Object>> rows) {
        boolean truncated = rows.size() > MAX_ROWS;
        return new Table(title, headers, truncated ? rows.subList(0, MAX_ROWS) : rows, truncated);
    }

    /** Dates and enums become text people can read; numbers stay numbers so Excel can add them up. */
    private static List<Object> cells(Object[] row) {
        List<Object> out = new ArrayList<>(row.length);
        for (Object v : row) {
            out.add(cell(v));
        }
        return out;
    }

    static Object cell(Object v) {
        if (v == null) return "";
        if (v instanceof Instant t) return STAMP.format(t) + " UTC";
        if (v instanceof Number || v instanceof String) return v;
        if (v instanceof BigDecimal b) return b;
        return v.toString();
    }

    private static Object str(Object v) {
        return v == null ? "" : v.toString();
    }

    private Map<Long, Long> counts(String jpql) {
        Map<Long, Long> m = new HashMap<>();
        for (Object o : em.createQuery(jpql).getResultList()) {
            Object[] r = (Object[]) o;
            m.put((Long) r[0], (Long) r[1]);
        }
        return m;
    }
}
