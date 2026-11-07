package com.campushire.ai;

import com.campushire.ai.AiClient.AiCancelledException;
import com.campushire.ai.AiClient.ChatTurn;
import com.campushire.dto.AssistantDtos.AssistantStatus;
import com.campushire.dto.AssistantDtos.ChatMessage;
import com.campushire.dto.AssistantDtos.ChatRequest;
import com.campushire.dto.AssistantDtos.DeltaEvent;
import com.campushire.dto.AssistantDtos.DoneEvent;
import com.campushire.dto.AssistantDtos.ErrorEvent;
import com.campushire.dto.AssistantDtos.MetaEvent;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.StudentProfile;
import com.campushire.exception.ApiException;
import com.campushire.exception.FieldIssue;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.StudentSkillRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.ProfileService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The student assistant. Everything that needs the database (validation, rate limit, the optional profile summary) happens on the
 * request thread; only the model call / answer streaming runs on a dedicated executor, so a slow provider never holds a servlet thread.
 * Chat content is never stored, never logged and never audited.
 */
@Service
@Slf4j
public class AssistantService {

    static final long EMITTER_TIMEOUT_MS = 5L * 60 * 1000;
    static final String REFUSAL_TEXT = "I can't help with that request. If you rephrase it, or ask about placements, studying or CampusHire, I'm happy to help.";
    static final String EMPTY_TEXT = "I could not come up with an answer to that. Could you rephrase your question?";

    private final AiClient ai;
    private final BasicAssistant basic;
    private final AssistantPromptBuilder prompts;
    private final AssistantRateLimiter limiter;
    private final ProfileService profileService;
    private final UserRepository users;
    private final StudentSkillRepository studentSkills;
    private final ProjectRepository projects;
    private final CertificationRepository certifications;
    private final ApplicationRepository applications;
    private final ObjectMapper mapper;
    private final AssistantExecutor executor;

    public AssistantService(AiClient ai, BasicAssistant basic, AssistantPromptBuilder prompts, AssistantRateLimiter limiter,
                            ProfileService profileService, UserRepository users, StudentSkillRepository studentSkills,
                            ProjectRepository projects, CertificationRepository certifications,
                            ApplicationRepository applications, ObjectMapper mapper, AssistantExecutor executor) {
        this.ai = ai;
        this.basic = basic;
        this.prompts = prompts;
        this.limiter = limiter;
        this.profileService = profileService;
        this.users = users;
        this.studentSkills = studentSkills;
        this.projects = projects;
        this.certifications = certifications;
        this.applications = applications;
        this.mapper = mapper;
        this.executor = executor;
    }

    // ------------------------------------------------------------------ status

    public AssistantStatus status(Long userId) {
        boolean aiMode = ai.isConfigured();
        return new AssistantStatus(aiMode ? "AI" : "BASIC", aiMode ? ai.model() : null, limiter.dailyLimit(), limiter.usedToday(userId));
    }

    // ------------------------------------------------------------------ chat

    /** Validates, rate limits and starts the stream. Failures before the stream starts are ordinary HTTP errors. */
    public SseEmitter chat(Long userId, ChatRequest req) {
        List<ChatTurn> turns = validate(req);
        AssistantRateLimiter.Decision decision = limiter.tryAcquire(userId);
        if (!decision.allowed()) {
            throw ApiException.tooManyRequests(limiter.message(decision));
        }
        boolean aiMode = ai.isConfigured();
        String system = null;
        if (aiMode) {
            String summary = Boolean.TRUE.equals(req.includeProfile()) ? profileSummary(userId) : null;
            system = prompts.build(req.page(), summary);
        }
        String previousQuestion = null;
        for (int i = turns.size() - 3; i >= 0; i--) {
            if (turns.get(i).isUser()) {
                previousQuestion = turns.get(i).content();
                break;
            }
        }
        Run run = new Run(new SseEmitter(EMITTER_TIMEOUT_MS), aiMode, system, turns, previousQuestion, req.page());
        try {
            executor.execute(run);
        } catch (RejectedExecutionException e) {
            throw ApiException.tooManyRequests("The assistant is busy right now. Please try again in a moment.");
        }
        return run.emitter;
    }

    /** Role order, content clean-up. Bean validation has already checked sizes and role names. */
    List<ChatTurn> validate(ChatRequest req) {
        if (req == null || req.messages() == null || req.messages().isEmpty()) {
            throw ApiException.badRequest("Send at least one message.", "messages");
        }
        List<ChatMessage> in = req.messages();
        if (in.size() > com.campushire.dto.AssistantDtos.MAX_MESSAGES) {
            throw ApiException.badRequest("A conversation can have at most 20 messages.", "messages");
        }
        List<FieldIssue> issues = new ArrayList<>();
        List<ChatTurn> out = new ArrayList<>();
        for (int i = 0; i < in.size(); i++) {
            ChatMessage m = in.get(i);
            String expected = i % 2 == 0 ? "user" : "assistant";
            if (m == null || !expected.equals(m.role())) {
                issues.add(new FieldIssue("messages[" + i + "].role", "roles must alternate, starting with user"));
                continue;
            }
            String content = cleanContent(m.content());
            if (content.isEmpty()) {
                issues.add(new FieldIssue("messages[" + i + "].content", "must not be empty"));
                continue;
            }
            out.add(new ChatTurn(expected, content));
        }
        if (issues.isEmpty() && !"user".equals(in.get(in.size() - 1).role())) {
            issues.add(new FieldIssue("messages", "the last message must be from the user"));
        }
        if (!issues.isEmpty()) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid conversation.", issues);
        }
        return out;
    }

    /**
     * Drops control characters (keeps newline and tab) and trims. Angle brackets are kept on purpose: students paste code such as
     * {@code a < b} or {@code List<String>}; the text only goes to the model and is never stored, echoed or rendered by the server.
     */
    static String cleanContent(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\r') {
                continue;
            }
            if (c == '\n' || c == '\t' || !Character.isISOControl(c)) {
                sb.append(c);
            }
        }
        return sb.toString().trim();
    }

    // ------------------------------------------------------------------ profile summary

    /** First name, department, graduation year, CGPA band, skill names and counts. Never email, phone, ids or resume text. */
    String profileSummary(Long userId) {
        StudentProfile p = profileService.requireStudent(userId);
        String fullName = users.findById(userId).map(u -> u.getFullName()).orElse(null);
        List<String> skills = studentSkills.findViews(p.getId()).stream().map(SkillResponse::name).toList();
        return prompts.summary(fullName, p.getDepartment(), p.getGraduationYear(), p.getCgpa(), skills,
                projects.countByStudentId(p.getId()), certifications.countByStudentId(p.getId()),
                applications.countByStudentId(p.getId()));
    }

    // ------------------------------------------------------------------ the streaming run

    private final class Run implements Runnable {
        final SseEmitter emitter;
        private final boolean aiMode;
        private final String system;
        private final List<ChatTurn> turns;
        private final String previousQuestion;
        private final String page;
        private final AtomicBoolean gone = new AtomicBoolean();
        private boolean sentText;

        Run(SseEmitter emitter, boolean aiMode, String system, List<ChatTurn> turns, String previousQuestion, String page) {
            this.emitter = emitter;
            this.aiMode = aiMode;
            this.system = system;
            this.turns = turns;
            this.previousQuestion = previousQuestion;
            this.page = page;
            emitter.onCompletion(() -> gone.set(true));
            emitter.onTimeout(() -> gone.set(true));
            emitter.onError(e -> gone.set(true));
        }

        @Override
        public void run() {
            String mode = aiMode ? "AI" : "BASIC";
            try {
                send("meta", new MetaEvent(mode, aiMode ? ai.model() : null));
                String stop;
                if (aiMode) {
                    stop = ai.streamChat(system, turns, text -> {
                        send("delta", new DeltaEvent(text));
                        sentText = true;
                    });
                    if ("refusal".equals(stop) && !sentText) {
                        send("delta", new DeltaEvent(REFUSAL_TEXT));
                    } else if (!sentText) {
                        send("delta", new DeltaEvent(EMPTY_TEXT));
                    }
                } else {
                    String last = turns.get(turns.size() - 1).content();
                    BasicAssistant.Answer answer = basic.answer(last, previousQuestion, page);
                    for (String piece : BasicAssistant.chunks(answer.text(), 48)) {
                        send("delta", new DeltaEvent(piece));
                    }
                    stop = "basic";
                }
                send("done", new DoneEvent(stop, mode));
                finish();
            } catch (AiCancelledException e) {
                finish(); // the browser went away; nothing to report
            } catch (AiException e) {
                fail(e.userMessage());
            } catch (RuntimeException e) {
                log.warn("Assistant run failed ({})", e.getClass().getSimpleName()); // class only: never message content
                fail("The assistant ran into a problem. Please try again.");
            }
        }

        private void send(String event, Object payload) {
            if (gone.get()) {
                throw new AiCancelledException();
            }
            try {
                emitter.send(SseEmitter.event().name(event).data(mapper.writeValueAsString(payload)));
            } catch (IOException | RuntimeException e) {
                gone.set(true);
                throw new AiCancelledException();
            }
        }

        private void fail(String message) {
            try {
                if (!gone.get()) {
                    emitter.send(SseEmitter.event().name("error").data(mapper.writeValueAsString(new ErrorEvent(message))));
                }
            } catch (IOException | RuntimeException ignored) {
                // client already gone
            }
            finish();
        }

        private void finish() {
            try {
                emitter.complete();
            } catch (RuntimeException ignored) {
                // already completed
            }
        }
    }
}
