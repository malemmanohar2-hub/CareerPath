package com.campushire.service;

import com.campushire.dto.ExamDtos.AnswerAck;
import com.campushire.dto.ExamDtos.AnswerRequest;
import com.campushire.dto.ExamDtos.ExamPaper;
import com.campushire.dto.ExamDtos.PaperOption;
import com.campushire.dto.ExamDtos.PaperQuestion;
import com.campushire.dto.ExamDtos.StudentExamDetail;
import com.campushire.dto.ExamDtos.StudentExamRow;
import com.campushire.dto.ExamDtos.ViolationAck;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAnswer;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.ExamOption;
import com.campushire.entity.ExamQuestion;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.exception.ApiException;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.ExamAnswerRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamOptionRepository;
import com.campushire.repository.ExamQuestionRepository;
import com.campushire.repository.ExamRepository;
import com.campushire.repository.JobRepository;
import com.campushire.util.TimeFormat;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The student's side of an exam. Everything is scoped to the signed-in student's own attempt, the clock is the
 * server's, and the correct answers never leave the server. Business-rule refusals do not roll back, because the
 * work done just before them (for example submitting an attempt whose time ran out) must be kept.
 */
@Service
@RequiredArgsConstructor
@Transactional(noRollbackFor = ApiException.class)
public class StudentExamService {

    /** A save that arrives a moment after the deadline (network delay) is still accepted. */
    private static final Duration GRACE = Duration.ofSeconds(3);
    private static final int MAX_TAB_SWITCHES = 1000;
    /** Field name the client looks for to tell "time is up" from any other conflict. */
    public static final String TIME_UP_FIELD = "examTimeUp";

    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone;

    private final ProfileService profileService;
    private final ExamAttemptService attemptService;
    private final ExamRepository exams;
    private final ExamQuestionRepository questions;
    private final ExamOptionRepository options;
    private final ExamAnswerRepository answers;
    private final ExamAttemptRepository attempts;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final AuditService audit;

    private record Owned(StudentProfile student, ExamAttempt attempt, Exam exam, Application app) {}

    // ------------------------------------------------------------------ read

    public List<StudentExamRow> list(Long userId) {
        StudentProfile student = profileService.requireStudent(userId);
        List<ExamAttempt> mine = attempts.findByStudentId(student.getId());
        if (mine.isEmpty()) {
            return List.of();
        }
        Map<Long, Exam> examMap = exams.findAllById(mine.stream().map(ExamAttempt::getExamId).distinct().toList()).stream()
                .collect(Collectors.toMap(Exam::getId, Function.identity()));
        Map<Long, Application> appMap = applications.findAllById(mine.stream().map(ExamAttempt::getApplicationId).toList()).stream()
                .collect(Collectors.toMap(Application::getId, Function.identity()));
        List<StudentExamRow> rows = new java.util.ArrayList<>();
        for (ExamAttempt a : mine) {
            attemptService.expireIfDue(a);
            Exam e = examMap.get(a.getExamId());
            Application app = appMap.get(a.getApplicationId());
            if (e == null || e.getStatus() == ExamStatus.DRAFT || hiddenFromStudent(a, app)) {
                continue;
            }
            rows.add(row(e, a));
        }
        rows.sort(Comparator.comparing(StudentExamRow::closesAt));
        return rows;
    }

    public StudentExamDetail get(Long userId, Long examId) {
        Owned o = own(userId, examId);
        attemptService.expireIfDue(o.attempt());
        if (hiddenFromStudent(o.attempt(), o.app())) {
            throw ApiException.notFound("Exam not found.");
        }
        return detail(o);
    }

    // ------------------------------------------------------------------ take

    public ExamPaper start(Long userId, Long examId) {
        Owned o = own(userId, examId);
        ExamAttempt a = attemptService.lockFresh(o.attempt().getId());
        Exam exam = o.exam();
        // Whole seconds, because that is all the database keeps: the deadline must read the same on every call.
        Instant now = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        if (exam.getStatus() != ExamStatus.PUBLISHED && a.getStatus() != AttemptStatus.SUBMITTED) {
            throw ApiException.conflict("This exam is closed.", null);
        }
        switch (a.getStatus()) {
            case SUBMITTED -> throw ApiException.conflict("You have already submitted this exam.", null);
            case ABSENT -> throw ApiException.conflict("The exam closed before you started, so you were marked absent. Contact the recruiter if this is a mistake.", null);
            case IN_PROGRESS -> {
                if (attemptService.expireIfDue(a)) {
                    throw ApiException.conflict("Your time ran out, so your answers were submitted automatically.", TIME_UP_FIELD);
                }
                return paper(exam, a);
            }
            case NOT_STARTED -> { }
        }
        if (!com.campushire.service.ExamAssignmentService.ELIGIBLE.contains(o.app().getStatus())) {
            throw ApiException.conflict("Your application is no longer in the process, so you cannot take this exam.", null);
        }
        if (now.isBefore(exam.getOpensAt())) {
            throw ApiException.conflict("The exam has not opened yet. It opens on " + TimeFormat.when(exam.getOpensAt(), displayZone) + ".", null);
        }
        if (!now.isBefore(exam.getClosesAt())) {
            throw ApiException.conflict("The exam window has closed.", null);
        }
        if (questions.findByExamIdOrderByPositionAscIdAsc(exam.getId()).isEmpty()) {
            throw ApiException.conflict("This exam has no questions yet. Contact the recruiter.", null);
        }
        Instant deadline = now.plus(Duration.ofMinutes(exam.getDurationMinutes()));
        if (deadline.isAfter(exam.getClosesAt())) {
            deadline = exam.getClosesAt();
        }
        a.setStatus(AttemptStatus.IN_PROGRESS);
        a.setStartedAt(now);
        a.setDeadlineAt(deadline);
        attempts.saveAndFlush(a);
        audit.log(userId, "EXAM_STARTED", "EXAM", exam.getId(), null);
        return paper(exam, a);
    }

    public AnswerAck saveAnswer(Long userId, Long examId, AnswerRequest r) {
        Owned o = own(userId, examId);
        ExamAttempt a = attemptService.lockFresh(o.attempt().getId());
        if (a.getStatus() != AttemptStatus.IN_PROGRESS) {
            throw ApiException.conflict("This exam is no longer in progress.", null);
        }
        Instant now = Instant.now();
        if (!now.isBefore(a.getDeadlineAt().plus(GRACE))) {
            attemptService.submit(a.getId(), true);
            throw ApiException.conflict("Time is up. Your answers were submitted.", TIME_UP_FIELD);
        }
        ExamQuestion q = questions.findByExamIdOrderByPositionAscIdAsc(o.exam().getId()).stream()
                .filter(x -> x.getId().equals(r.questionId())).findFirst()
                .orElseThrow(() -> ApiException.badRequest("That question is not part of this exam.", "questionId"));
        Set<Long> chosen = new LinkedHashSet<>(r.optionIds() == null ? List.of() : r.optionIds());
        Set<Long> valid = options.findByQuestionIdInOrderByPositionAscIdAsc(List.of(q.getId())).stream()
                .map(ExamOption::getId).collect(Collectors.toSet());
        if (!valid.containsAll(chosen)) {
            throw ApiException.badRequest("One of the chosen options does not belong to this question.", "optionIds");
        }
        if ("SINGLE".equals(q.getKind()) && chosen.size() > 1) {
            throw ApiException.badRequest("This question allows only one answer.", "optionIds");
        }
        ExamAnswer an = answers.findByAttemptIdAndQuestionId(a.getId(), q.getId()).orElseGet(() -> {
            ExamAnswer n = new ExamAnswer();
            n.setAttemptId(a.getId());
            n.setQuestionId(q.getId());
            return n;
        });
        an.setSelected(ExamGrader.join(chosen));
        answers.save(an);
        return new AnswerAck(a.getDeadlineAt(), now);
    }

    public ViolationAck violation(Long userId, Long examId, String type) {
        if (!"TAB_SWITCH".equals(type)) {
            throw ApiException.badRequest("Unknown event type.", "type");
        }
        Owned o = own(userId, examId);
        ExamAttempt a = attemptService.lockFresh(o.attempt().getId());
        if (a.getStatus() == AttemptStatus.IN_PROGRESS && a.getTabSwitches() < MAX_TAB_SWITCHES) {
            a.setTabSwitches(a.getTabSwitches() + 1);
            attempts.save(a);
        }
        return new ViolationAck(a.getTabSwitches());
    }

    /** Idempotent: submitting twice returns the same result. */
    public StudentExamDetail submit(Long userId, Long examId) {
        Owned o = own(userId, examId);
        ExamAttempt a = attemptService.lockFresh(o.attempt().getId());
        switch (a.getStatus()) {
            case NOT_STARTED -> throw ApiException.conflict("You have not started this exam.", null);
            case ABSENT -> throw ApiException.conflict("The exam closed before you started.", null);
            case IN_PROGRESS -> {
                boolean late = !Instant.now().isBefore(a.getDeadlineAt());
                attemptService.submit(a.getId(), late);
                audit.log(userId, "EXAM_SUBMITTED", "EXAM", o.exam().getId(), null);
            }
            case SUBMITTED -> { }
        }
        return detail(new Owned(o.student(), attempts.findById(a.getId()).orElseThrow(), o.exam(), o.app()));
    }

    // ------------------------------------------------------------------ internals

    private Owned own(Long userId, Long examId) {
        StudentProfile student = profileService.requireStudent(userId);
        ExamAttempt a = attempts.findByExamIdAndStudentId(examId, student.getId()).orElseThrow(() -> ApiException.notFound("Exam not found."));
        Exam e = exams.findById(examId).orElseThrow(() -> ApiException.notFound("Exam not found."));
        if (e.getStatus() == ExamStatus.DRAFT) {
            throw ApiException.notFound("Exam not found.");
        }
        Application app = applications.findById(a.getApplicationId()).orElseThrow(() -> ApiException.notFound("Exam not found."));
        return new Owned(student, a, e, app);
    }

    /** A candidate who was rejected or withdrew before taking the exam no longer sees it. */
    private static boolean hiddenFromStudent(ExamAttempt a, Application app) {
        return a.getStatus() == AttemptStatus.NOT_STARTED && (app == null || !ExamAssignmentService.ELIGIBLE.contains(app.getStatus()));
    }

    private static String state(Exam e, ExamAttempt a, Instant now) {
        return switch (a.getStatus()) {
            case SUBMITTED -> "SUBMITTED";
            case ABSENT -> "MISSED";
            case IN_PROGRESS -> "IN_PROGRESS";
            case NOT_STARTED -> now.isBefore(e.getOpensAt()) ? "UPCOMING"
                    : e.getStatus() == ExamStatus.PUBLISHED && now.isBefore(e.getClosesAt()) ? "OPEN" : "MISSED";
        };
    }

    private int[] totals(Long examId) {
        for (Object[] r : questions.totals(List.of(examId))) {
            return new int[]{((Number) r[1]).intValue(), ((Number) r[2]).intValue()};
        }
        return new int[]{0, 0};
    }

    private StudentExamRow row(Exam e, ExamAttempt a) {
        Job job = jobs.findById(e.getJobId()).orElseThrow();
        Company company = companies.findById(job.getCompanyId()).orElseThrow();
        int[] t = totals(e.getId());
        boolean done = a.getStatus() == AttemptStatus.SUBMITTED;
        return new StudentExamRow(e.getId(), a.getId(), job.getId(), job.getTitle(), company.getName(), e.getTitle(), e.getDurationMinutes(), t[0], t[1],
                e.getPassPercent(), e.getOpensAt(), e.getClosesAt(), state(e, a, Instant.now()), a.getStartedAt(), a.getDeadlineAt(), a.getSubmittedAt(),
                done ? a.getScore() : null, done ? a.getMaxScore() : null, done ? a.getPercent() : null, done ? a.getPassed() : null);
    }

    private StudentExamDetail detail(Owned o) {
        StudentExamRow r = row(o.exam(), o.attempt());
        return new StudentExamDetail(r.examId(), r.attemptId(), r.jobId(), r.jobTitle(), r.companyName(), r.title(), r.durationMinutes(), r.questionCount(),
                r.totalMarks(), r.passPercent(), r.opensAt(), r.closesAt(), r.state(), r.startedAt(), r.deadlineAt(), r.submittedAt(), r.score(),
                r.maxScore(), r.percent(), r.passed(), o.exam().getInstructions(), o.exam().getNegativeMarking(), o.app().getStatus().name());
    }

    /** The paper as this student sees it: their own order, no correct flags. */
    private ExamPaper paper(Exam exam, ExamAttempt a) {
        List<ExamQuestion> qs = questions.findByExamIdOrderByPositionAscIdAsc(exam.getId());
        Map<Long, List<ExamOption>> opts = options.findByQuestionIdInOrderByPositionAscIdAsc(qs.stream().map(ExamQuestion::getId).toList()).stream()
                .collect(Collectors.groupingBy(ExamOption::getQuestionId));
        if (exam.isShuffle()) {
            qs = ExamGrader.shuffled(qs, a.getSeed());
        }
        List<PaperQuestion> out = new java.util.ArrayList<>();
        for (ExamQuestion q : qs) {
            List<ExamOption> os = opts.getOrDefault(q.getId(), List.of());
            if (exam.isShuffle()) {
                os = ExamGrader.shuffled(os, a.getSeed() * 31 + q.getId());
            }
            out.add(new PaperQuestion(q.getId(), q.getTopic(), q.getPrompt(), q.getKind(), q.getMarks(),
                    os.stream().map(o -> new PaperOption(o.getId(), o.getLabel())).toList()));
        }
        Map<Long, List<Long>> saved = new LinkedHashMap<>();
        for (ExamAnswer an : answers.findByAttemptId(a.getId())) {
            Set<Long> ids = ExamGrader.parse(an.getSelected());
            if (!ids.isEmpty()) {
                saved.put(an.getQuestionId(), List.copyOf(ids));
            }
        }
        int totalMarks = qs.stream().mapToInt(ExamQuestion::getMarks).sum();
        return new ExamPaper(exam.getId(), a.getId(), exam.getTitle(), exam.getDurationMinutes(), a.getStartedAt(), a.getDeadlineAt(), Instant.now(),
                totalMarks, exam.getNegativeMarking(), out, saved);
    }
}
