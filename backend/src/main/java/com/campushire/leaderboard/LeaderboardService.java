package com.campushire.leaderboard;

import com.campushire.dto.LeaderboardDtos.Breakdown;
import com.campushire.dto.LeaderboardDtos.LeaderboardView;
import com.campushire.dto.LeaderboardDtos.OptInView;
import com.campushire.dto.LeaderboardDtos.Row;
import com.campushire.dto.LeaderboardDtos.You;
import com.campushire.entity.MockInterview;
import com.campushire.entity.StudentProfile;
import com.campushire.exception.ApiException;
import com.campushire.leaderboard.LeaderboardPoints.ExamResult;
import com.campushire.leaderboard.LeaderboardPoints.Inputs;
import com.campushire.leaderboard.LeaderboardPoints.Result;
import com.campushire.service.AuditService;
import com.campushire.service.ProfileService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The opt-in leaderboard. Only students who switched it on (and are verified and active) are ever read into the result, and only
 * their first name, last initial, department, points and badges leave the server. Nothing is cached: opting out takes effect on the
 * very next request. Points come from {@link LeaderboardPoints}.
 */
@Service
@RequiredArgsConstructor
public class LeaderboardService {

    public static final int TOP_SIZE = 10;
    private static final Duration WEEK = Duration.ofDays(7);
    private static final String OPTED_IN = "(select o.id from StudentProfile o where o.leaderboardOptIn = true)";

    private final EntityManager em;
    private final ProfileService profileService;
    private final AuditService audit;

    /** One student on the board, with what the points are made of. */
    private record Entrant(Long profileId, String displayName, String department, Result result) {}

    @Transactional(readOnly = true)
    public LeaderboardView view(Long userId, String scopeRaw, String periodRaw) {
        String scope = scopeRaw == null || scopeRaw.isBlank() ? "college" : scopeRaw.trim().toLowerCase(Locale.ROOT);
        String period = periodRaw == null || periodRaw.isBlank() ? "week" : periodRaw.trim().toLowerCase(Locale.ROOT);
        if (!scope.equals("college") && !scope.equals("department")) {
            throw ApiException.badRequest("scope must be college or department.", "scope");
        }
        if (!period.equals("week") && !period.equals("all")) {
            throw ApiException.badRequest("period must be week or all.", "period");
        }
        StudentProfile me = profileService.requireStudent(userId);
        Instant now = Instant.now();
        Instant since = period.equals("week") ? now.minus(WEEK) : null;

        List<Entrant> ranked = entrants(me, scope.equals("department"), since).stream()
                .filter(e -> e.result().total() > 0)
                .sorted(Comparator.comparingInt((Entrant e) -> e.result().total()).reversed()
                        .thenComparing(Entrant::displayName, String.CASE_INSENSITIVE_ORDER).thenComparing(Entrant::profileId))
                .toList();
        int[] ranks = LeaderboardPoints.ranks(ranked.stream().map(e -> e.result().total()).toList());

        List<Row> top = new ArrayList<>();
        for (int i = 0; i < Math.min(TOP_SIZE, ranked.size()); i++) {
            Entrant e = ranked.get(i);
            top.add(new Row(ranks[i], e.displayName(), e.department(), e.result().total(), e.result().badges(), e.profileId().equals(me.getId())));
        }
        You you = null;
        if (me.isLeaderboardOptIn()) {
            int at = -1;
            for (int i = 0; i < ranked.size(); i++) {
                if (ranked.get(i).profileId().equals(me.getId())) { at = i; break; }
            }
            Result r = at >= 0 ? ranked.get(at).result() : new Result(0, 0, 0, 0, List.of());
            you = new You(at >= 0 ? ranks[at] : null, r.total(), ranked.size(), new Breakdown(r.interviews(), r.exams(), r.profile()));
        }
        return new LeaderboardView(scope, period, me.isLeaderboardOptIn(), you, top, now);
    }

    @Transactional
    public OptInView setOptIn(Long userId, boolean optIn) {
        StudentProfile sp = profileService.requireStudent(userId);
        if (sp.isLeaderboardOptIn() != optIn) {
            sp.setLeaderboardOptIn(optIn);
            sp.setLeaderboardOptedAt(optIn ? Instant.now() : null);
            audit.log(userId, optIn ? "LEADERBOARD_OPT_IN" : "LEADERBOARD_OPT_OUT", "STUDENT", sp.getId(), null);
        }
        return new OptInView(optIn);
    }

    // ------------------------------------------------------------------ data (three queries, all limited to opted-in students)

    private List<Entrant> entrants(StudentProfile me, boolean departmentOnly, Instant since) {
        StringBuilder jpql = new StringBuilder("select sp.id, u.fullName, sp.department, sp.profileCompletion from StudentProfile sp, User u "
                + "where sp.user = u and sp.leaderboardOptIn = true and sp.enrollmentStatus = 'VERIFIED' "
                + "and u.status = com.campushire.entity.enums.UserStatus.ACTIVE and lower(sp.collegeName) = :college");
        if (departmentOnly) jpql.append(" and lower(sp.department) = :dept");
        TypedQuery<Object[]> q = em.createQuery(jpql.toString(), Object[].class)
                .setParameter("college", me.getCollegeName().toLowerCase(Locale.ROOT));
        if (departmentOnly) q.setParameter("dept", me.getDepartment().toLowerCase(Locale.ROOT));
        List<Object[]> people = q.getResultList();
        if (people.isEmpty()) {
            return List.of();
        }

        Map<Long, List<Integer>> interviews = new HashMap<>();
        TypedQuery<Object[]> iq = em.createQuery("select mi.studentId, mi.overallScore from MockInterview mi where mi.status = :done "
                + "and mi.overallScore >= :min and mi.studentId in " + OPTED_IN + (since == null ? "" : " and mi.finishedAt >= :since"), Object[].class)
                .setParameter("done", MockInterview.COMPLETED).setParameter("min", LeaderboardPoints.MIN_INTERVIEW_SCORE);
        if (since != null) iq.setParameter("since", since);
        for (Object[] r : iq.getResultList()) {
            interviews.computeIfAbsent((Long) r[0], k -> new ArrayList<>()).add((Integer) r[1]);
        }

        Map<Long, List<ExamResult>> exams = new HashMap<>();
        TypedQuery<Object[]> eq = em.createQuery("select a.studentId, a.percent, a.passed from ExamAttempt a where a.status = "
                + "com.campushire.entity.enums.AttemptStatus.SUBMITTED and a.percent is not null and a.studentId in " + OPTED_IN
                + (since == null ? "" : " and a.submittedAt >= :since"), Object[].class);
        if (since != null) eq.setParameter("since", since);
        for (Object[] r : eq.getResultList()) {
            exams.computeIfAbsent((Long) r[0], k -> new ArrayList<>())
                    .add(new ExamResult(((Number) r[1]).doubleValue(), Boolean.TRUE.equals(r[2])));
        }

        List<Entrant> out = new ArrayList<>();
        for (Object[] p : people) {
            Long id = (Long) p[0];
            Result result = LeaderboardPoints.compute(new Inputs(interviews.getOrDefault(id, List.of()), exams.getOrDefault(id, List.of()),
                    p[3] == null ? 0 : ((Number) p[3]).intValue(), since == null));
            out.add(new Entrant(id, DisplayName.of((String) p[1]), (String) p[2], result));
        }
        return out;
    }
}
