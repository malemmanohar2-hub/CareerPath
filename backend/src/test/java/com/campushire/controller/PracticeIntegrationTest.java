package com.campushire.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.User;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.QuestionBankService;
import com.campushire.service.QuestionBankService.BankQuestion;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** Student aptitude practice: topics, a shuffled session with no answer keys, and server-side marking. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PracticeIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder encoder;
    @Autowired QuestionBankService bank;

    private Cookie login(RoleName role) throws Exception {
        String email = role.name().toLowerCase() + UUID.randomUUID().toString().substring(0, 8) + "@campushire.test";
        User u = new User();
        u.setRole(roles.findByName(role).orElseThrow());
        u.setEmail(email);
        u.setFullName("Test " + role);
        u.setPasswordHash(encoder.encode(PW));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        users.saveAndFlush(u);
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("email", email, "password", PW))))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
    }

    private ResultActions postJson(String url, Cookie who, Object body) throws Exception {
        MockHttpServletRequestBuilder b = post(url)
                .cookie(who).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        return mvc.perform(b);
    }

    private JsonNode json(ResultActions r) throws Exception {
        return mapper.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private JsonNode session(Cookie student, Object body) throws Exception {
        return json(postJson("/api/students/practice/sessions", student, body).andExpect(status().isOk()));
    }

    private Map<String, BankQuestion> bankById() {
        Map<String, BankQuestion> m = new HashMap<>();
        bank.bank().questions().forEach(q -> m.put(q.id(), q));
        return m;
    }

    private static List<String> correctLabels(BankQuestion q) {
        return q.options().stream().filter(QuestionBankService.BankOption::correct).map(QuestionBankService.BankOption::label).toList();
    }

    // ---------------------------------------------------------------- topics

    @Test
    void topicsListEveryAreaWithCounts() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        JsonNode topics = json(mvc.perform(get("/api/students/practice/topics").cookie(student)).andExpect(status().isOk()));
        assertEquals(QuestionBankService.TOPICS.size(), topics.size());
        int total = 0;
        for (JsonNode t : topics) {
            assertTrue(QuestionBankService.TOPICS.contains(t.get("topic").asText()));
            assertEquals(t.get("total").asInt(), t.get("medium").asInt() + t.get("hard").asInt());
            assertTrue(t.get("subtopics").size() > 0);
            total += t.get("total").asInt();
        }
        assertEquals(bank.bank().questions().size(), total);
    }

    // ---------------------------------------------------------------- sessions

    @Test
    void aSessionHasTheRequestedShapeAndNeverCarriesAnswersOrExplanations() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        String raw = postJson("/api/students/practice/sessions", student,
                Map.of("topics", List.of("Quantitative Aptitude"), "count", 10, "difficulty", "ANY"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(raw.contains("\"correct\""), "no answer flags in a session");
        assertFalse(raw.contains("\"explanation\""), "no explanations in a session");
        JsonNode qs = mapper.readTree(raw).get("questions");
        assertEquals(10, qs.size());
        Map<String, BankQuestion> byId = bankById();
        Set<String> ids = new HashSet<>();
        for (JsonNode q : qs) {
            assertTrue(ids.add(q.get("id").asText()), "no duplicate questions");
            BankQuestion b = byId.get(q.get("id").asText());
            assertEquals("Quantitative Aptitude", q.get("topic").asText());
            assertEquals(b.prompt(), q.get("prompt").asText());
            assertEquals(b.options().size(), q.get("options").size());
            q.get("options").forEach(o -> assertEquals(1, o.size(), "options carry the label only"));
        }
    }

    @Test
    void theDifficultyAndTopicFiltersApplyAndQuestionsAreShuffled() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        Map<String, BankQuestion> byId = bankById();
        JsonNode medium = session(student, Map.of("topics", List.of("Logical Reasoning", "Verbal Ability"), "count", 15, "difficulty", "medium"));
        for (JsonNode q : medium.get("questions")) {
            assertEquals("MEDIUM", byId.get(q.get("id").asText()).difficulty());
            assertTrue(Set.of("Logical Reasoning", "Verbal Ability").contains(q.get("topic").asText()));
        }
        // empty topics means every topic; two draws of 30 are very unlikely to be identical lists
        List<String> first = new ArrayList<>();
        session(student, Map.of("topics", List.of(), "count", 30, "difficulty", "ANY")).get("questions").forEach(q -> first.add(q.get("id").asText()));
        List<String> second = new ArrayList<>();
        session(student, Map.of("count", 30)).get("questions").forEach(q -> second.add(q.get("id").asText()));
        assertEquals(30, first.size());
        assertEquals(30, second.size());
        assertNotEquals(first, second);
    }

    @Test
    void aSmallPoolReturnsWhatExists() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        long hardInTopic = bank.bank().questions().stream().filter(q -> q.topic().equals("Verbal Ability") && q.difficulty().equals("HARD")).count();
        JsonNode r = session(student, Map.of("topics", List.of("Verbal Ability"), "count", 30, "difficulty", "HARD"));
        assertEquals(Math.min(30, hardInTopic), r.get("questions").size());
    }

    @Test
    void sessionInputIsValidated() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        for (int bad : new int[] {0, 4, 31, 500, -1}) {
            postJson("/api/students/practice/sessions", student, Map.of("count", bad)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.fieldErrors[0].field").value("count"));
        }
        postJson("/api/students/practice/sessions", student, Map.of("count", 10, "difficulty", "EASY")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("difficulty"));
        postJson("/api/students/practice/sessions", student, Map.of("count", 10, "topics", List.of("Astrology"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("topics"));
        mvc.perform(post("/api/students/practice/sessions").cookie(student)
                .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"count\":\"many\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/students/practice/sessions").cookie(student)
                .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("")).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- check

    @Test
    void checkMarksExactSetsOnlyAndReviewsEveryQuestion() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        Map<String, BankQuestion> byId = bankById();
        JsonNode qs = session(student, Map.of("count", 10, "difficulty", "ANY")).get("questions");
        List<Map<String, Object>> answers = new ArrayList<>();
        int expected = 0;
        int max = 0;
        int right = 0;
        int answered = 0;
        for (int i = 0; i < qs.size(); i++) {
            BankQuestion b = byId.get(qs.get(i).get("id").asText());
            max += b.marks();
            List<String> selected;
            if (i < 4) { // exactly right
                selected = correctLabels(b);
                expected += b.marks();
                right++;
                answered++;
            } else if (i < 7) { // a wrong choice: an option that is not correct (single) or only part of the right set (multiple)
                List<String> c = correctLabels(b);
                selected = c.size() > 1 ? List.of(c.get(0))
                        : List.of(b.options().stream().filter(o -> !o.correct()).findFirst().orElseThrow().label());
                answered++;
            } else { // skipped
                selected = List.of();
            }
            answers.add(Map.of("questionId", b.id(), "selected", selected));
        }
        JsonNode res = json(postJson("/api/students/practice/check", student, Map.of("answers", answers)).andExpect(status().isOk()));
        assertEquals(expected, res.get("score").asInt());
        assertEquals(max, res.get("max").asInt());
        assertEquals(right, res.get("correctCount").asInt());
        assertEquals(answered, res.get("answered").asInt());
        assertEquals(10, res.get("total").asInt());
        assertEquals(Math.round(expected * 10000.0 / max) / 100.0, res.get("percent").asDouble(), 0.011);
        assertEquals(10, res.get("items").size());
        for (int i = 0; i < 10; i++) {
            JsonNode item = res.get("items").get(i);
            BankQuestion b = byId.get(item.get("questionId").asText());
            assertEquals(b.explanation(), item.get("explanation").asText());
            assertEquals(i < 4, item.get("correct").asBoolean());
            assertEquals(i >= 7, item.get("skipped").asBoolean());
            assertEquals(i < 4 ? b.marks() : 0, item.get("awarded").asInt());
            for (JsonNode o : item.get("options")) {
                boolean isCorrect = b.options().stream().anyMatch(x -> x.label().equals(o.get("label").asText()) && x.correct());
                assertEquals(isCorrect, o.get("correct").asBoolean());
            }
        }
        int topicScoreSum = 0;
        int topicMaxSum = 0;
        for (JsonNode t : res.get("byTopic")) {
            topicScoreSum += t.get("score").asInt();
            topicMaxSum += t.get("max").asInt();
        }
        assertEquals(expected, topicScoreSum);
        assertEquals(max, topicMaxSum);
    }

    @Test
    void aMultipleAnswerQuestionNeedsTheWholeSet() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        BankQuestion multi = bank.bank().questions().stream().filter(q -> q.kind().equals("MULTIPLE") && correctLabels(q).size() > 1).findFirst().orElse(null);
        if (multi == null) {
            return; // the bank has no multi-answer question with two correct options
        }
        List<String> all = correctLabels(multi);
        JsonNode partial = json(postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", multi.id(), "selected", List.of(all.get(0)))))).andExpect(status().isOk()));
        assertEquals(0, partial.get("score").asInt());
        JsonNode extra = json(postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", multi.id(), "selected",
                        multi.options().stream().map(o -> o.label()).toList())))).andExpect(status().isOk()));
        assertEquals(0, extra.get("score").asInt());
        JsonNode full = json(postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", multi.id(), "selected", all)))).andExpect(status().isOk()));
        assertEquals(multi.marks(), full.get("score").asInt());
        assertEquals(100.0, full.get("percent").asDouble(), 0.001);
    }

    @Test
    void unknownQuestionIdsAreIgnoredAndDuplicatesCountOnce() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        BankQuestion q = bank.bank().questions().get(0);
        JsonNode res = json(postJson("/api/students/practice/check", student, Map.of("answers", List.of(
                Map.of("questionId", "NOPE-999", "selected", List.of("x")),
                Map.of("questionId", q.id(), "selected", correctLabels(q)),
                Map.of("questionId", q.id(), "selected", List.of("something else"))))).andExpect(status().isOk()));
        assertEquals(1, res.get("total").asInt());
        assertEquals(q.marks(), res.get("score").asInt());
        JsonNode none = json(postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", "NOPE-999", "selected", List.of())))).andExpect(status().isOk()));
        assertEquals(0, none.get("total").asInt());
        assertEquals(0, none.get("max").asInt());
        assertEquals(0.0, none.get("percent").asDouble(), 0.0001);
    }

    @Test
    void checkInputIsValidated() throws Exception {
        Cookie student = login(RoleName.STUDENT);
        BankQuestion q = bank.bank().questions().get(0);
        postJson("/api/students/practice/check", student, Map.of("answers", List.of())).andExpect(status().isBadRequest());
        postJson("/api/students/practice/check", student, Map.of()).andExpect(status().isBadRequest());
        List<Map<String, Object>> tooMany = new ArrayList<>();
        for (int i = 0; i < 61; i++) {
            tooMany.add(Map.of("questionId", q.id(), "selected", List.of()));
        }
        postJson("/api/students/practice/check", student, Map.of("answers", tooMany)).andExpect(status().isBadRequest());
        postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", q.id(), "selected", List.of("x".repeat(501)))))).andExpect(status().isBadRequest());
        postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", "x".repeat(41), "selected", List.of())))).andExpect(status().isBadRequest());
        postJson("/api/students/practice/check", student,
                Map.of("answers", List.of(Map.of("questionId", q.id(), "selected", List.of("a", "b", "c", "d", "e", "f", "g"))))).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- who may use it

    @Test
    void onlyStudentsCanPractice() throws Exception {
        Map<String, Object> session = Map.of("count", 5);
        Map<String, Object> check = Map.of("answers", List.of(Map.of("questionId", "QA-001", "selected", List.of())));
        for (RoleName role : new RoleName[] {RoleName.RECRUITER, RoleName.ADMIN}) {
            Cookie who = login(role);
            mvc.perform(get("/api/students/practice/topics").cookie(who)).andExpect(status().isForbidden());
            postJson("/api/students/practice/sessions", who, session).andExpect(status().isForbidden());
            postJson("/api/students/practice/check", who, check).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/students/practice/topics")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/students/practice/sessions").with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
    }
}
