package com.campushire.mockinterview;

import com.campushire.ai.AiClient;
import com.campushire.ai.AssistantRateLimiter;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.MockInterviewDtos;
import com.campushire.dto.MockInterviewDtos.AnswerFeedback;
import com.campushire.dto.MockInterviewDtos.AnswerRequest;
import com.campushire.dto.MockInterviewDtos.AnswerView;
import com.campushire.dto.MockInterviewDtos.FinishResult;
import com.campushire.dto.MockInterviewDtos.HistoryItem;
import com.campushire.dto.MockInterviewDtos.QuestionView;
import com.campushire.dto.MockInterviewDtos.SessionDetail;
import com.campushire.dto.MockInterviewDtos.SessionStart;
import com.campushire.dto.MockInterviewDtos.StartRequest;
import com.campushire.entity.MockInterview;
import com.campushire.entity.MockInterviewAnswer;
import com.campushire.entity.StudentProfile;
import com.campushire.exception.ApiException;
import com.campushire.repository.MockInterviewAnswerRepository;
import com.campushire.repository.MockInterviewRepository;
import com.campushire.service.ProfileService;
import com.campushire.service.StudentJobService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The mock interview coach (contract: docs/API_MOCK_INTERVIEW.md). A session belongs to one student and is only ever looked up by
 * (id, student of the logged-in user), so another student's session is simply "not found". Answers are stored with the session, are
 * never logged or put into an error message, and only leave the server for the model call in AI mode.
 */
@Service
public class MockInterviewService {

    public static final int MAX_IN_PROGRESS = 5;
    public static final Duration EXPIRY = Duration.ofHours(24);
    static final String NOT_FOUND = "Interview not found.";

    private final ProfileService profileService;
    private final StudentJobService studentJobs;
    private final MockInterviewPicker picker;
    private final MockInterviewRepository interviews;
    private final MockInterviewAnswerRepository answers;
    private final AnswerEvaluator evaluator;
    private final AiClient ai;
    private final AssistantRateLimiter limiter;
    private final ObjectMapper mapper;
    private final Supplier<Random> random;

    @Autowired
    public MockInterviewService(ProfileService profileService, StudentJobService studentJobs, MockInterviewPicker picker,
                                MockInterviewRepository interviews, MockInterviewAnswerRepository answers, AnswerEvaluator evaluator,
                                AiClient ai, AssistantRateLimiter limiter, ObjectMapper mapper) {
        this(profileService, studentJobs, picker, interviews, answers, evaluator, ai, limiter, mapper, ThreadLocalRandom::current);
    }

    /** For tests: the source of randomness is injected. */
    public MockInterviewService(ProfileService profileService, StudentJobService studentJobs, MockInterviewPicker picker,
                                MockInterviewRepository interviews, MockInterviewAnswerRepository answers, AnswerEvaluator evaluator,
                                AiClient ai, AssistantRateLimiter limiter, ObjectMapper mapper, Supplier<Random> random) {
        this.profileService = profileService;
        this.studentJobs = studentJobs;
        this.picker = picker;
        this.interviews = interviews;
        this.answers = answers;
        this.evaluator = evaluator;
        this.ai = ai;
        this.limiter = limiter;
        this.mapper = mapper;
        this.random = random;
    }

    // ------------------------------------------------------------------ start

    @Transactional
    public SessionStart start(Long userId, StartRequest req) {
        StudentProfile student = profileService.requireStudent(userId);
        int count = req.count() == null ? MockInterviewDtos.DEFAULT_QUESTIONS : req.count();

        Long jobId = null;
        String jobTitle = null;
        List<String> jobSkills = List.of();
        if (req.jobId() != null) {
            JobResponse job = studentJobs.detail(userId, req.jobId()).job(); // 404 for an unknown or invisible job, like the job page
            jobId = job.id();
            jobTitle = cut(job.title(), 200);
            jobSkills = new ArrayList<>(job.requiredSkills());
            jobSkills.addAll(job.preferredSkills());
        }

        long open = interviews.countByStudentIdAndStatusAndCreatedAtAfter(student.getId(), MockInterview.IN_PROGRESS,
                Instant.now().minus(EXPIRY));
        if (open >= MAX_IN_PROGRESS) {
            throw ApiException.conflict("You already have " + MAX_IN_PROGRESS
                    + " interviews in progress. Finish or delete one to start another.", null);
        }

        List<InterviewQuestion> picked = picker.pick(req.kind(), count, jobSkills, random.get());
        MockInterview row = new MockInterview();
        row.setStudentId(student.getId());
        row.setKind(req.kind());
        row.setJobId(jobId);
        row.setJobTitle(jobTitle);
        row.setMode(ai.isConfigured() ? "AI" : "BASIC");
        row.setQuestionCount(picked.size());
        row.setQuestionsJson(write(picked));
        MockInterview saved = interviews.saveAndFlush(row);
        return new SessionStart(saved.getId(), saved.getKind(), saved.getJobId(), saved.getJobTitle(), saved.getMode(), saved.getStatus(),
                views(picked), saved.getCreatedAt());
    }

    // ------------------------------------------------------------------ answer

    /**
     * Evaluates and stores one answer. The model call (AI mode) deliberately runs outside a database transaction so a slow provider
     * never holds a connection.
     */
    public AnswerFeedback answer(Long userId, Long id, AnswerRequest req) {
        StudentProfile student = profileService.requireStudent(userId);
        MockInterview session = owned(student, id);
        if (MockInterview.COMPLETED.equals(session.getStatus())) {
            throw ApiException.conflict("This interview is finished.", null);
        }
        List<InterviewQuestion> questions = readQuestions(session);
        int index = req.index();
        if (index < 0 || index >= questions.size()) {
            throw ApiException.badRequest("That question does not exist in this interview.", "index");
        }
        String clean = cleanAnswer(req.answer());
        if (clean.isEmpty()) {
            throw ApiException.badRequest("Write an answer first.", "answer");
        }
        InterviewQuestion question = questions.get(index);

        if (ai.isConfigured()) {
            AssistantRateLimiter.Decision d = limiter.tryAcquire(userId);
            if (!d.allowed()) {
                throw ApiException.tooManyRequests(limiter.message(d));
            }
        }
        AnswerEvaluator.Result result = evaluator.evaluate(question, clean, session.getJobTitle());
        BasicRubric.Evaluation e = result.evaluation();
        AnswerFeedback feedback = new AnswerFeedback(index, e.score(), e.strengths(), e.improvements(), e.sampleAnswer(), result.mode());
        store(session, index, question, clean, feedback);
        return feedback;
    }

    private void store(MockInterview session, int index, InterviewQuestion question, String answer, AnswerFeedback feedback) {
        MockInterviewAnswer row = answers.findByInterviewIdAndQuestionIndex(session.getId(), index).orElseGet(() -> {
            MockInterviewAnswer a = new MockInterviewAnswer();
            a.setInterviewId(session.getId());
            a.setQuestionIndex(index);
            return a;
        });
        row.setQuestionText(cut(question.text(), 500));
        row.setCategory(question.type());
        row.setAnswer(answer);
        row.setScore(feedback.score());
        row.setFeedbackJson(write(feedback));
        answers.saveAndFlush(row);
    }

    // ------------------------------------------------------------------ finish

    @Transactional
    public FinishResult finish(Long userId, Long id) {
        StudentProfile student = profileService.requireStudent(userId);
        MockInterview session = owned(student, id);
        if (MockInterview.COMPLETED.equals(session.getStatus())) {
            throw ApiException.conflict("This interview is already finished.", null);
        }
        List<MockInterviewAnswer> rows = answers.findByInterviewIdOrderByQuestionIndexAsc(session.getId());
        if (rows.isEmpty()) {
            throw ApiException.conflict("Answer at least one question before finishing.", null);
        }
        List<InterviewQuestion> questions = readQuestions(session);
        List<InterviewResultBuilder.Scored> scored = new ArrayList<>();
        for (MockInterviewAnswer a : rows) {
            AnswerFeedback f = readFeedback(a);
            scored.add(new InterviewResultBuilder.Scored(a.getQuestionIndex(), a.getScore(), f == null ? List.of() : f.improvements()));
        }
        FinishResult result = InterviewResultBuilder.build(session.getId(), questions, scored);
        session.setStatus(MockInterview.COMPLETED);
        session.setOverallScore(result.overallScore());
        session.setResultJson(write(result));
        session.setFinishedAt(Instant.now());
        interviews.saveAndFlush(session);
        return result;
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public List<HistoryItem> list(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<MockInterview> rows = interviews.findTop20ByStudentIdOrderByCreatedAtDescIdDesc(student.getId());
        Map<Long, Integer> answered = new HashMap<>();
        if (!rows.isEmpty()) {
            for (Object[] r : interviews.countAnswers(rows.stream().map(MockInterview::getId).toList())) {
                answered.put((Long) r[0], ((Number) r[1]).intValue());
            }
        }
        List<HistoryItem> out = new ArrayList<>();
        for (MockInterview m : rows) {
            out.add(new HistoryItem(m.getId(), m.getKind(), m.getJobTitle(), m.getOverallScore(), m.getStatus(),
                    answered.getOrDefault(m.getId(), 0), m.getQuestionCount(), m.getCreatedAt()));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public SessionDetail get(Long userId, Long id) {
        StudentProfile student = profileService.requireStudent(userId);
        MockInterview m = owned(student, id);
        List<AnswerView> views = new ArrayList<>();
        for (MockInterviewAnswer a : answers.findByInterviewIdOrderByQuestionIndexAsc(m.getId())) {
            AnswerFeedback f = readFeedback(a);
            views.add(new AnswerView(a.getQuestionIndex(), a.getAnswer(), a.getScore(), f == null ? List.of() : f.strengths(),
                    f == null ? List.of() : f.improvements(), f == null ? null : f.sampleAnswer(), f == null ? m.getMode() : f.mode()));
        }
        FinishResult result = null;
        if (MockInterview.COMPLETED.equals(m.getStatus()) && m.getResultJson() != null) {
            try {
                result = mapper.readValue(m.getResultJson(), FinishResult.class);
            } catch (JsonProcessingException | RuntimeException e) {
                result = null;
            }
        }
        return new SessionDetail(m.getId(), m.getKind(), m.getJobId(), m.getJobTitle(), m.getMode(), m.getStatus(),
                views(readQuestions(m)), views, result, m.getCreatedAt(), m.getFinishedAt());
    }

    @Transactional
    public void delete(Long userId, Long id) {
        StudentProfile student = profileService.requireStudent(userId);
        MockInterview m = owned(student, id);
        answers.deleteByInterview(m.getId());
        interviews.delete(m);
        interviews.flush();
    }

    // ------------------------------------------------------------------ helpers

    private MockInterview owned(StudentProfile student, Long id) {
        return interviews.findByIdAndStudentId(id, student.getId()).orElseThrow(() -> ApiException.notFound(NOT_FOUND));
    }

    static List<QuestionView> views(List<InterviewQuestion> questions) {
        List<QuestionView> out = new ArrayList<>();
        for (int i = 0; i < questions.size(); i++) {
            InterviewQuestion q = questions.get(i);
            out.add(new QuestionView(i, q.text(), q.type(), q.skill(), q.tip()));
        }
        return out;
    }

    /** Control characters removed (new lines and tabs kept), line endings normalised and the ends trimmed. The text is never altered otherwise. */
    static String cleanAnswer(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replace("\r\n", "\n").replace('\r', '\n').replaceAll("[\\p{Cntrl}&&[^\\n\\t]]", "").strip();
    }

    private static String cut(String s, int max) {
        if (s == null) {
            return null;
        }
        String t = s.replaceAll("[\\p{Cntrl}]", " ").trim();
        return t.length() > max ? t.substring(0, max).trim() : t;
    }

    private List<InterviewQuestion> readQuestions(MockInterview m) {
        try {
            return mapper.readValue(m.getQuestionsJson(), new TypeReference<List<InterviewQuestion>>() { });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("A stored interview could not be read", e);
        }
    }

    private AnswerFeedback readFeedback(MockInterviewAnswer a) {
        try {
            return mapper.readValue(a.getFeedbackJson(), AnswerFeedback.class);
        } catch (JsonProcessingException | RuntimeException e) {
            return null;
        }
    }

    private String write(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise an interview", e);
        }
    }
}
