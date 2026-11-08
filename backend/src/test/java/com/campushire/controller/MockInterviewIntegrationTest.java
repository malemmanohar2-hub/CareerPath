package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.campushire.ai.AiException;
import com.campushire.ai.AssistantRateLimiter;
import com.campushire.ai.FakeAiClient;
import com.campushire.ai.FakeAiConfig;
import com.campushire.entity.MockInterview;
import com.campushire.entity.StudentProfile;
import com.campushire.repository.MockInterviewRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/** The mock interview coach end to end. The AI model is a scripted fake: no network. Also proves migration V11 applies. */
@Import(FakeAiConfig.class)
class MockInterviewIntegrationTest extends AdvancedTestBase {

    private static final String BASE = "/api/students/mock-interviews";
    private static final String SECRET = "ZEBRAQUOKKA-ROLL-9981";

    private static final String GOOD_HR = "I am a final-year Information Technology student at Test College with a strong interest in "
            + "backend development. Over the last two years I built three projects in Java and Spring Boot, including a placement tracker "
            + "that about 200 students used, and I completed a summer internship where I fixed bugs in a billing module. I want to start "
            + "my career in a role where I can contribute to real products and keep growing, which is why this position excites me.";
    private static final String GOOD_BEHAVIORAL = "During my third-year project at college, our team of four had to build a placement tracker "
            + "in six weeks, and one teammate left halfway. My task was to take over the backend. I split the remaining work into weekly "
            + "goals, learned Spring Boot over a weekend and asked a senior for a code review. As a result we delivered on time and the "
            + "app was used by 200 students.";
    private static final String AI_JSON = "{\"score\": 8, \"strengths\": [\"Specific and honest\"], \"improvements\": [\"Add a number\"], "
            + "\"sampleAnswer\": \"A model answer.\"}";

    @Autowired FakeAiClient fake;
    @Autowired AssistantRateLimiter limiter;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockInterviewRepository interviewRepo;

    @BeforeEach
    void basicByDefault() {
        fake.reset();
        limiter.reset();
    }

    // ---------------------------------------------------------------- helpers

    private Map<String, Object> startBody(String kind, Integer count, Long jobId) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", kind);
        if (count != null) {
            m.put("count", count);
        }
        m.put("jobId", jobId);
        return m;
    }

    private ResultActions startRaw(Account s, String kind, Integer count, Long jobId) throws Exception {
        return send(post(BASE), s, startBody(kind, count, jobId));
    }

    private JsonNode start(Account s, String kind, Integer count) throws Exception {
        return body(startRaw(s, kind, count, null).andExpect(status().isCreated()));
    }

    private ResultActions answerRaw(Account s, long id, Object index, String answer) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("index", index);
        m.put("answer", answer);
        return send(post(BASE + "/" + id + "/answers"), s, m);
    }

    private JsonNode answer(Account s, long id, int index, String text) throws Exception {
        return body(answerRaw(s, id, index, text).andExpect(status().isOk()));
    }

    private JsonNode finish(Account s, long id) throws Exception {
        return body(send(post(BASE + "/" + id + "/finish"), s, Map.of()).andExpect(status().isOk()));
    }

    private JsonNode detail(Account s, long id) throws Exception {
        return body(as(get(BASE + "/" + id), s).andExpect(status().isOk()));
    }

    private static String errorText(ResultActions r) throws Exception {
        return r.andReturn().getResponse().getContentAsString();
    }

    private String goodFor(JsonNode question) {
        return "BEHAVIORAL".equals(question.get("category").asText()) ? GOOD_BEHAVIORAL : GOOD_HR;
    }

    private int ageSessionsHours(Account s, int hours) {
        StudentProfile sp = studentProfiles.findByUserId(s.userId()).orElseThrow();
        return jdbc.update("update mock_interviews set created_at = UTC_TIMESTAMP(3) - INTERVAL ? HOUR where student_id = ?", hours, sp.getId());
    }

    // ---------------------------------------------------------------- the whole flow (BASIC mode)

    @Test
    void startAnswerFinishListGetDeleteInBasicMode() throws Exception {
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode session = start(s, "MIXED", 5);
        long id = session.get("id").asLong();
        assertEquals("MIXED", session.get("kind").asText());
        assertEquals("BASIC", session.get("mode").asText());
        assertEquals("IN_PROGRESS", session.get("status").asText());
        assertTrue(session.get("jobId").isNull());
        assertTrue(session.get("jobTitle").isNull());
        assertNotNull(session.get("createdAt").asText());
        JsonNode questions = session.get("questions");
        assertEquals(5, questions.size());
        List<String> texts = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            JsonNode q = questions.get(i);
            assertEquals(i, q.get("index").asInt());
            assertFalse(q.get("text").asText().isBlank());
            assertFalse(q.get("tip").asText().isBlank());
            assertTrue(List.of("HR", "BEHAVIORAL", "TECHNICAL").contains(q.get("category").asText()));
            assertFalse(q.has("keyPoints") || q.has("keywords"), "model-answer points must not be sent with the questions");
            texts.add(q.get("text").asText());
        }
        assertEquals(5, texts.stream().distinct().count());

        JsonNode f0 = answer(s, id, 0, goodFor(questions.get(0)));
        assertEquals(0, f0.get("index").asInt());
        assertEquals("BASIC", f0.get("mode").asText());
        assertTrue(f0.get("score").asInt() >= 5, f0.toString());
        assertTrue(f0.get("strengths").size() >= 1);
        assertTrue(f0.get("improvements").size() >= 1);
        JsonNode f1 = answer(s, id, 1, "I don't know");
        assertEquals(1, f1.get("score").asInt());
        JsonNode f2 = answer(s, id, 2, goodFor(questions.get(2)));

        // re-answering replaces the earlier answer and its feedback
        JsonNode again = answer(s, id, 1, goodFor(questions.get(1)));
        assertTrue(again.get("score").asInt() > 1);

        JsonNode mid = detail(s, id);
        assertEquals("IN_PROGRESS", mid.get("status").asText());
        assertTrue(mid.get("result").isNull());
        assertEquals(3, mid.get("answers").size());
        assertEquals(1, mid.get("answers").get(1).get("index").asInt());
        assertEquals(goodFor(questions.get(1)), mid.get("answers").get(1).get("answer").asText());
        assertEquals(again.get("score").asInt(), mid.get("answers").get(1).get("score").asInt());
        assertEquals(texts.get(0), mid.get("questions").get(0).get("text").asText());

        JsonNode result = finish(s, id);
        int expected = (int) Math.round((f0.get("score").asInt() + again.get("score").asInt() + f2.get("score").asInt()) * 100.0 / 50);
        assertEquals(expected, result.get("overallScore").asInt());
        assertEquals("COMPLETED", result.get("status").asText());
        assertEquals(id, result.get("id").asLong());
        assertEquals(3, result.get("answered").asInt());
        assertEquals(5, result.get("total").asInt());
        assertTrue(List.of("EXCELLENT", "GOOD", "NEEDS_WORK").contains(result.get("grade").asText()));
        assertFalse(result.get("summary").asText().isBlank());
        assertTrue(result.get("categoryScores").size() >= 2);
        result.get("categoryScores").forEach(c -> {
            assertTrue(c.get("score").asInt() >= 0 && c.get("score").asInt() <= 100);
            assertFalse(c.get("category").asText().isBlank());
        });
        assertTrue(result.get("topTips").size() >= 1);

        // a finished session is read-only and can only be finished once
        assertEquals(409, answerRaw(s, id, 3, GOOD_HR).andReturn().getResponse().getStatus());
        assertEquals(409, send(post(BASE + "/" + id + "/finish"), s, Map.of()).andReturn().getResponse().getStatus());

        JsonNode done = detail(s, id);
        assertEquals("COMPLETED", done.get("status").asText());
        assertEquals(expected, done.get("result").get("overallScore").asInt());
        assertEquals(result.get("summary").asText(), done.get("result").get("summary").asText());
        assertFalse(done.get("finishedAt").isNull());
        assertEquals(3, done.get("answers").size());

        JsonNode list = body(as(get(BASE), s).andExpect(status().isOk()));
        assertEquals(1, list.size());
        JsonNode item = list.get(0);
        assertEquals(id, item.get("id").asLong());
        assertEquals("MIXED", item.get("kind").asText());
        assertEquals(expected, item.get("overallScore").asInt());
        assertEquals("COMPLETED", item.get("status").asText());
        assertEquals(3, item.get("answered").asInt());
        assertEquals(5, item.get("total").asInt());
        assertTrue(item.get("jobTitle").isNull());

        as(delete(BASE + "/" + id), s).andExpect(status().isNoContent());
        as(get(BASE + "/" + id), s).andExpect(status().isNotFound());
        assertEquals(0, body(as(get(BASE), s)).size());
        assertEquals(0, jdbc.queryForObject("select count(*) from mock_interview_answers where interview_id = ?", Integer.class, id));
        as(delete(BASE + "/" + id), s).andExpect(status().isNotFound());
    }

    @Test
    void anInProgressSessionCanBeResumedAndShowsNoResult() throws Exception {
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 3).get("id").asLong();
        answer(s, id, 0, GOOD_HR);
        JsonNode d = detail(s, id);
        assertEquals("IN_PROGRESS", d.get("status").asText());
        assertEquals(3, d.get("questions").size());
        assertEquals(1, d.get("answers").size());
        assertTrue(d.get("result").isNull());
        JsonNode list = body(as(get(BASE), s));
        assertEquals("IN_PROGRESS", list.get(0).get("status").asText());
        assertTrue(list.get(0).get("overallScore").isNull());
        assertEquals(1, list.get(0).get("answered").asInt());
    }

    @Test
    void finishingEarlyNeedsAtLeastOneAnswerAndCountsTheRestAsZero() throws Exception {
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "BEHAVIORAL", 4).get("id").asLong();
        assertEquals(409, send(post(BASE + "/" + id + "/finish"), s, Map.of()).andReturn().getResponse().getStatus());
        JsonNode f = answer(s, id, 2, GOOD_BEHAVIORAL);
        JsonNode r = finish(s, id);
        assertEquals((int) Math.round(f.get("score").asInt() * 100.0 / 40), r.get("overallScore").asInt());
        assertEquals(1, r.get("answered").asInt());
        assertEquals(4, r.get("total").asInt());
        assertTrue(r.get("summary").asText().contains("3 questions unanswered"), r.get("summary").asText());
    }

    @Test
    void historyIsTheLastTwentyNewestFirst() throws Exception {
        Account s = newStudent("Asha Rao", true);
        StudentProfile sp = studentProfiles.findByUserId(s.userId()).orElseThrow();
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < 22; i++) {
            MockInterview m = new MockInterview();
            m.setStudentId(sp.getId());
            m.setKind("HR");
            m.setStatus(MockInterview.COMPLETED);
            m.setOverallScore(i);
            m.setQuestionCount(3);
            m.setQuestionsJson("[]");
            ids.add(interviewRepo.saveAndFlush(m).getId());
        }
        JsonNode list = body(as(get(BASE), s).andExpect(status().isOk()));
        assertEquals(20, list.size());
        assertEquals(ids.get(21), list.get(0).get("id").asLong());
        assertEquals(ids.get(2), list.get(19).get("id").asLong());
    }

    // ---------------------------------------------------------------- jobs

    @Test
    void aTargetJobIsNamedAndFavoursItsSkills() throws Exception {
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java", "SQL"), List.of(), true);
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode session = body(startRaw(s, "TECHNICAL", 10, job).andExpect(status().isCreated()));
        assertEquals(job, session.get("jobId").asLong());
        assertEquals("Backend Engineer", session.get("jobTitle").asText());
        int favoured = 0;
        for (JsonNode q : session.get("questions")) {
            assertEquals("TECHNICAL", q.get("category").asText());
            String skill = q.get("skill").asText();
            if (skill.equals("java") || skill.equals("sql")) {
                favoured++;
            }
        }
        assertTrue(favoured >= 7, "favoured " + favoured);
        JsonNode list = body(as(get(BASE), s));
        assertEquals("Backend Engineer", list.get(0).get("jobTitle").asText());
    }

    @Test
    void aJobTheStudentCannotSeeIsNotFound() throws Exception {
        Account hr = newRecruiter();
        long draft = createJob(hr, "Secret Role", List.of("Java"), List.of(), false);
        Account s = newStudent("Asha Rao", true);
        assertEquals(404, startRaw(s, "HR", 3, draft).andReturn().getResponse().getStatus());
        assertEquals(404, startRaw(s, "HR", 3, 987654321L).andReturn().getResponse().getStatus());
        assertEquals(0, body(as(get(BASE), s)).size());
    }

    // ---------------------------------------------------------------- validation

    @Test
    void startValidation() throws Exception {
        Account s = newStudent("Asha Rao", true);
        for (String kind : new String[] {"", "QUIZ", "hr", "MIXED2"}) {
            ResultActions r = startRaw(s, kind, 5, null).andExpect(status().isBadRequest());
            assertTrue(errorText(r).contains("\"kind\""), errorText(r));
        }
        assertEquals(400, send(post(BASE), s, Map.of("count", 5)).andReturn().getResponse().getStatus());
        for (int count : new int[] {2, 11, 0, -1, 1000}) {
            ResultActions r = startRaw(s, "HR", count, null).andExpect(status().isBadRequest());
            assertTrue(errorText(r).contains("\"count\""), errorText(r));
        }
        assertEquals(400, send(post(BASE), s, Map.of("kind", "HR", "count", "five")).andReturn().getResponse().getStatus());
        // a count is optional: 5 questions by default
        assertEquals(5, start(s, "HR", null).get("questions").size());
        for (int count : new int[] {3, 10}) {
            assertEquals(count, start(s, "HR", count).get("questions").size());
            // keep under the limit of five sessions in progress
        }
    }

    @Test
    void answerValidationAndErrorsNeverEchoTheAnswer() throws Exception {
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 3).get("id").asLong();

        ResultActions blank = answerRaw(s, id, 0, "   \n\t ").andExpect(status().isBadRequest());
        assertTrue(errorText(blank).contains("\"answer\""));
        ResultActions tooLong = answerRaw(s, id, 0, SECRET + "x".repeat(3000)).andExpect(status().isBadRequest());
        assertFalse(errorText(tooLong).contains(SECRET), "error echoed the answer");
        assertTrue(errorText(tooLong).contains("3000"));
        answerRaw(s, id, 0, "x".repeat(3000)).andExpect(status().isOk());
        for (int bad : new int[] {-1, 3, 99}) {
            ResultActions r = answerRaw(s, id, bad, SECRET + " answer text").andExpect(status().isBadRequest());
            assertFalse(errorText(r).contains(SECRET));
        }
        assertEquals(400, send(post(BASE + "/" + id + "/answers"), s, Map.of("answer", SECRET)).andReturn().getResponse().getStatus());
        ResultActions noAnswer = send(post(BASE + "/" + id + "/answers"), s, Map.of("index", 0));
        assertEquals(400, noAnswer.andReturn().getResponse().getStatus());
        // malformed JSON containing the secret
        ResultActions malformed = mvc.perform(post(BASE + "/" + id + "/answers").cookie(s.cookie())
                .with(csrf())
                .contentType("application/json").content("{\"index\": 0, \"answer\": \"" + SECRET));
        assertEquals(400, malformed.andReturn().getResponse().getStatus());
        assertFalse(errorText(malformed).contains(SECRET));

        // finished session: 409 without the answer in it
        answer(s, id, 1, GOOD_HR);
        finish(s, id);
        ResultActions finished = answerRaw(s, id, 2, SECRET + " late answer").andExpect(status().isConflict());
        assertFalse(errorText(finished).contains(SECRET));
        assertTrue(errorText(finished).contains("finished"));
    }

    @Test
    void controlCharactersAreRemovedFromStoredAnswers() throws Exception {
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 3).get("id").asLong();
        answer(s, id, 0, "  Line one\u0007 with bell\r\nLine two\u0000  ");
        assertEquals("Line one with bell\nLine two", detail(s, id).get("answers").get(0).get("answer").asText());
    }

    // ---------------------------------------------------------------- ownership and roles

    @Test
    void anotherStudentCannotSeeAnswerFinishOrDeleteASession() throws Exception {
        Account owner = newStudent("Asha Rao", true);
        Account other = newStudent("Ravi Teja", true);
        long id = start(owner, "HR", 3).get("id").asLong();
        answer(owner, id, 0, SECRET + " " + GOOD_HR);

        for (ResultActions r : List.of(as(get(BASE + "/" + id), other), answerRaw(other, id, 0, SECRET + " intruder"),
                send(post(BASE + "/" + id + "/finish"), other, Map.of()), as(delete(BASE + "/" + id), other))) {
            String text = errorText(r);
            assertEquals(404, r.andReturn().getResponse().getStatus());
            assertFalse(text.contains(SECRET), text);
            assertTrue(text.contains("Interview not found."), text);
        }
        assertEquals(0, body(as(get(BASE), other)).size());
        // the owner's session is untouched
        JsonNode d = detail(owner, id);
        assertEquals("IN_PROGRESS", d.get("status").asText());
        assertEquals(1, d.get("answers").size());
        assertTrue(d.get("answers").get(0).get("answer").asText().startsWith(SECRET));
    }

    @Test
    void unknownIdsAreNotFound() throws Exception {
        Account s = newStudent("Asha Rao", true);
        as(get(BASE + "/987654321"), s).andExpect(status().isNotFound());
        assertEquals(404, answerRaw(s, 987654321L, 0, "hello there").andReturn().getResponse().getStatus());
        assertEquals(404, send(post(BASE + "/987654321/finish"), s, Map.of()).andReturn().getResponse().getStatus());
        as(delete(BASE + "/987654321"), s).andExpect(status().isNotFound());
        as(get(BASE + "/abc"), s).andExpect(status().isBadRequest());
    }

    @Test
    void onlyStudentsCanUseTheCoach() throws Exception {
        Account student = newStudent("Asha Rao", true);
        long id = start(student, "HR", 3).get("id").asLong();
        Account recruiter = newRecruiter();
        Account admin = newAdmin();
        for (Account other : List.of(recruiter, admin)) {
            assertEquals(403, startRaw(other, "HR", 3, null).andReturn().getResponse().getStatus());
            assertEquals(403, answerRaw(other, id, 0, "hello").andReturn().getResponse().getStatus());
            assertEquals(403, send(post(BASE + "/" + id + "/finish"), other, Map.of()).andReturn().getResponse().getStatus());
            as(get(BASE), other).andExpect(status().isForbidden());
            as(get(BASE + "/" + id), other).andExpect(status().isForbidden());
            as(delete(BASE + "/" + id), other).andExpect(status().isForbidden());
        }
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE + "/" + id)).andExpect(status().isUnauthorized());
        mvc.perform(post(BASE).with(csrf()).contentType("application/json").content(mapper.writeValueAsString(startBody("HR", 3, null))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void stateChangingCallsNeedTheCsrfToken() throws Exception {
        Account s = newStudent("Asha Rao", true);
        mvc.perform(post(BASE).cookie(s.cookie()).contentType("application/json").content(mapper.writeValueAsString(startBody("HR", 3, null))))
                .andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- limits

    @Test
    void atMostFiveSessionsInProgressOldOnesAndFinishedOnesDoNotCount() throws Exception {
        Account s = newStudent("Asha Rao", true);
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            ids.add(start(s, "HR", 3).get("id").asLong());
        }
        ResultActions sixth = startRaw(s, "HR", 3, null).andExpect(status().isConflict());
        assertTrue(errorText(sixth).contains("5 interviews in progress"), errorText(sixth));

        // finishing one frees a slot
        answer(s, ids.get(0), 0, GOOD_HR);
        finish(s, ids.get(0));
        long sixthId = start(s, "HR", 3).get("id").asLong();
        startRaw(s, "HR", 3, null).andExpect(status().isConflict());

        // deleting frees a slot too
        as(delete(BASE + "/" + sixthId), s).andExpect(status().isNoContent());
        start(s, "HR", 3);
        startRaw(s, "HR", 3, null).andExpect(status().isConflict());

        // sessions older than 24 hours no longer count (but stay in the history)
        assertEquals(6, ageSessionsHours(s, 25), "five in progress and one completed were aged");
        start(s, "HR", 3);
        assertEquals(7, body(as(get(BASE), s)).size());

        // another student has their own allowance
        Account other = newStudent("Ravi Teja", true);
        start(other, "HR", 3);
    }

    // ---------------------------------------------------------------- AI mode

    @Test
    void aiModeUsesTheModelAndSendsOnlyTheQuestionTheAnswerAndTheJobTitle() throws Exception {
        fake.configured = true;
        fake.completion = AI_JSON;
        Account hr = newRecruiter();
        long job = createJob(hr, "Backend Engineer", List.of("Java"), List.of(), true);
        Account s = newStudent("Asha Rao", true, "Java");
        JsonNode session = body(startRaw(s, "HR", 3, job).andExpect(status().isCreated()));
        assertEquals("AI", session.get("mode").asText());
        long id = session.get("id").asLong();
        String question = session.get("questions").get(0).get("text").asText();

        JsonNode f = answer(s, id, 0, GOOD_HR);
        assertEquals("AI", f.get("mode").asText());
        assertEquals(8, f.get("score").asInt());
        assertEquals("Specific and honest", f.get("strengths").get(0).asText());
        assertEquals("Add a number", f.get("improvements").get(0).asText());
        assertEquals("A model answer.", f.get("sampleAnswer").asText());
        assertEquals(1, fake.completeCalls);
        String sent = fake.lastCompleteUser;
        assertTrue(sent.contains(question));
        assertTrue(sent.contains(GOOD_HR));
        assertTrue(sent.contains("Backend Engineer"));
        assertFalse(sent.contains(s.email()));
        assertFalse(sent.contains("Asha"));
        assertFalse(fake.lastCompleteSystem.contains("Asha"));

        JsonNode d = detail(s, id);
        assertEquals("AI", d.get("mode").asText());
        assertEquals("AI", d.get("answers").get(0).get("mode").asText());
        assertEquals("A model answer.", d.get("answers").get(0).get("sampleAnswer").asText());
    }

    @Test
    void anyModelFailureFallsBackToTheBasicRubricAndNeverLogsTheAnswer() throws Exception {
        fake.configured = true;
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 10).get("id").asLong();

        Logger root = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        root.addAppender(appender);
        try {
            int index = 0;
            for (String junk : new String[] {"", "Sorry, I cannot help.", "{\"score\": \"high\"}", "{\"score\": 7}"}) {
                fake.completion = junk;
                JsonNode f = answer(s, id, index++, SECRET + " " + GOOD_HR);
                assertEquals("BASIC", f.get("mode").asText(), junk);
                assertTrue(f.get("score").asInt() >= 3);
            }
            for (RuntimeException failure : new RuntimeException[] {new AiException(AiException.Kind.UNREACHABLE, "provider down"),
                    new AiException(AiException.Kind.AUTH, "key rejected"), new IllegalStateException(SECRET)}) {
                fake.failComplete = failure;
                JsonNode f = answer(s, id, index++, SECRET + " " + GOOD_HR);
                assertEquals("BASIC", f.get("mode").asText());
            }
        } finally {
            root.detachAppender(appender);
        }
        for (ILoggingEvent e : appender.list) {
            assertFalse(e.getFormattedMessage().contains(SECRET), "the answer was logged: " + e.getFormattedMessage());
            assertFalse(e.getFormattedMessage().contains("final-year"), "the answer was logged");
        }
        assertEquals(7, detail(s, id).get("answers").size());
    }

    @Test
    void aiEvaluationsShareTheStudentsLimiterAndAnswer429WithoutStoringTheAnswer() throws Exception {
        fake.configured = true;
        fake.completion = AI_JSON;
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 10).get("id").asLong();
        for (int i = 0; i < AssistantRateLimiter.PER_MINUTE; i++) {
            answer(s, id, i % 10, GOOD_HR);
        }
        ResultActions limited = answerRaw(s, id, 5, SECRET + " one too many").andExpect(status().isTooManyRequests());
        String text = errorText(limited);
        assertTrue(text.contains("too quickly"), text);
        assertFalse(text.contains(SECRET));
        assertEquals(AssistantRateLimiter.PER_MINUTE, fake.completeCalls);
        // the refused answer was not stored
        for (JsonNode a : detail(s, id).get("answers")) {
            assertFalse(a.get("answer").asText().contains(SECRET));
        }
        // another student is not affected
        Account other = newStudent("Ravi Teja", true);
        long otherId = start(other, "HR", 3).get("id").asLong();
        answer(other, otherId, 0, GOOD_HR);
    }

    @Test
    void basicModeAnswersAreNotCountedAgainstTheAiLimit() throws Exception {
        Account s = newStudent("Asha Rao", true);
        long id = start(s, "HR", 10).get("id").asLong();
        for (int i = 0; i < AssistantRateLimiter.PER_MINUTE + 5; i++) {
            answer(s, id, i % 10, GOOD_HR);
        }
        assertEquals(0, limiter.usedToday(s.userId()));
        assertEquals(0, fake.completeCalls);
    }
}
