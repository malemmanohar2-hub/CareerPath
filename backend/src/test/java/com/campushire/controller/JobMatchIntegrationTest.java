package com.campushire.controller;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.Job;
import com.campushire.repository.JobRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Job match and skill gap, skill insights, and the resume fit against a job. */
class JobMatchIntegrationTest extends AdvancedTestBase {

    @Autowired JobRepository jobRepo;

    private String matchUrl(long jobId) {
        return "/api/students/jobs/" + jobId + "/match";
    }

    // ---------------------------------------------------------------- match scoring

    @Test
    void aFullMatchScoresOneHundredAndIsStrong() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java", "SQL", "Docker");
        long job = createJob(hr, "Backend Engineer", List.of("Java", "SQL"), List.of("Docker"), true);

        as(get(matchUrl(job)), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value(job))
                .andExpect(jsonPath("$.score").value(100))
                .andExpect(jsonPath("$.verdict").value("STRONG"))
                .andExpect(jsonPath("$.eligibility").value("ELIGIBLE"))
                .andExpect(jsonPath("$.matched[*].name", containsInAnyOrder("Java", "SQL")))
                .andExpect(jsonPath("$.matched[*].required", contains(true, true)))
                .andExpect(jsonPath("$.bonus[0].name").value("Docker"))
                .andExpect(jsonPath("$.bonus[0].required").value(false))
                .andExpect(jsonPath("$.missing", empty()))
                .andExpect(jsonPath("$.headline").value("You match 2 of 2 required skills."))
                .andExpect(jsonPath("$.practiceTopics", empty()));
    }

    @Test
    void skillNamesAreComparedWithoutRegardToCase() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "java");
        long job = createJob(hr, "Backend Engineer", List.of("JAVA"), List.of(), true);
        as(get(matchUrl(job)), s).andExpect(jsonPath("$.score").value(100)).andExpect(jsonPath("$.missing", empty()));
    }

    @Test
    void aPartialMatchListsWhatIsMissingWithTipsAndPracticeTopics() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java", "SQL");
        long job = createJob(hr, "Platform Engineer", List.of("Java", "Spring Boot", "SQL", "Docker"), List.of("Redis", "Communication"), true);

        JsonNode m = body(as(get(matchUrl(job)), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.eligibility").value("NOT_ELIGIBLE")) // required skills are part of eligibility
                .andExpect(jsonPath("$.headline").value("You match 2 of 4 required skills.")));
        // 70 * 2/4 = 35, no preferred skill held, not eligible -> exactly 35, the PARTIAL threshold
        assertEquals(35, m.get("score").asInt());
        assertEquals("PARTIAL", m.get("verdict").asText());
        // the job lists its skills alphabetically within required and within preferred
        assertEquals(List.of("Docker", "Spring Boot", "Communication", "Redis"), m.get("missing").findValuesAsText("name"));
        assertEquals(List.of(true, true, false, false), m.get("missing").findValues("required").stream().map(JsonNode::asBoolean).toList());
        assertTrue(m.get("bonus").isEmpty());
        assertEquals("Add Docker to your skills once you have used it in a project.", m.get("tips").get(0).asText());
        assertEquals("Add Spring Boot to your skills once you have used it in a project.", m.get("tips").get(1).asText());
        assertTrue(m.get("tips").size() <= 4);
        as(get(matchUrl(job)), s).andExpect(jsonPath("$.practiceTopics", contains("Coding & Technical", "Verbal Ability")));
    }

    @Test
    void aJobWithoutListedSkillsScoresOnEligibilityAloneAndSaysSo() throws Exception {
        Account hr = newRecruiter();
        Account verified = newStudent("Asha Rao", true, "Java");
        Account unverified = newStudent("Ravi Teja", false, "Java");
        long job = createJob(hr, "Operations Associate", List.of(), List.of(), true);

        as(get(matchUrl(job)), verified).andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(100))
                .andExpect(jsonPath("$.verdict").value("STRONG"))
                .andExpect(jsonPath("$.headline").value("This job lists no specific skills, so your match is based on eligibility alone."))
                .andExpect(jsonPath("$.matched", empty())).andExpect(jsonPath("$.missing", empty()));
        as(get(matchUrl(job)), unverified).andExpect(status().isOk())
                .andExpect(jsonPath("$.eligibility").value("NOT_VERIFIED"))
                .andExpect(jsonPath("$.score").value(0))
                .andExpect(jsonPath("$.verdict").value("LOW"));
    }

    @Test
    void notBeingEligibleCostsTheEligibilityShareEvenWithEverySkill() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        long job = createJob(hr, "Research Engineer", List.of("Java"), List.of(), true);
        Job j = jobRepo.findById(job).orElseThrow();
        j.setMinCgpa(new java.math.BigDecimal("9.50")); // the student has 8.4
        jobRepo.saveAndFlush(j);

        as(get(matchUrl(job)), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.eligibility").value("NOT_ELIGIBLE"))
                .andExpect(jsonPath("$.matched[0].name").value("Java"))
                .andExpect(jsonPath("$.score").value(88)) // 70 of 80 points, rescaled
                .andExpect(jsonPath("$.verdict").value("STRONG"))
                .andExpect(jsonPath("$.headline").value("You match 1 of 1 required skill."));
    }

    @Test
    void profileGapsFollowTheMissingSkillTips() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java"); // no resume, no projects
        long job = createJob(hr, "Backend Engineer", List.of("Java", "Kafka"), List.of(), true);
        as(get(matchUrl(job)), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.tips[0]").value("Add Kafka to your skills once you have used it in a project."))
                .andExpect(jsonPath("$.tips[1]").value("Upload a resume so recruiters can see your experience."))
                .andExpect(jsonPath("$.tips[2]").value("Add a project to show how you have used your skills."))
                .andExpect(jsonPath("$.tips", hasSize(3)));
        addResume(s, "Java developer");
        as(get(matchUrl(job)), s).andExpect(jsonPath("$.tips", hasSize(2)));
    }

    @Test
    void aStudentCannotMatchAJobTheyCannotSee() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        long draft = createJob(hr, "Unpublished Role", List.of("Java"), List.of(), false);
        as(get(matchUrl(draft)), s).andExpect(status().isNotFound());
        as(get(matchUrl(999999999L)), s).andExpect(status().isNotFound());
    }

    @Test
    void matchIsForStudentsOnly() throws Exception {
        Account hr = newRecruiter();
        Account admin = newAdmin();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        as(get(matchUrl(job)), hr).andExpect(status().isForbidden());
        as(get(matchUrl(job)), admin).andExpect(status().isForbidden());
        as(get("/api/students/insights/skills"), hr).andExpect(status().isForbidden());
        mvc.perform(get(matchUrl(job))).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/students/insights/skills")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- insights

    @Test
    void insightsOnlyCountPublishedJobsWhoseDeadlineIsStillAhead() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        int before = body(as(get("/api/students/insights/skills"), s).andExpect(status().isOk())).get("openJobs").asInt();

        createJob(hr, "Open job", List.of("Java"), List.of("Zig Lang"), true);
        long late = createJob(hr, "Past deadline", List.of("Java", "Clojure"), List.of(), true);
        Job j = jobRepo.findById(late).orElseThrow();
        j.setApplicationDeadline(Instant.now().minus(1, ChronoUnit.DAYS));
        jobRepo.saveAndFlush(j);
        long closed = createJob(hr, "Closed job", List.of("Haskell"), List.of(), true);
        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/recruiters/jobs/" + closed + "/status"), hr,
                java.util.Map.of("status", "CLOSED")).andExpect(status().isOk());
        createJob(hr, "Draft job", List.of("Rust", "Nim Lang"), List.of(), false);

        // other tests may have left open jobs behind, so compare with the count before and look for absences
        JsonNode r = body(as(get("/api/students/insights/skills"), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.inDemand[*].skill", not(hasItem("Clojure"))))
                .andExpect(jsonPath("$.inDemand[*].skill", not(hasItem("Haskell"))))
                .andExpect(jsonPath("$.inDemand[*].skill", not(hasItem("Rust"))))
                .andExpect(jsonPath("$.inDemand[*].skill", not(hasItem("Nim Lang")))));
        assertEquals(before + 1, r.get("openJobs").asInt(), "only the published job with a future deadline is counted");
    }

    @Test
    void insightsAreCappedAtTenInDemandSkillsAndFiveGaps() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true);
        createJob(hr, "Wide job", List.of("Java", "Python", "SQL", "Docker", "Git", "Linux", "React", "Node.js", "MySQL", "AWS", "Redis", "Kafka"),
                List.of(), true);
        as(get("/api/students/insights/skills"), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.yourSkillCount").value(0))
                .andExpect(jsonPath("$.inDemand", hasSize(10)))
                .andExpect(jsonPath("$.gaps", hasSize(5)))
                .andExpect(jsonPath("$.strengths", empty()));
    }

    // ---------------------------------------------------------------- resume fit

    @Test
    void resumeAnalysisWithAJobReportsFoundAndMissingKeywords() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java", "Docker");
        long job = createJob(hr, "Backend Engineer", List.of("Java", "Spring Boot"), List.of("SQL", "Docker"), true);
        long resume = addResume(s, "Asha Rao. Backend developer with Java and SQL experience. Education: B.Tech. Skills: Java, SQL. Projects: a shop.");

        JsonNode r = body(as(get("/api/students/resume/" + resume + "/analysis").param("jobId", String.valueOf(job)), s)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resumeId").value(resume))
                .andExpect(jsonPath("$.suggestions").exists()));
        JsonNode fit = r.get("jobFit");
        assertEquals(job, fit.get("jobId").asLong());
        assertEquals("Backend Engineer", fit.get("jobTitle").asText());
        assertTrue(fit.get("company").asText().startsWith("Corp"));
        List<String> foundNames = new java.util.ArrayList<>();
        fit.get("keywordsFound").forEach(n -> foundNames.add(n.asText()));
        List<String> missingNames = new java.util.ArrayList<>();
        fit.get("keywordsMissing").forEach(n -> missingNames.add(n.asText()));
        assertTrue(foundNames.containsAll(List.of("Java", "SQL", "backend")), foundNames.toString());
        assertTrue(missingNames.containsAll(List.of("Spring Boot", "Docker")), missingNames.toString());
        assertTrue(missingNames.stream().noneMatch(foundNames::contains));
        // weights: Java 2, Spring Boot 2, SQL 1, Docker 1, backend 1, services 1 -> found 2 + 1 + 1 of 8
        assertEquals(50, fit.get("score").asInt());
        assertTrue(fit.get("advice").size() >= 1 && fit.get("advice").size() <= 4);
        assertTrue(fit.get("advice").get(0).asText().contains("Spring Boot"));
    }

    @Test
    void withoutAJobIdTheAnalysisResponseIsUnchanged() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java");
        long resume = addResume(s, "Asha Rao. Java developer. Education: B.Tech. Skills: Java. Projects: a shop.");
        as(get("/api/students/resume/" + resume + "/analysis"), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.jobFit").doesNotExist())
                .andExpect(jsonPath("$.wordCount").exists())
                .andExpect(jsonPath("$.sectionsFound").isArray())
                .andExpect(jsonPath("$.matchedSkills").isArray())
                .andExpect(jsonPath("$.missingSkills").isArray())
                .andExpect(jsonPath("$.suggestions").isArray());
    }

    @Test
    void anUnknownOrInvisibleJobIsNotFoundForTheResumeFit() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        long resume = addResume(s, "Asha Rao. Java developer.");
        long draft = createJob(hr, "Unpublished Role", List.of("Java"), List.of(), false);
        as(get("/api/students/resume/" + resume + "/analysis").param("jobId", "999999999"), s).andExpect(status().isNotFound());
        as(get("/api/students/resume/" + resume + "/analysis").param("jobId", String.valueOf(draft)), s).andExpect(status().isNotFound());
        as(get("/api/students/resume/999999999/analysis").param("jobId", String.valueOf(draft)), s).andExpect(status().isNotFound());
    }

    @Test
    void aResumeWithNoReadableTextFindsNoKeywords() throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent("Asha Rao", true, "Java");
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        long resume = addResume(s, null);
        as(get("/api/students/resume/" + resume + "/analysis").param("jobId", String.valueOf(job)), s).andExpect(status().isOk())
                .andExpect(jsonPath("$.jobFit.score").value(0))
                .andExpect(jsonPath("$.jobFit.keywordsFound", empty()))
                .andExpect(jsonPath("$.jobFit.keywordsMissing", hasItem("Java")));
    }
}
