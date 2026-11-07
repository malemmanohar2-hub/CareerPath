package com.campushire.service;

import com.campushire.dto.Phase9Dtos.AdminAnalytics;
import com.campushire.dto.Phase9Dtos.CompanyStat;
import com.campushire.dto.Phase9Dtos.Count;
import com.campushire.dto.Phase9Dtos.DepartmentStat;
import com.campushire.dto.Phase9Dtos.FunnelStep;
import com.campushire.dto.Phase9Dtos.JobFunnelRow;
import com.campushire.dto.Phase9Dtos.MonthPoint;
import com.campushire.dto.Phase9Dtos.PackageStats;
import com.campushire.dto.Phase9Dtos.RecruiterAnalytics;
import com.campushire.entity.enums.ApplicationStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Numbers for the placement office (whole institution) and for a company (its own hiring funnel). Every figure is one aggregate query. */
@Service
@RequiredArgsConstructor
public class AnalyticsService {

    private static final String OFFER = "com.campushire.entity.enums.OfferStatus.";
    private static final String APP = "com.campushire.entity.enums.ApplicationStatus.";
    private static final List<String> LIVE_INTERVIEW = List.of("SCHEDULED", "RESCHEDULED", "RESCHEDULE_REQUESTED");

    private final EntityManager em;
    private final RecruiterService recruiterService;

    // ================================================================== placement office

    @Transactional(readOnly = true)
    public AdminAnalytics admin() {
        long students = count("select count(sp) from StudentProfile sp");
        long verified = count("select count(sp) from StudentProfile sp where sp.enrollmentStatus = 'VERIFIED'");
        long placed = count("select count(sp) from StudentProfile sp where sp.placementStatus = 'PLACED'");
        long offersAccepted = count("select count(o) from Offer o where o.status = " + OFFER + "ACCEPTED");
        Instant now = Instant.now();

        // department table: verified students and how many are placed
        List<DepartmentStat> byDepartment = new ArrayList<>();
        for (Object[] r : rows("select sp.department, count(sp), sum(case when sp.placementStatus = 'PLACED' then 1 else 0 end) "
                + "from StudentProfile sp where sp.enrollmentStatus = 'VERIFIED' group by sp.department order by count(sp) desc")) {
            long n = ((Number) r[1]).longValue();
            long p = r[2] == null ? 0 : ((Number) r[2]).longValue();
            byDepartment.add(new DepartmentStat((String) r[0], n, p, rate(p, n)));
        }

        return new AdminAnalytics(students, verified, placed, rate(placed, verified),
                count("select count(c) from Company c where c.verificationStatus = com.campushire.entity.enums.CompanyStatus.APPROVED"),
                count("select count(j) from Job j where j.status = com.campushire.entity.enums.JobStatus.PUBLISHED"),
                count("select count(a) from Application a"),
                count("select count(o) from Offer o where o.status <> " + OFFER + "DRAFT"),
                offersAccepted,
                count("select count(i) from Interview i where i.scheduledStart >= :now and i.status in (" + interviewList() + ")", "now", now),
                packages(listOf("select o.packageLpa from Offer o where o.status = " + OFFER + "ACCEPTED")),
                byDepartment, byCompany(), applicationsByStatus("select a.status, count(a) from Application a group by a.status"),
                offersByStatus("select o.status, count(o) from Offer o where o.status <> " + OFFER + "DRAFT group by o.status"),
                trend(), topSkills());
    }

    private List<CompanyStat> byCompany() {
        Map<Long, long[]> acc = new HashMap<>(); // jobs, applications, offers, hires
        Map<Long, BigDecimal> avg = new HashMap<>();
        for (Object[] r : rows("select j.companyId, count(j) from Job j group by j.companyId")) {
            acc.computeIfAbsent((Long) r[0], k -> new long[4])[0] = (Long) r[1];
        }
        for (Object[] r : rows("select j.companyId, count(a) from Application a, Job j where a.jobId = j.id group by j.companyId")) {
            acc.computeIfAbsent((Long) r[0], k -> new long[4])[1] = (Long) r[1];
        }
        for (Object[] r : rows("select j.companyId, count(o), sum(case when o.status = " + OFFER + "ACCEPTED then 1 else 0 end), "
                + "avg(case when o.status = " + OFFER + "ACCEPTED then o.packageLpa else null end) "
                + "from Offer o, Application a, Job j where o.applicationId = a.id and a.jobId = j.id and o.status <> " + OFFER + "DRAFT group by j.companyId")) {
            long[] v = acc.computeIfAbsent((Long) r[0], k -> new long[4]);
            v[2] = (Long) r[1];
            v[3] = r[2] == null ? 0 : ((Number) r[2]).longValue();
            if (r[3] != null) {
                avg.put((Long) r[0], BigDecimal.valueOf(((Number) r[3]).doubleValue()).setScale(2, RoundingMode.HALF_UP));
            }
        }
        List<CompanyStat> out = new ArrayList<>();
        for (Object[] r : rows("select c.id, c.name from Company c where c.verificationStatus = com.campushire.entity.enums.CompanyStatus.APPROVED")) {
            long[] v = acc.getOrDefault((Long) r[0], new long[4]);
            out.add(new CompanyStat((String) r[1], v[0], v[1], v[2], v[3], avg.getOrDefault((Long) r[0], BigDecimal.ZERO)));
        }
        out.sort(Comparator.comparingLong(CompanyStat::hires).thenComparingLong(CompanyStat::offers).thenComparingLong(CompanyStat::applications).reversed());
        return out.size() > 10 ? out.subList(0, 10) : out;
    }

    private List<MonthPoint> trend() {
        YearMonth thisMonth = YearMonth.now(ZoneOffset.UTC);
        Instant since = thisMonth.minusMonths(5).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Map<String, Long> apps = monthly("select year(a.appliedAt), month(a.appliedAt), count(a) from Application a where a.appliedAt >= :since "
                + "group by year(a.appliedAt), month(a.appliedAt)", since);
        Map<String, Long> placements = monthly("select year(o.respondedAt), month(o.respondedAt), count(o) from Offer o where o.status = " + OFFER
                + "ACCEPTED and o.respondedAt >= :since group by year(o.respondedAt), month(o.respondedAt)", since);
        List<MonthPoint> out = new ArrayList<>();
        for (int i = 5; i >= 0; i--) {
            String key = thisMonth.minusMonths(i).toString();
            out.add(new MonthPoint(key, apps.getOrDefault(key, 0L), placements.getOrDefault(key, 0L)));
        }
        return out;
    }

    private Map<String, Long> monthly(String jpql, Instant since) {
        Map<String, Long> m = new HashMap<>();
        for (Object[] r : em.createQuery(jpql, Object[].class).setParameter("since", since).getResultList()) {
            m.put(YearMonth.of(((Number) r[0]).intValue(), ((Number) r[1]).intValue()).toString(), ((Number) r[2]).longValue());
        }
        return m;
    }

    private List<Count> topSkills() {
        List<Count> out = new ArrayList<>();
        Query q = em.createQuery("select s.name, count(js) from JobSkill js, Skill s, Job j where js.id.skillId = s.id and js.id.jobId = j.id "
                + "and j.status = com.campushire.entity.enums.JobStatus.PUBLISHED and js.required = true group by s.name order by count(js) desc, s.name");
        q.setMaxResults(10);
        for (Object r : q.getResultList()) {
            Object[] row = (Object[]) r;
            out.add(new Count((String) row[0], ((Number) row[1]).longValue()));
        }
        return out;
    }

    // ================================================================== a company

    @Transactional(readOnly = true)
    public RecruiterAnalytics recruiter(Long userId) {
        Long cid = recruiterService.requireRecruiter(userId).getCompany().getId();
        Instant now = Instant.now();
        String from = " from Application a, Job j where a.jobId = j.id and j.companyId = :c";
        long apps = count("select count(a)" + from, "c", cid);
        long shortlisted = ever(cid, "'SHORTLISTED'");
        long interviewed = ever(cid, "'ASSESSMENT','TECHNICAL_INTERVIEW','HR_INTERVIEW'");
        long selected = ever(cid, "'SELECTED'");
        long hires = count("select count(a)" + from + " and a.status = " + APP + "OFFER_ACCEPTED", "c", cid);

        String offerFrom = " from Offer o, Application a, Job j where o.applicationId = a.id and a.jobId = j.id and j.companyId = :c";
        long accepted = count("select count(o)" + offerFrom + " and o.status = " + OFFER + "ACCEPTED", "c", cid);
        long declined = count("select count(o)" + offerFrom + " and o.status = " + OFFER + "DECLINED", "c", cid);
        long offersOpen = count("select count(o)" + offerFrom + " and o.status = " + OFFER + "PUBLISHED", "c", cid);
        String interviewFrom = " from Interview i, Application a, Job j where i.applicationId = a.id and a.jobId = j.id and j.companyId = :c";

        List<Count> offerCounts = new ArrayList<>();
        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (String s : List.of("DRAFT", "PUBLISHED", "ACCEPTED", "DECLINED", "WITHDRAWN", "EXPIRED")) {
            byStatus.put(s, 0L);
        }
        for (Object[] r : em.createQuery("select o.status, count(o)" + offerFrom + " group by o.status", Object[].class).setParameter("c", cid).getResultList()) {
            byStatus.put(r[0].toString(), (Long) r[1]);
        }
        byStatus.forEach((k, v) -> offerCounts.add(new Count(k, v)));

        return new RecruiterAnalytics(apps, shortlisted,
                count("select count(i)" + interviewFrom + " and i.scheduledStart >= :now and i.status in (" + interviewList() + ")", "c", cid, "now", now),
                count("select count(i)" + interviewFrom + " and i.status = com.campushire.entity.enums.InterviewStatus.COMPLETED", "c", cid),
                offersOpen, accepted, hires, rate(shortlisted, apps), rate(accepted, accepted + declined),
                packages(em.createQuery("select o.packageLpa" + offerFrom + " and o.status = " + OFFER + "ACCEPTED", BigDecimal.class).setParameter("c", cid).getResultList()),
                List.of(new FunnelStep("Applied", apps), new FunnelStep("Shortlisted", shortlisted), new FunnelStep("Interviewed", interviewed),
                        new FunnelStep("Selected", selected), new FunnelStep("Joined", hires)),
                byJob(cid), offerCounts, weekly(cid));
    }

    /** Distinct applications of the company that ever reached one of the given stages (read from the status history). */
    private long ever(Long companyId, String statuses) {
        return count("select count(distinct h.applicationId) from ApplicationHistory h, Application a, Job j where h.applicationId = a.id "
                + "and a.jobId = j.id and j.companyId = :c and h.toStatus in (" + statuses + ")", "c", companyId);
    }

    private List<JobFunnelRow> byJob(Long cid) {
        Map<Long, long[]> acc = new HashMap<>(); // applications, shortlisted, selected, hires
        for (Object[] r : rows("select a.jobId, count(a), sum(case when a.status = " + APP + "OFFER_ACCEPTED then 1 else 0 end) from Application a, Job j "
                + "where a.jobId = j.id and j.companyId = :c group by a.jobId", "c", cid)) {
            long[] v = acc.computeIfAbsent((Long) r[0], k -> new long[4]);
            v[0] = (Long) r[1];
            v[3] = r[2] == null ? 0 : ((Number) r[2]).longValue();
        }
        for (String stage : List.of("SHORTLISTED", "SELECTED")) {
            for (Object[] r : rows("select a.jobId, count(distinct h.applicationId) from ApplicationHistory h, Application a, Job j where h.applicationId = a.id "
                    + "and a.jobId = j.id and j.companyId = :c and h.toStatus = '" + stage + "' group by a.jobId", "c", cid)) {
                acc.computeIfAbsent((Long) r[0], k -> new long[4])["SHORTLISTED".equals(stage) ? 1 : 2] = (Long) r[1];
            }
        }
        List<JobFunnelRow> out = new ArrayList<>();
        for (Object[] r : rows("select j.id, j.title, j.status from Job j where j.companyId = :c order by j.createdAt desc", "c", cid)) {
            long[] v = acc.getOrDefault((Long) r[0], new long[4]);
            out.add(new JobFunnelRow((Long) r[0], (String) r[1], r[2].toString(), v[0], v[1], v[2], v[3]));
        }
        return out;
    }

    /** Applications per week for the last eight weeks (weeks start on Monday). */
    private List<Count> weekly(Long cid) {
        LocalDate thisMonday = LocalDate.now(ZoneOffset.UTC).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate first = thisMonday.minusWeeks(7);
        Instant since = first.atStartOfDay().toInstant(ZoneOffset.UTC);
        Map<LocalDate, Long> buckets = new LinkedHashMap<>();
        for (int i = 0; i < 8; i++) {
            buckets.put(first.plusWeeks(i), 0L);
        }
        List<Instant> times = em.createQuery("select a.appliedAt from Application a, Job j where a.jobId = j.id and j.companyId = :c and a.appliedAt >= :since", Instant.class)
                .setParameter("c", cid).setParameter("since", since).getResultList();
        for (Instant t : times) {
            LocalDate monday = t.atZone(ZoneOffset.UTC).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            buckets.computeIfPresent(monday, (k, v) -> v + 1);
        }
        List<Count> out = new ArrayList<>();
        buckets.forEach((k, v) -> out.add(new Count(k.toString(), v)));
        return out;
    }

    // ================================================================== helpers

    static double rate(long part, long whole) {
        return whole <= 0 ? 0 : BigDecimal.valueOf(100.0 * part / whole).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    /** Count, average, median, highest and lowest of the given packages (LPA). All zero when there are none. */
    static PackageStats packages(List<BigDecimal> values) {
        if (values.isEmpty()) {
            return new PackageStats(0, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
        }
        List<BigDecimal> sorted = values.stream().sorted().toList();
        BigDecimal sum = sorted.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        int n = sorted.size();
        BigDecimal median = n % 2 == 1 ? sorted.get(n / 2) : sorted.get(n / 2 - 1).add(sorted.get(n / 2)).divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP);
        return new PackageStats(n, sum.divide(BigDecimal.valueOf(n), 2, RoundingMode.HALF_UP), median.setScale(2, RoundingMode.HALF_UP),
                sorted.get(n - 1).setScale(2, RoundingMode.HALF_UP), sorted.get(0).setScale(2, RoundingMode.HALF_UP));
    }

    private List<Count> applicationsByStatus(String jpql) {
        Map<String, Long> m = new LinkedHashMap<>();
        for (ApplicationStatus s : ApplicationStatus.values()) {
            m.put(s.name(), 0L);
        }
        for (Object[] r : rows(jpql)) {
            m.put(r[0].toString(), (Long) r[1]);
        }
        List<Count> out = new ArrayList<>();
        m.forEach((k, v) -> out.add(new Count(k, v)));
        return out;
    }

    private List<Count> offersByStatus(String jpql) {
        Map<String, Long> m = new LinkedHashMap<>();
        for (String s : List.of("PUBLISHED", "ACCEPTED", "DECLINED", "WITHDRAWN", "EXPIRED")) {
            m.put(s, 0L);
        }
        for (Object[] r : rows(jpql)) {
            m.put(r[0].toString(), (Long) r[1]);
        }
        List<Count> out = new ArrayList<>();
        m.forEach((k, v) -> out.add(new Count(k, v)));
        return out;
    }

    private static String interviewList() {
        StringBuilder sb = new StringBuilder();
        for (String s : LIVE_INTERVIEW) {
            if (sb.length() > 0) {
                sb.append(", ");
            }
            sb.append("com.campushire.entity.enums.InterviewStatus.").append(s);
        }
        return sb.toString();
    }

    private long count(String jpql, Object... params) {
        Query q = em.createQuery(jpql);
        bind(q, params);
        Object r = q.getSingleResult();
        return r == null ? 0 : ((Number) r).longValue();
    }

    private List<Object[]> rows(String jpql, Object... params) {
        Query q = em.createQuery(jpql);
        bind(q, params);
        List<?> raw = q.getResultList();
        List<Object[]> out = new ArrayList<>();
        for (Object o : raw) {
            out.add(o instanceof Object[] a ? a : new Object[] {o});
        }
        return out;
    }

    private List<BigDecimal> listOf(String jpql) {
        return em.createQuery(jpql, BigDecimal.class).getResultList();
    }

    private static void bind(Query q, Object[] params) {
        for (int i = 0; i + 1 < params.length; i += 2) {
            q.setParameter((String) params[i], params[i + 1]);
        }
    }

    /** Used by tests and callers that want "now" frozen. */
    static long daysBetween(Instant a, Instant b) {
        return ChronoUnit.DAYS.between(a, b);
    }
}
