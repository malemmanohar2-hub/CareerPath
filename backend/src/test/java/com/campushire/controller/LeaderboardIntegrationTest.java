package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.ExamAttempt;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

/** The opt-in leaderboard: privacy, opt in and out, ranking and ties, scopes, periods and roles. Also proves migration V12 applies. */
class LeaderboardIntegrationTest extends AdvancedTestBase {

    private static final String BASE = "/api/students/leaderboard";

    @Autowired JdbcTemplate jdbc;
    @Autowired ExamAttemptRepository attempts;
    @Autowired AuditLogRepository audits;

    /** Every test works in its own college, so nothing else in the database can change a ranking. */
    private final String college = "College " + UUID.randomUUID().toString().substring(0, 8);

    // ---------------------------------------------------------------- helpers

    private Account member(String name, String dept) throws Exception {
        return member(name, dept, college);
    }

    private Account member(String name, String dept, String collegeName) throws Exception {
        Account a = newStudent(name, true);
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setCollegeName(collegeName);
        sp.setDepartment(dept);
        sp.setProfileCompletion(0);
        studentProfiles.saveAndFlush(sp);
        return a;
    }

    private Account joined(String name, String dept) throws Exception {
        Account a = member(name, dept);
        optIn(a, true);
        return a;
    }

    private void optIn(Account a, boolean on) throws Exception {
        send(put(BASE + "/opt-in"), a, Map.of("optIn", on)).andExpect(status().isOk()).andExpect(jsonPath("$.optIn").value(on));
    }

    private long pid(Account a) {
        return studentProfiles.findByUserId(a.userId()).orElseThrow().getId();
    }

    /** A completed mock interview that finished {@code daysAgo} days ago (0 = just now). */
    private void interview(Account a, int score, int daysAgo) {
        jdbc.update("insert into mock_interviews (student_id, kind, mode, status, question_count, questions_json, overall_score, finished_at) "
                + "values (?, 'HR', 'BASIC', 'COMPLETED', 5, '[]', ?, UTC_TIMESTAMP(3) - INTERVAL ? DAY)", pid(a), score, daysAgo);
    }

    /** A submitted employer exam attempt with the given percent, submitted {@code daysAgo} days ago. Uses the real exam flow, then sets the numbers. */
    private void exam(Account s, double percent, boolean passed, int daysAgo) throws Exception {
        Account hr = newRecruiter();
        long job = createJob(hr, "Exam job " + UUID.randomUUID().toString().substring(0, 6), List.of(), List.of(), true);
        long app = apply(s, job);
        move(hr, app, "SHORTLISTED");
        long exam = publishedExam(hr, job, "Quiz");
        send(post("/api/students/exams/" + exam + "/start"), s, Map.of()).andExpect(status().isOk());
        send(post("/api/students/exams/" + exam + "/submit"), s, Map.of()).andExpect(status().isOk());
        ExamAttempt a = attempts.findByExamIdAndStudentId(exam, pid(s)).orElseThrow();
        a.setPercent(BigDecimal.valueOf(percent));
        a.setPassed(passed);
        a.setSubmittedAt(Instant.now().minus(daysAgo, ChronoUnit.DAYS).minus(1, ChronoUnit.MINUTES));
        attempts.saveAndFlush(a);
    }

    private JsonNode board(Account viewer, String query) throws Exception {
        return body(as(get(BASE + query), viewer).andExpect(status().isOk()));
    }

    private static List<String> names(JsonNode view) {
        List<String> out = new ArrayList<>();
        view.get("top").forEach(r -> out.add(r.get("displayName").asText()));
        return out;
    }

    private static List<Integer> ranks(JsonNode view) {
        List<Integer> out = new ArrayList<>();
        view.get("top").forEach(r -> out.add(r.get("rank").asInt()));
        return out;
    }

    private static List<String> keys(Iterator<String> it) {
        List<String> out = new ArrayList<>();
        it.forEachRemaining(out::add);
        return out;
    }

    // ---------------------------------------------------------------- opt in and out

    @Test
    void everyoneIsOptedOutByDefaultAndAbsentFromTheBoardEvenWithPoints() throws Exception {
        Account quiet = member("Quiet Person", DEPT);
        interview(quiet, 90, 0);
        Account other = joined("Other Person", DEPT);

        JsonNode view = board(other, "?period=all");
        assertFalse(names(view).contains("Quiet P."), "someone who never opted in never appears, however many points they have");
        assertEquals(0, view.get("top").size(), "the only opted-in student has no points yet");

        JsonNode mine = board(quiet, "?period=all");
        assertFalse(mine.get("optedIn").asBoolean());
        assertTrue(mine.get("you").isNull());
        assertEquals(0, mine.get("top").size());
        assertFalse(studentProfiles.findByUserId(quiet.userId()).orElseThrow().isLeaderboardOptIn());
        assertNull(studentProfiles.findByUserId(quiet.userId()).orElseThrow().getLeaderboardOptedAt());
    }

    @Test
    void optingInShowsOnlyFirstNameAndLastInitialAndNothingThatIdentifiesThem() throws Exception {
        Account ananya = member("Ananya Iyer", DEPT);
        setPhone(ananya, "Ananya Iyer", "9811122233");
        interview(ananya, 80, 0);
        Account viewer = joined("Vikram Rao", DEPT);
        interview(viewer, 40, 0);
        optIn(ananya, true);

        String raw = as(get(BASE + "?period=week"), viewer).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode view = mapper.readTree(raw);
        assertEquals(List.of("Ananya I.", "Vikram R."), names(view));
        JsonNode first = view.get("top").get(0);
        assertEquals(List.of("rank", "displayName", "department", "points", "badges", "isYou"), keys(first.fieldNames()));
        assertEquals(1, first.get("rank").asInt());
        assertEquals(40, first.get("points").asInt());
        assertEquals(DEPT, first.get("department").asText());
        assertEquals("INTERVIEW_ACE", first.get("badges").get(0).asText());
        assertFalse(first.get("isYou").asBoolean());
        assertTrue(view.get("top").get(1).get("isYou").asBoolean());

        for (Account a : List.of(ananya, viewer)) {
            StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
            assertFalse(raw.contains(a.email()), "no email");
            assertFalse(raw.contains(sp.getRollNumber()), "no roll number");
            assertFalse(raw.contains("9811122233") || raw.contains("9876543210"), "no phone");
            assertFalse(raw.contains("Iyer") || raw.contains("Rao"), "never the full last name");
        }
        assertFalse(raw.contains("Ananya Iyer"));
        assertFalse(raw.toLowerCase().contains("email") || raw.toLowerCase().contains("roll") || raw.toLowerCase().contains("userid")
                || raw.toLowerCase().contains("profileid"));
    }

    @Test
    void optingOutRemovesTheStudentAtOnceAndIsAudited() throws Exception {
        Account a = joined("Ananya Iyer", DEPT);
        interview(a, 80, 0);
        Account b = joined("Vikram Rao", DEPT);
        interview(b, 60, 0);
        assertEquals(List.of("Ananya I.", "Vikram R."), names(board(b, "?period=all")));
        assertNotNull(studentProfiles.findByUserId(a.userId()).orElseThrow().getLeaderboardOptedAt());

        optIn(a, false);
        JsonNode after = board(b, "?period=all");
        assertEquals(List.of("Vikram R."), names(after));
        assertEquals(1, after.get("top").get(0).get("rank").asInt());
        assertEquals(1, after.get("you").get("outOf").asInt());
        JsonNode mine = board(a, "?period=all"); // they can still look
        assertFalse(mine.get("optedIn").asBoolean());
        assertTrue(mine.get("you").isNull());
        assertEquals(List.of("Vikram R."), names(mine));
        assertNull(studentProfiles.findByUserId(a.userId()).orElseThrow().getLeaderboardOptedAt());

        // idempotent: repeating either call changes and audits nothing more
        long optInAudits = audits.findAll().stream().filter(x -> "LEADERBOARD_OPT_IN".equals(x.getAction()) && a.userId().equals(x.getActorId())).count();
        long optOutAudits = audits.findAll().stream().filter(x -> "LEADERBOARD_OPT_OUT".equals(x.getAction()) && a.userId().equals(x.getActorId())).count();
        assertEquals(1, optInAudits);
        assertEquals(1, optOutAudits);
        optIn(a, false);
        optIn(a, true);
        optIn(a, true);
        assertEquals(2, audits.findAll().stream().filter(x -> "LEADERBOARD_OPT_IN".equals(x.getAction()) && a.userId().equals(x.getActorId())).count());
        assertEquals(List.of("Ananya I.", "Vikram R."), names(board(b, "?period=all")));
    }

    // ---------------------------------------------------------------- ranking

    @Test
    void ranksAreByPointsAndTiesShareARank() throws Exception {
        Account a = joined("Asha Rao", DEPT);
        Account b = joined("Bala Rao", DEPT);
        Account c = joined("Chitra Rao", DEPT);
        Account d = joined("Dev Rao", DEPT);
        Account zero = joined("Zero Rao", DEPT);
        interview(a, 80, 0);   // 40
        interview(b, 80, 1);   // 40 (tie with Asha)
        interview(c, 60, 0);   // 30
        interview(d, 20, 0);   // below the minimum: earns nothing
        // zero has no sessions at all

        JsonNode view = board(c, "?period=all");
        assertEquals(List.of("Asha R.", "Bala R.", "Chitra R."), names(view));
        assertEquals(List.of(1, 1, 3), ranks(view));
        assertEquals(List.of(40, 40, 30), view.get("top").findValuesAsText("points").stream().map(Integer::parseInt).toList());
        JsonNode you = view.get("you");
        assertEquals(3, you.get("rank").asInt());
        assertEquals(30, you.get("points").asInt());
        assertEquals(3, you.get("outOf").asInt());
        assertEquals(30, you.get("breakdown").get("interviews").asInt());
        assertEquals(0, you.get("breakdown").get("exams").asInt());
        assertEquals(0, you.get("breakdown").get("profile").asInt());
        assertTrue(view.get("top").get(2).get("isYou").asBoolean());

        // joined but nothing to show yet: a null rank, zero points
        JsonNode nobody = board(zero, "?period=all");
        assertTrue(nobody.get("optedIn").asBoolean());
        assertTrue(nobody.get("you").get("rank").isNull());
        assertEquals(0, nobody.get("you").get("points").asInt());
        assertEquals(3, nobody.get("you").get("outOf").asInt());
        assertFalse(names(nobody).contains("Zero R."));
        assertFalse(names(nobody).contains("Dev R."));
    }

    @Test
    void onlyTheTopTenAreListedAndYouStillSeeYourOwnRank() throws Exception {
        List<Account> people = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            Account a = joined("Student" + (char) ('A' + i) + " Kumar", DEPT);
            interview(a, 96 - i * 4, 0); // 96, 92 ... 52 -> 48, 46 ... 26 points: all distinct
            people.add(a);
        }
        Account last = people.get(11);
        JsonNode view = board(last, "?period=all");
        assertEquals(10, view.get("top").size());
        assertEquals(List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), ranks(view));
        assertEquals("StudentA K.", view.get("top").get(0).get("displayName").asText());
        assertEquals(12, view.get("you").get("rank").asInt());
        assertEquals(12, view.get("you").get("outOf").asInt());
        for (JsonNode r : view.get("top")) {
            assertFalse(r.get("isYou").asBoolean());
        }
    }

    @Test
    void anAbusiveRepeaterIsCappedAtTheirBestFiveSessions() throws Exception {
        Account a = joined("Repeat Rao", DEPT);
        for (int i = 0; i < 30; i++) {
            interview(a, 40, 0);
        }
        interview(a, 90, 0);
        // best five: 90, 40, 40, 40, 40 -> 45 + 4 x 20
        assertEquals(125, board(a, "?period=all").get("you").get("points").asInt());
    }

    @Test
    void anInterviewStillInProgressOrWithoutAScoreEarnsNothing() throws Exception {
        Account a = joined("Slow Rao", DEPT);
        jdbc.update("insert into mock_interviews (student_id, kind, mode, status, question_count, questions_json, overall_score) "
                + "values (?, 'HR', 'BASIC', 'IN_PROGRESS', 5, '[]', 90)", pid(a));
        assertEquals(0, board(a, "?period=all").get("you").get("points").asInt());
    }

    // ---------------------------------------------------------------- scope and period

    @Test
    void departmentScopeKeepsDepartmentsApartAndCollegesAreNeverMixed() throws Exception {
        Account it1 = joined("Ira Mehta", "Information Technology");
        Account it2 = joined("Ivan Nair", "Information Technology");
        Account cs = joined("Cara Shah", "Computer Science");
        Account elsewhere = member("Eve Rao", "Information Technology", "Another " + college);
        optIn(elsewhere, true);
        interview(it1, 60, 0);   // 30
        interview(it2, 40, 0);   // 20
        interview(cs, 100, 0);   // 50
        interview(elsewhere, 100, 0);

        JsonNode wholeCollege = board(it1, "?scope=college&period=all");
        assertEquals("college", wholeCollege.get("scope").asText());
        assertEquals(List.of("Cara S.", "Ira M.", "Ivan N."), names(wholeCollege));
        assertEquals(2, wholeCollege.get("you").get("rank").asInt());

        JsonNode dept = board(it1, "?scope=department&period=all");
        assertEquals("department", dept.get("scope").asText());
        assertEquals(List.of("Ira M.", "Ivan N."), names(dept));
        assertEquals(1, dept.get("you").get("rank").asInt());
        assertEquals(2, dept.get("you").get("outOf").asInt());

        assertEquals(List.of("Cara S."), names(board(cs, "?scope=department&period=all")));
        assertEquals(List.of("Eve R."), names(board(elsewhere, "?scope=college&period=all")));
        assertEquals(List.of("Eve R."), names(board(elsewhere, "?scope=department&period=all")));
    }

    @Test
    void theWeekBoardOnlyCountsTheLastSevenDaysAndLeavesOutProfilePoints() throws Exception {
        Account a = joined("Asha Rao", DEPT);
        Account b = joined("Bala Rao", DEPT);
        interview(a, 80, 2);    // this week: 40
        interview(a, 100, 10);  // older: counts in "all" only
        interview(b, 100, 10);  // nothing this week
        StudentProfile sp = studentProfiles.findByUserId(b.userId()).orElseThrow();
        sp.setProfileCompletion(100);
        studentProfiles.saveAndFlush(sp);

        JsonNode week = board(a, "?period=week");
        assertEquals("week", week.get("period").asText());
        assertEquals(List.of("Asha R."), names(week));
        assertEquals(40, week.get("you").get("points").asInt());

        JsonNode all = board(a, "?period=all");
        assertEquals(List.of("Asha R.", "Bala R."), names(all));
        assertEquals(90, all.get("top").get(0).get("points").asInt()); // 40 + 50
        assertEquals(70, all.get("top").get(1).get("points").asInt()); // 50 + 20 for a complete profile
        assertEquals("PROFILE_STAR", all.get("top").get(1).get("badges").get(1).asText());
        assertEquals(20, board(b, "?period=all").get("you").get("breakdown").get("profile").asInt());
        assertEquals(0, board(b, "?period=week").get("you").get("breakdown").get("profile").asInt());
    }

    @Test
    void defaultsAreCollegeAndWeek() throws Exception {
        Account a = joined("Asha Rao", DEPT);
        interview(a, 80, 0);
        JsonNode view = board(a, "");
        assertEquals("college", view.get("scope").asText());
        assertEquals("week", view.get("period").asText());
        assertEquals(List.of("Asha R."), names(view));
        assertNotNull(view.get("generatedAt").asText());
        assertEquals("college", board(a, "?scope=COLLEGE&period=ALL").get("scope").asText()); // case does not matter
    }

    @Test
    void employerExamResultsCountWithAPassBonusAndTheWeekFilterApplies() throws Exception {
        Account a = joined("Asha Rao", DEPT);
        addResume(a, "Java developer");
        exam(a, 80, true, 1);    // 32 + 10 = 42, this week
        exam(a, 50, false, 20);  // 20, older
        JsonNode week = board(a, "?period=week");
        assertEquals(42, week.get("you").get("points").asInt());
        assertEquals(42, week.get("you").get("breakdown").get("exams").asInt());
        assertEquals("EXAM_ACE", week.get("top").get(0).get("badges").get(0).asText());
        assertEquals(62, board(a, "?period=all").get("you").get("points").asInt());
    }

    // ---------------------------------------------------------------- who may appear

    @Test
    void unverifiedAndSuspendedStudentsNeverAppearEvenWhenOptedIn() throws Exception {
        Account ok = joined("Okay Rao", DEPT);
        Account unverified = joined("Unver Rao", DEPT);
        Account suspended = joined("Susp Rao", DEPT);
        for (Account a : List.of(ok, unverified, suspended)) {
            interview(a, 80, 0);
        }
        StudentProfile u = studentProfiles.findByUserId(unverified.userId()).orElseThrow();
        u.setEnrollmentStatus("UNVERIFIED");
        User s = users.findById(suspended.userId()).orElseThrow();
        s.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(s);
        studentProfiles.saveAndFlush(u);

        JsonNode view = board(ok, "?period=all");
        assertEquals(List.of("Okay R."), names(view));
        assertEquals(1, view.get("you").get("outOf").asInt());
        JsonNode own = board(unverified, "?period=all");
        assertTrue(own.get("optedIn").asBoolean());
        assertTrue(own.get("you").get("rank").isNull());
    }

    // ---------------------------------------------------------------- access and validation

    @Test
    void onlyStudentsMayUseTheLeaderboard() throws Exception {
        Account hr = newRecruiter();
        Account admin = newAdmin();
        as(get(BASE), hr).andExpect(status().isForbidden());
        as(get(BASE), admin).andExpect(status().isForbidden());
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized());
        send(put(BASE + "/opt-in"), hr, Map.of("optIn", true)).andExpect(status().isForbidden());
        send(put(BASE + "/opt-in"), admin, Map.of("optIn", true)).andExpect(status().isForbidden());
        // a student without the CSRF header is refused
        Account s = member("Asha Rao", DEPT);
        mvc.perform(put(BASE + "/opt-in").cookie(s.cookie()).contentType(MediaType.APPLICATION_JSON).content("{\"optIn\":true}")).andExpect(status().isForbidden());
        assertFalse(studentProfiles.findByUserId(s.userId()).orElseThrow().isLeaderboardOptIn());
    }

    @Test
    void scopePeriodAndTheOptInBodyAreValidated() throws Exception {
        Account s = member("Asha Rao", DEPT);
        as(get(BASE + "?scope=world"), s).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("scope"));
        as(get(BASE + "?period=month"), s).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("period"));
        as(get(BASE + "?scope=&period="), s).andExpect(status().isOk());
        send(put(BASE + "/opt-in"), s, Map.of()).andExpect(status().isBadRequest());
        send(put(BASE + "/opt-in"), s, Map.of("optIn", "maybe")).andExpect(status().isBadRequest());
        assertFalse(studentProfiles.findByUserId(s.userId()).orElseThrow().isLeaderboardOptIn());
    }
}
