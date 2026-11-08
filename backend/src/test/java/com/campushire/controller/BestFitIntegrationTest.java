package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.AuditLogRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Best-fit candidates for a job: ranking, privacy, visibility rules, company isolation, flags and audit. Contract: docs/API_BEST_FIT_LEADERBOARD.md. */
class BestFitIntegrationTest extends AdvancedTestBase {

    @Autowired AuditLogRepository audits;

    private static String url(long jobId, String query) {
        return "/api/recruiters/jobs/" + jobId + "/best-fit" + query;
    }

    private String tag() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    /** A student, with a CGPA of our choosing. Names carry a tag so the test can pick its own students out of whatever else is in the database. */
    private Account student(String name, String cgpa, boolean verified, String... skills) throws Exception {
        Account a = newStudent(name, verified, skills);
        StudentProfile sp = studentProfiles.findByUserId(a.userId()).orElseThrow();
        sp.setCgpa(new BigDecimal(cgpa));
        studentProfiles.saveAndFlush(sp);
        return a;
    }

    private long profileId(Account a) {
        return studentProfiles.findByUserId(a.userId()).orElseThrow().getId();
    }

    /** The returned rows whose name ends with the tag, in the order the API returned them. */
    private List<JsonNode> mine(JsonNode result, String tag) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode i : result.get("items")) {
            if (i.get("name").asText().endsWith(tag)) {
                out.add(i);
            }
        }
        return out;
    }

    private static List<String> names(List<JsonNode> rows, String tag) {
        return rows.stream().map(r -> r.get("name").asText().replace(" " + tag, "")).toList();
    }

    private JsonNode fetch(Account hr, long job, String query) throws Exception {
        return body(as(get(url(job, query)), hr).andExpect(status().isOk()));
    }

    // ---------------------------------------------------------------- ranking

    @Test
    void studentsAreRankedByScoreThenCgpaThenName() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java", "SQL"), List.of("Docker"), true);
        student("Full " + t, "8.0", true, "Java", "SQL", "Docker");
        student("Tie Beta " + t, "9.0", true, "Java", "SQL");
        student("Tie Alpha " + t, "9.0", true, "Java", "SQL");
        student("Tie Better " + t, "9.5", true, "Java", "SQL");
        student("Half " + t, "9.9", true, "Java");
        student("Nothing " + t, "9.9", true, "Python");

        JsonNode result = fetch(hr, job, "?limit=50");
        assertEquals(job, result.get("jobId").asLong());
        assertEquals("Backend Engineer", result.get("jobTitle").asText());
        assertFalse(result.get("generatedAt").asText().isBlank());
        assertTrue(result.get("scanned").asInt() >= 6);

        List<JsonNode> rows = mine(result, t);
        assertEquals(List.of("Full", "Tie Better", "Tie Alpha", "Tie Beta", "Half", "Nothing"), names(rows, t));

        JsonNode full = rows.get(0);
        assertEquals(100, full.get("score").asInt());
        assertEquals("STRONG", full.get("verdict").asText());
        assertTrue(full.get("eligible").asBoolean());
        assertEquals(List.of("Java", "SQL", "Docker"), strings(full.get("matchedSkills")));
        assertTrue(full.get("missingSkills").isEmpty());
        assertEquals(8.0, full.get("cgpa").asDouble(), 0.001);
        assertEquals(DEPT, full.get("department").asText());
        assertEquals(2026, full.get("graduationYear").asInt());

        JsonNode tie = rows.get(1);
        assertEquals(80, tie.get("score").asInt()); // 70 (both required) + 0 (no preferred) + 10 (eligible), out of 100
        assertEquals(List.of("Docker"), strings(tie.get("missingSkills")));
        assertEquals("STRONG", tie.get("verdict").asText());

        JsonNode half = rows.get(4);
        assertFalse(half.get("eligible").asBoolean(), "a missing required skill makes the student not eligible, as for the student's own card");
        assertEquals(List.of("SQL", "Docker"), strings(half.get("missingSkills")));
        assertEquals(35, half.get("score").asInt()); // half of the 70 required points, nothing for eligibility
        assertEquals("PARTIAL", half.get("verdict").asText());
        assertEquals(0, rows.get(5).get("score").asInt());
        assertEquals("LOW", rows.get(5).get("verdict").asText());
    }

    @Test
    void aJobWithNoSkillsRanksOnEligibilityThenCgpa() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Generalist", List.of(), List.of(), true);
        student("Low " + t, "7.5", true);
        student("High " + t, "9.4", true);
        JsonNode result = fetch(hr, job, "?limit=50");
        List<JsonNode> rows = mine(result, t);
        assertEquals(List.of("High", "Low"), names(rows, t));
        assertEquals(100, rows.get(0).get("score").asInt());
        assertTrue(rows.get(0).get("matchedSkills").isEmpty());
        assertTrue(rows.get(0).get("missingSkills").isEmpty());
    }

    @Test
    void limitAndMinScoreNarrowTheList() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java", "SQL"), List.of(), true);
        student("Top " + t, "9.0", true, "Java", "SQL");
        student("Mid " + t, "9.0", true, "Java");
        student("Low " + t, "9.0", true);

        JsonNode all = fetch(hr, job, "?limit=50");
        assertEquals(List.of("Top", "Mid", "Low"), names(mine(all, t), t));
        assertEquals(List.of("Top"), names(mine(fetch(hr, job, "?limit=50&minScore=80"), t), t));
        assertEquals(List.of("Top", "Mid"), names(mine(fetch(hr, job, "?limit=50&minScore=30"), t), t));
        JsonNode one = fetch(hr, job, "?limit=1");
        assertEquals(1, one.get("items").size());
        assertTrue(fetch(hr, job, "").get("items").size() <= 25);
    }

    // ---------------------------------------------------------------- privacy and visibility

    @Test
    void noEmailPhoneRollNumberOrUserIdIsEverSent() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        Account s = student("Private " + t, "8.8", true, "Java");
        setPhone(s, "Private " + t, "9811122233");
        StudentProfile sp = studentProfiles.findByUserId(s.userId()).orElseThrow();
        String raw = as(get(url(job, "?limit=50")), hr).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(raw.contains("Private " + t));
        assertFalse(raw.contains(s.email()), "no email");
        assertFalse(raw.contains("9811122233") || raw.contains("9876543210"), "no phone");
        assertFalse(raw.contains(sp.getRollNumber()), "no roll number");
        assertFalse(raw.toLowerCase().contains("email") || raw.toLowerCase().contains("phone") || raw.toLowerCase().contains("resume"));
        assertFalse(raw.contains("\"userId\""));
        for (JsonNode i : body(as(get(url(job, "?limit=50")), hr)).get("items")) {
            assertEquals(List.of("profileId", "name", "department", "graduationYear", "cgpa", "score", "verdict", "matchedSkills", "missingSkills",
                    "eligible", "alreadyApplied", "alreadyInvited"), toList(i.fieldNames()));
        }
    }

    @Test
    void onlyStudentsCandidateSearchCouldShowAreRanked() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        student("Visible " + t, "8.0", true, "Java");
        Account hidden = student("Hidden " + t, "8.0", true, "Java");
        student("Unverified " + t, "8.0", false, "Java");
        Account placed = student("Placed " + t, "8.0", true, "Java");
        Account suspended = student("Suspended " + t, "8.0", true, "Java");

        StudentProfile h = studentProfiles.findByUserId(hidden.userId()).orElseThrow();
        h.setSearchable(false);
        studentProfiles.findByUserId(placed.userId()).orElseThrow().setPlacementStatus("PLACED");
        User u = users.findById(suspended.userId()).orElseThrow();
        u.setStatus(UserStatus.SUSPENDED);
        users.saveAndFlush(u);
        studentProfiles.flush();

        assertEquals(List.of("Visible"), names(mine(fetch(hr, job, "?limit=50"), t), t));
        // and they are back as soon as search is switched on again
        h.setSearchable(true);
        studentProfiles.flush();
        assertEquals(List.of("Hidden", "Visible"), names(mine(fetch(hr, job, "?limit=50"), t), t));
    }

    // ---------------------------------------------------------------- access

    @Test
    void anotherCompaniesJobIs404() throws Exception {
        Account mine = newRecruiter();
        Account rival = newRecruiter();
        long theirs = createJob(rival, "Rival Job", List.of("Java"), List.of(), true);
        as(get(url(theirs, "")), mine).andExpect(status().isNotFound());
        as(get(url(999999999L, "")), mine).andExpect(status().isNotFound());
        as(get(url(theirs, "")), rival).andExpect(status().isOk());
    }

    @Test
    void onlyAnApprovedRecruiterMayAsk() throws Exception {
        Account pending = newRecruiter();
        long job = createJob(pending, "Backend Engineer", List.of("Java"), List.of(), true);
        var company = recruiterProfiles.findByUserId(pending.userId()).orElseThrow().getCompany();
        company.setVerificationStatus(CompanyStatus.PENDING);
        companies.saveAndFlush(company);
        as(get(url(job, "")), pending).andExpect(status().isForbidden());

        Account student = newStudent("Asha Rao", true, "Java");
        as(get(url(job, "")), student).andExpect(status().isForbidden());
        as(get(url(job, "")), newAdmin()).andExpect(status().isForbidden());
        mvc.perform(get(url(job, ""))).andExpect(status().isUnauthorized());
    }

    @Test
    void onlyAPublishedOpenJobHasBestFitCandidates() throws Exception {
        Account hr = newRecruiter();
        long draft = createJob(hr, "Draft job", List.of("Java"), List.of(), false);
        as(get(url(draft, "")), hr).andExpect(status().isConflict()).andExpect(jsonPath("$.message", containsString("published")));
        long closed = createJob(hr, "Closed job", List.of("Java"), List.of(), true);
        send(patch("/api/recruiters/jobs/" + closed + "/status"), hr, Map.of("status", "CLOSED"))
                .andExpect(status().isOk());
        as(get(url(closed, "")), hr).andExpect(status().isConflict());
    }

    @Test
    void limitAndMinScoreAreValidated() throws Exception {
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        as(get(url(job, "?limit=0")), hr).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("limit"));
        as(get(url(job, "?limit=51")), hr).andExpect(status().isBadRequest());
        as(get(url(job, "?limit=-3")), hr).andExpect(status().isBadRequest());
        as(get(url(job, "?minScore=-1")), hr).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("minScore"));
        as(get(url(job, "?minScore=101")), hr).andExpect(status().isBadRequest());
        as(get(url(job, "?limit=abc")), hr).andExpect(status().isBadRequest());
        as(get(url(job, "?limit=1&minScore=100")), hr).andExpect(status().isOk());
        as(get(url(job, "?limit=50&minScore=0")), hr).andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- flags and audit

    @Test
    void appliedAndInvitedFlagsFollowTheExistingRules() throws Exception {
        String t = tag();
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        Account applied = student("Applied " + t, "9.0", true, "Java");
        addResume(applied, "Java developer");
        apply(applied, job);
        Account invited = student("Invited " + t, "8.5", true, "Java");
        student("Fresh " + t, "8.0", true, "Java");

        send(post("/api/recruiters/candidates/" + profileId(invited) + "/invite"), hr, Map.of("jobId", job, "message", "Please apply."))
                .andExpect(status().isNoContent());

        List<JsonNode> rows = mine(fetch(hr, job, "?limit=50"), t);
        assertEquals(List.of("Applied", "Invited", "Fresh"), names(rows, t));
        assertTrue(rows.get(0).get("alreadyApplied").asBoolean());
        assertFalse(rows.get(0).get("alreadyInvited").asBoolean());
        assertFalse(rows.get(1).get("alreadyApplied").asBoolean());
        assertTrue(rows.get(1).get("alreadyInvited").asBoolean());
        assertFalse(rows.get(2).get("alreadyApplied").asBoolean());
        assertFalse(rows.get(2).get("alreadyInvited").asBoolean());

        // the flags are per job: another job of the same company shows nobody as invited
        long other = createJob(hr, "Data Engineer", List.of("Java"), List.of(), true);
        for (JsonNode r : mine(fetch(hr, other, "?limit=50"), t)) {
            assertFalse(r.get("alreadyInvited").asBoolean());
            assertFalse(r.get("alreadyApplied").asBoolean());
        }
        // and the existing endpoint agrees: a second invitation is a conflict
        send(post("/api/recruiters/candidates/" + profileId(invited) + "/invite"), hr, Map.of("jobId", job)).andExpect(status().isConflict());
    }

    @Test
    void everyViewIsAudited() throws Exception {
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        long before = audits.findAll().stream().filter(a -> "BEST_FIT_VIEWED".equals(a.getAction())).count();
        fetch(hr, job, "");
        fetch(hr, job, "?limit=5");
        var entries = audits.findAll().stream().filter(a -> "BEST_FIT_VIEWED".equals(a.getAction())).toList();
        assertEquals(before + 2, entries.size());
        var last = entries.get(entries.size() - 1);
        assertEquals(hr.userId(), last.getActorId());
        assertEquals("JOB", last.getEntityType());
        assertEquals(job, last.getEntityId());
        // a refused request writes nothing
        as(get(url(999999999L, "")), hr).andExpect(status().isNotFound());
        assertEquals(before + 2, audits.findAll().stream().filter(a -> "BEST_FIT_VIEWED".equals(a.getAction())).count());
    }

    // ---------------------------------------------------------------- helpers

    private static List<String> strings(JsonNode array) {
        List<String> out = new ArrayList<>();
        array.forEach(n -> out.add(n.asText()));
        return out;
    }

    private static List<String> toList(java.util.Iterator<String> it) {
        List<String> out = new ArrayList<>();
        it.forEachRemaining(out::add);
        return out;
    }
}
