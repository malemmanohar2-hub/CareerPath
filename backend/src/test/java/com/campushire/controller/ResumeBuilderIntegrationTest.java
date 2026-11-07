package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.ai.AiException;
import com.campushire.ai.FakeAiClient;
import com.campushire.ai.FakeAiConfig;
import com.campushire.resumebuilder.Drafts;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** The resume builder end to end (draft, prefill, improve, review, publish). AI calls go to a scripted fake: no network. */
@Import(FakeAiConfig.class)
class ResumeBuilderIntegrationTest extends AdvancedTestBase {

    @Autowired FakeAiClient fake;

    @BeforeEach
    void basicByDefault() {
        fake.reset();
    }

    // ---------------------------------------------------------------- helpers

    private Map<String, Object> draftMap(String template, String name) {
        return mapper.convertValue(Drafts.strong(template, name), new TypeReference<LinkedHashMap<String, Object>>() { });
    }

    private JsonNode getDraft(Account s) throws Exception {
        return body(as(get("/api/students/resume-builder"), s).andExpect(status().isOk()));
    }

    private void save(Account s, Map<String, Object> draft) throws Exception {
        send(put("/api/students/resume-builder"), s, draft).andExpect(status().isOk());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> personal(Map<String, Object> draft) {
        return (Map<String, Object>) draft.get("personal");
    }

    private static List<String> allSkills(JsonNode draft) {
        List<String> out = new ArrayList<>();
        draft.get("skills").forEach(g -> g.get("items").forEach(i -> out.add(i.asText())));
        return out;
    }

    // ---------------------------------------------------------------- GET: prefilled from the profile

    @Test
    void getIsPrefilledFromTheProfileWhenNothingIsSaved() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java", "SQL");
        setPhone(s, "Asha Rao", "9876543210");
        send(post("/api/students/projects"), s, Map.of("title", "Placement Tracker", "description",
                "Built a tracker for placements. Used by two hundred students.", "techStack", "Java, Spring Boot",
                "githubUrl", "https://github.com/asha/tracker")).andExpect(status().isCreated());
        send(post("/api/students/certifications"), s, Map.of("name", "SQL Fundamentals", "issuer", "Coursera", "issueDate", "2025-03-01"))
                .andExpect(status().isCreated());
        Map<String, Object> internship = new LinkedHashMap<>();
        internship.put("companyName", "Acme Software");
        internship.put("roleTitle", "Software Intern");
        internship.put("description", "Fixed bugs in the billing module.");
        internship.put("startDate", "2025-06-01");
        internship.put("endDate", "2025-08-01");
        internship.put("workExperience", true);
        send(post("/api/students/internships"), s, internship).andExpect(status().isCreated());

        JsonNode r = getDraft(s);
        assertFalse(r.get("saved").asBoolean());
        assertTrue(r.get("updatedAt").isNull());
        JsonNode d = r.get("draft");
        assertEquals("classic", d.get("template").asText());
        assertEquals("Asha Rao", d.get("personal").get("fullName").asText());
        assertEquals(s.email(), d.get("personal").get("email").asText());
        assertEquals("9876543210", d.get("personal").get("phone").asText());
        assertEquals(DEPT, d.get("education").get(0).get("field").asText());
        assertEquals("Test College", d.get("education").get(0).get("institution").asText());
        assertEquals("2026", d.get("education").get(0).get("endYear").asText());
        assertEquals("8.4 CGPA", d.get("education").get(0).get("grade").asText());
        assertTrue(allSkills(d).containsAll(List.of("Java", "SQL")), allSkills(d).toString());
        assertEquals("Placement Tracker", d.get("projects").get(0).get("name").asText());
        assertEquals("Java, Spring Boot", d.get("projects").get(0).get("tech").asText());
        assertEquals("https://github.com/asha/tracker", d.get("projects").get(0).get("link").asText());
        assertEquals(2, d.get("projects").get(0).get("bullets").size());
        assertEquals("Acme Software", d.get("experience").get(0).get("company").asText());
        assertEquals("Software Intern", d.get("experience").get(0).get("role").asText());
        assertEquals("Jun 2025", d.get("experience").get(0).get("start").asText());
        assertEquals("Aug 2025", d.get("experience").get(0).get("end").asText());
        assertEquals("SQL Fundamentals", d.get("certifications").get(0).get("name").asText());
        assertEquals("2025", d.get("certifications").get(0).get("year").asText());
    }

    @Test
    void aStudentWithAnEmptyProfileStillGetsAUsableDraft() throws Exception {
        Account s = newStudent("Ravi Teja", false);
        JsonNode d = getDraft(s).get("draft");
        assertEquals("Ravi Teja", d.get("personal").get("fullName").asText());
        assertEquals(0, d.get("projects").size());
        assertEquals(0, d.get("experience").size());
        assertEquals(1, d.get("education").size());
    }

    // ---------------------------------------------------------------- PUT: persists, sanitises, validates

    @Test
    void putPersistsTheDraftAndGetReturnsItInsteadOfThePrefill() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode saved = body(send(put("/api/students/resume-builder"), s, draftMap("modern", "Saved Name")).andExpect(status().isOk()));
        assertTrue(saved.get("saved").asBoolean());
        assertNotNull(saved.get("updatedAt").asText());

        JsonNode r = getDraft(s);
        assertTrue(r.get("saved").asBoolean());
        assertFalse(r.get("updatedAt").isNull());
        JsonNode d = r.get("draft");
        assertEquals("modern", d.get("template").asText());
        assertEquals("Saved Name", d.get("personal").get("fullName").asText());
        assertEquals(Drafts.SUMMARY, d.get("summary").asText());
        assertEquals(4, d.get("projects").get(0).get("bullets").size());
        assertEquals("https://github.com/asha", d.get("personal").get("links").get(0).get("url").asText());

        // a second save replaces the first
        Map<String, Object> changed = draftMap("compact", "Saved Name");
        changed.put("summary", "A different summary.");
        save(s, changed);
        JsonNode again = getDraft(s).get("draft");
        assertEquals("compact", again.get("template").asText());
        assertEquals("A different summary.", again.get("summary").asText());
        assertEquals(1, studentDrafts());
    }

    private long studentDrafts() {
        return drafts.count();
    }

    @Autowired com.campushire.repository.ResumeDraftRepository drafts;

    @Test
    void putStripsMarkupAndControlCharactersAndDropsEmptyRows() throws Exception {
        Account s = newStudent("Asha Rao", true);
        Map<String, Object> d = draftMap("classic", "Asha <b>Rao</b>");
        d.put("summary", "Hello\u0000 <script>alert(1)</script> world\u0007");
        @SuppressWarnings("unchecked")
        List<Object> education = (List<Object>) d.get("education");
        education.add(Map.of("institution", "", "degree", "", "field", "", "startYear", "", "endYear", "", "grade", ""));
        save(s, d);
        JsonNode saved = getDraft(s).get("draft");
        assertEquals("Asha b Rao /b", saved.get("personal").get("fullName").asText());
        assertFalse(saved.get("summary").asText().contains("<"));
        assertFalse(saved.get("summary").asText().contains("\u0000"));
        assertEquals(1, saved.get("education").size(), "the empty row was dropped");
    }

    @Test
    void putRejectsInvalidDraftsWithFieldErrors() throws Exception {
        Account s = newStudent("Asha Rao", true);

        Map<String, Object> badLink = draftMap("classic", "A");
        personal(badLink).put("links", List.of(Map.of("label", "x", "url", "javascript:alert(1)")));
        send(put("/api/students/resume-builder"), s, badLink).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("personal.links[0].url"));

        Map<String, Object> badTemplate = draftMap("neon", "A");
        send(put("/api/students/resume-builder"), s, badTemplate).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("template"));

        Map<String, Object> longSummary = draftMap("classic", "A");
        longSummary.put("summary", "x".repeat(701));
        send(put("/api/students/resume-builder"), s, longSummary).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("summary"));

        Map<String, Object> manyEducation = draftMap("classic", "A");
        List<Object> nine = new ArrayList<>();
        for (int i = 0; i < 9; i++) {
            nine.add(Map.of("institution", "College " + i, "degree", "", "field", "", "startYear", "", "endYear", "", "grade", ""));
        }
        manyEducation.put("education", nine);
        send(put("/api/students/resume-builder"), s, manyEducation).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("education"));

        Map<String, Object> bullets = draftMap("classic", "A");
        bullets.put("projects", List.of(Map.of("name", "P", "tech", "", "link", "", "bullets", List.of("x".repeat(301)))));
        send(put("/api/students/resume-builder"), s, bullets).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("projects[0].bullets[0]"));

        // nothing invalid was saved
        assertFalse(getDraft(s).get("saved").asBoolean());
        // malformed JSON
        mvc.perform(put("/api/students/resume-builder").cookie(s.cookie()).with(csrf())
                .contentType("application/json").content("{ not json")).andExpect(status().isBadRequest());
    }

    @Test
    void theLimitsThemselvesAreAccepted() throws Exception {
        Account s = newStudent("Asha Rao", true);
        Map<String, Object> d = draftMap("classic", "A");
        d.put("summary", "x".repeat(700));
        List<Object> projects = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            List<String> bullets = new ArrayList<>();
            for (int b = 0; b < 8; b++) {
                bullets.add("Built something " + "y".repeat(280));
            }
            projects.add(Map.of("name", "P" + i, "tech", "", "link", "", "bullets", bullets));
        }
        d.put("projects", projects);
        save(s, d);
        assertEquals(10, getDraft(s).get("draft").get("projects").size());
    }

    // ---------------------------------------------------------------- prefill never touches the saved draft

    @Test
    void prefillReturnsAFreshDraftWithoutOverwritingTheSavedOne() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java");
        save(s, draftMap("modern", "Saved Name"));

        JsonNode fresh = body(as(post("/api/students/resume-builder/prefill"), s).andExpect(status().isOk()));
        assertEquals("Asha Rao", fresh.get("personal").get("fullName").asText(), "built from the profile");
        assertEquals("classic", fresh.get("template").asText());
        assertTrue(allSkills(fresh).contains("Java"));

        JsonNode still = getDraft(s);
        assertTrue(still.get("saved").asBoolean());
        assertEquals("Saved Name", still.get("draft").get("personal").get("fullName").asText());
        assertEquals("modern", still.get("draft").get("template").asText());
    }

    @Test
    void draftsArePrivateToTheirOwner() throws Exception {
        Account a = newStudent("Asha Rao", true);
        Account b = newStudent("Ravi Teja", true);
        save(a, draftMap("classic", "Asha Rao"));
        JsonNode rb = getDraft(b);
        assertFalse(rb.get("saved").asBoolean());
        assertEquals("Ravi Teja", rb.get("draft").get("personal").get("fullName").asText());
    }

    // ---------------------------------------------------------------- improve

    @Test
    void improveInBasicModeGivesAFixedVersionAndRuleBasedTips() throws Exception {
        Account s = newStudent("Asha Rao", true);
        JsonNode r = body(send(post("/api/students/resume-builder/improve"), s,
                Map.of("kind", "bullet", "text", "I was responsible for managing the database very well.")).andExpect(status().isOk()));
        assertEquals("BASIC", r.get("mode").asText());
        assertTrue(r.get("suggestions").size() >= 2 && r.get("suggestions").size() <= 3);
        assertEquals("Responsible for managing the database well", r.get("suggestions").get(0).asText());
        List<String> all = new ArrayList<>();
        r.get("suggestions").forEach(x -> all.add(x.asText()));
        assertTrue(all.stream().anyMatch(x -> x.startsWith("Tip: ") && x.contains("action verb")), all.toString());
        assertEquals(0, fake.completeCalls, "BASIC mode never calls the model");
    }

    @Test
    void improveValidatesItsInput() throws Exception {
        Account s = newStudent("Asha Rao", true);
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "poem", "text", "x")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("kind"));
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "")).andExpect(status().isBadRequest());
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "   ")).andExpect(status().isBadRequest());
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "x".repeat(1201))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("text"));
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "summary", "text", "x".repeat(1200))).andExpect(status().isOk());
        send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "Built a thing", "jobId", 999999999))
                .andExpect(status().isNotFound());
    }

    @Test
    void improveWithAJobMentionsTheJobSkillsTheTextLacks() throws Exception {
        Account recruiter = newRecruiter();
        long job = createJob(recruiter, "Platform Engineer", List.of("Java", "Kubernetes"), List.of("Docker"), true);
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode r = body(send(post("/api/students/resume-builder/improve"), s,
                Map.of("kind", "bullet", "text", "Reduced query time by 30% in the Java reporting service", "jobId", job)).andExpect(status().isOk()));
        List<String> all = new ArrayList<>();
        r.get("suggestions").forEach(x -> all.add(x.asText()));
        assertTrue(all.stream().anyMatch(x -> x.contains("Kubernetes") && x.contains("Docker") && !x.contains("Java,")), all.toString());
    }

    @Test
    void improveInAiModeReturnsUpToThreeCleanedRewrites() throws Exception {
        fake.configured = true;
        fake.completion = "Built a REST API that serves [X] students.\n---\n2. Designed a REST API for student placement tracking.\n---\n- Created a tracker <script>x</script>\n---\nA fourth that is ignored.";
        Account s = newStudent("Asha Rao", true);
        JsonNode r = body(send(post("/api/students/resume-builder/improve"), s,
                Map.of("kind", "bullet", "text", "made an api for students", "context", "Backend developer")).andExpect(status().isOk()));
        assertEquals("AI", r.get("mode").asText());
        assertEquals(3, r.get("suggestions").size());
        assertEquals("Built a REST API that serves [X] students.", r.get("suggestions").get(0).asText());
        assertEquals("Designed a REST API for student placement tracking.", r.get("suggestions").get(1).asText(), "numbering stripped");
        for (JsonNode x : r.get("suggestions")) {
            assertFalse(x.asText().contains("<") || x.asText().contains(">"), x.asText());
        }
        assertEquals(1, fake.completeCalls);
        assertTrue(fake.lastCompleteSystem.contains("Never invent numbers"), "the prompt demands honesty");
        assertTrue(fake.lastCompleteUser.contains("<student_text>\nmade an api for students\n</student_text>"));
        assertTrue(fake.lastCompleteUser.contains("Backend developer"));
        assertFalse(fake.lastCompleteUser.contains(s.email()));
    }

    @Test
    void improveFallsBackToRuleBasedTipsWhenTheModelFails() throws Exception {
        fake.configured = true;
        fake.failComplete = new AiException(AiException.Kind.UNREACHABLE, "Could not reach the AI service.");
        Account s = newStudent("Asha Rao", true);
        JsonNode r = body(send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "worked on the website"))
                .andExpect(status().isOk()));
        assertEquals("BASIC", r.get("mode").asText());
        assertTrue(r.get("suggestions").size() >= 1);
        fake.failComplete = null;
        fake.completion = "   \n---\n  ";
        JsonNode empty = body(send(post("/api/students/resume-builder/improve"), s, Map.of("kind", "bullet", "text", "worked on the website"))
                .andExpect(status().isOk()));
        assertEquals("BASIC", empty.get("mode").asText(), "an unusable AI answer also falls back");
    }

    // ---------------------------------------------------------------- review

    @Test
    void reviewScoresAStrongDraftAndExplainsEveryCheck() throws Exception {
        Account s = newStudent("Asha Rao", true);
        save(s, draftMap("classic", "Asha Rao"));
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of()).andExpect(status().isOk()));
        assertEquals(100, r.get("score").asInt());
        assertEquals("STRONG", r.get("grade").asText());
        assertEquals("BASIC", r.get("mode").asText());
        assertTrue(r.get("aiSummary").isNull());
        assertTrue(r.get("keywords").isNull());
        List<String> ids = new ArrayList<>();
        r.get("checks").forEach(c -> {
            ids.add(c.get("id").asText());
            assertTrue(c.get("ok").asBoolean(), c.toString());
            assertFalse(c.get("message").asText().isBlank());
        });
        assertEquals(List.of("name", "email", "phone", "summary", "education", "skills", "experience", "action_verbs", "numbers", "pronouns", "length"), ids);
        assertEquals(1, r.get("tips").size());
    }

    @Test
    void reviewFlagsAWeakDraft() throws Exception {
        Account s = newStudent("Asha Rao", true);
        Map<String, Object> weak = draftMap("classic", "Asha Rao");
        weak.put("summary", "I am a hard working student.");
        weak.put("skills", List.of(Map.of("category", "Languages", "items", List.of("Java"))));
        weak.put("projects", List.of(Map.of("name", "P", "tech", "", "link", "", "bullets", List.of("Responsible for coding", "My team liked it"))));
        weak.put("experience", List.of());
        personal(weak).put("phone", "");
        save(s, weak);
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of()).andExpect(status().isOk()));
        assertEquals("NEEDS_WORK", r.get("grade").asText());
        assertTrue(r.get("score").asInt() < 55);
        Map<String, Boolean> ok = new LinkedHashMap<>();
        r.get("checks").forEach(c -> ok.put(c.get("id").asText(), c.get("ok").asBoolean()));
        for (String failing : List.of("phone", "summary", "skills", "experience", "action_verbs", "numbers", "pronouns")) {
            assertFalse(ok.get(failing), failing);
        }
        assertTrue(ok.get("email") && ok.get("name") && ok.get("education"));
        assertTrue(r.get("tips").size() >= 6);
    }

    @Test
    void reviewWithoutASavedDraftReviewsThePrefill() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of()).andExpect(status().isOk()));
        assertTrue(r.get("score").asInt() >= 0);
        assertEquals(11, r.get("checks").size());
        // the body is optional
        as(post("/api/students/resume-builder/review"), s).andExpect(status().isOk());
    }

    @Test
    void reviewWithAJobReportsKeywordCoverage() throws Exception {
        Account recruiter = newRecruiter();
        long job = createJob(recruiter, "Backend Engineer", List.of("Java", "Kubernetes"), List.of("Docker"), true);
        Account s = newStudent("Asha Rao", true, "Java");
        save(s, draftMap("classic", "Asha Rao"));
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of("jobId", job)).andExpect(status().isOk()));
        JsonNode kw = r.get("keywords");
        List<String> found = new ArrayList<>();
        kw.get("found").forEach(x -> found.add(x.asText()));
        List<String> missing = new ArrayList<>();
        kw.get("missing").forEach(x -> missing.add(x.asText()));
        assertTrue(found.contains("Java"), found.toString());
        assertTrue(missing.containsAll(List.of("Kubernetes", "Docker")), missing.toString());
        assertTrue(r.get("tips").toString().contains("Kubernetes"), "advice about the missing required skill is added to the tips");

        send(post("/api/students/resume-builder/review"), s, Map.of("jobId", 999999999)).andExpect(status().isNotFound());
    }

    @Test
    void reviewInAiModeAddsAnHonestSummaryWithoutPersonalDetails() throws Exception {
        fake.configured = true;
        fake.completion = "Your projects are strong and specific; add numbers to your internship bullets next.";
        Account s = newStudent("Asha Rao", true);
        save(s, draftMap("classic", "Asha Rao"));
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of()).andExpect(status().isOk()));
        assertEquals("AI", r.get("mode").asText());
        assertEquals("Your projects are strong and specific; add numbers to your internship bullets next.", r.get("aiSummary").asText());
        assertEquals(100, r.get("score").asInt(), "the score itself is always rule-based");
        assertEquals(1, fake.completeCalls);
        String sent = fake.lastCompleteUser;
        assertTrue(sent.contains("Placement Tracker"));
        assertFalse(sent.contains("Asha Rao"), "no name");
        assertFalse(sent.contains("asha@college.edu"), "no email");
        assertFalse(sent.contains("9876543210"), "no phone");
        assertFalse(sent.contains("github.com/asha"), "no links");
    }

    @Test
    void aFailingModelDoesNotBreakTheReview() throws Exception {
        fake.configured = true;
        fake.failComplete = new RuntimeException("boom");
        fake.failComplete = new AiException(AiException.Kind.OVERLOADED, "busy");
        Account s = newStudent("Asha Rao", true);
        save(s, draftMap("classic", "Asha Rao"));
        JsonNode r = body(send(post("/api/students/resume-builder/review"), s, Map.of()).andExpect(status().isOk()));
        assertEquals(100, r.get("score").asInt());
        assertTrue(r.get("aiSummary").isNull());
    }

    // ---------------------------------------------------------------- publish

    @Test
    void publishCreatesAReadablePdfThatBecomesTheActiveResume() throws Exception {
        Account s = newStudent("Asha Rao", true);
        addResume(s, "an older uploaded resume");
        save(s, draftMap("modern", "Asha Rao"));

        JsonNode r = body(as(post("/api/students/resume-builder/publish"), s).andExpect(status().isCreated()));
        assertTrue(r.get("active").asBoolean());
        assertEquals(2, r.get("versionNo").asInt());
        assertTrue(r.get("label").asText().startsWith("Resume Builder - "), r.get("label").asText());
        assertEquals("Asha_Rao_Resume.pdf", r.get("originalFilename").asText());
        assertTrue(r.get("textExtracted").asBoolean());
        assertTrue(r.get("sizeBytes").asLong() > 1000);

        // exactly one active resume, and it is the new one
        JsonNode list = body(as(get("/api/students/resumes"), s).andExpect(status().isOk()));
        assertEquals(2, list.size());
        long active = 0;
        for (JsonNode x : list) {
            if (x.get("active").asBoolean()) {
                active++;
                assertEquals(r.get("id").asLong(), x.get("id").asLong());
            }
        }
        assertEquals(1, active);

        // the stored file is a real PDF PDFBox can load, with the student's name as selectable text
        byte[] pdf = mvc.perform(get("/api/students/resume/" + r.get("id").asLong() + "/file").cookie(s.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertEquals("%PDF-", new String(pdf, 0, 5));
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertEquals(1, doc.getNumberOfPages());
            String text = new PDFTextStripper().getText(doc);
            assertTrue(text.contains("Asha Rao"), text);
            assertTrue(text.contains("Placement Tracker"));
            assertTrue(text.contains("SKILLS"));
        }
        // the text extracted at storage time is what the existing analyser reads
        JsonNode analysis = body(as(get("/api/students/resume/" + r.get("id").asLong() + "/analysis"), s).andExpect(status().isOk()));
        assertTrue(analysis.get("sectionsFound").toString().contains("Skills"), analysis.toString());
        assertTrue(analysis.get("sectionsFound").toString().contains("Projects"));
    }

    @Test
    void everyTemplatePublishes() throws Exception {
        for (String template : List.of("classic", "modern", "compact")) {
            Account s = newStudent("Asha Rao", true);
            save(s, draftMap(template, "Asha Rao"));
            as(post("/api/students/resume-builder/publish"), s).andExpect(status().isCreated());
        }
    }

    @Test
    void publishIsRefusedWhenThereIsNoDraftNoNameOrNoContent() throws Exception {
        Account s = newStudent("Asha Rao", true);
        // nothing saved
        as(post("/api/students/resume-builder/publish"), s).andExpect(status().isConflict());

        // a name but no content
        save(s, mapper.convertValue(Drafts.nameOnly("Asha Rao"), new TypeReference<LinkedHashMap<String, Object>>() { }));
        as(post("/api/students/resume-builder/publish"), s).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("content")));

        // content but no name
        Map<String, Object> noName = draftMap("classic", "");
        save(s, noName);
        as(post("/api/students/resume-builder/publish"), s).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("name")));

        assertEquals(0, body(as(get("/api/students/resumes"), s)).size(), "nothing was stored");
    }

    @Test
    void publishedPdfSurvivesOddCharactersInTheDraft() throws Exception {
        Account s = newStudent("Zoe Nair", true);
        Map<String, Object> d = draftMap("classic", "Zoë नमस्ते 😀");
        d.put("summary", "Café “quotes” – and an emoji 🚀.");
        save(s, d);
        JsonNode r = body(as(post("/api/students/resume-builder/publish"), s).andExpect(status().isCreated()));
        assertTrue(r.get("textExtracted").asBoolean());
    }

    @Test
    void publishRaisesProfileCompletionLikeAnUpload() throws Exception {
        Account s = newStudent("Asha Rao", true);
        int before = body(as(get("/api/students/me"), s)).get("profileCompletion").asInt();
        save(s, draftMap("classic", "Asha Rao"));
        as(post("/api/students/resume-builder/publish"), s).andExpect(status().isCreated());
        int after = body(as(get("/api/students/me"), s)).get("profileCompletion").asInt();
        assertEquals(before + 20, after, "the resume counts for 20 points, exactly as for an uploaded file");
    }

    // ---------------------------------------------------------------- access

    @Test
    void onlyStudentsMayUseTheBuilder() throws Exception {
        Account recruiter = newRecruiter();
        as(get("/api/students/resume-builder"), recruiter).andExpect(status().isForbidden());
        send(put("/api/students/resume-builder"), recruiter, draftMap("classic", "x")).andExpect(status().isForbidden());
        as(post("/api/students/resume-builder/prefill"), recruiter).andExpect(status().isForbidden());
        send(post("/api/students/resume-builder/improve"), recruiter, Map.of("kind", "bullet", "text", "x")).andExpect(status().isForbidden());
        send(post("/api/students/resume-builder/review"), recruiter, Map.of()).andExpect(status().isForbidden());
        as(post("/api/students/resume-builder/publish"), recruiter).andExpect(status().isForbidden());

        mvc.perform(get("/api/students/resume-builder")).andExpect(status().isUnauthorized());
        assertNull(fake.lastCompleteUser);
    }
}
