package com.campushire.service;

import com.campushire.dto.ExamDtos.DecideRequest;
import com.campushire.dto.ExamDtos.DecideResult;
import com.campushire.dto.ExamDtos.ExamRequest;
import com.campushire.dto.ExamDtos.ExamResults;
import com.campushire.dto.ExamDtos.ExamStats;
import com.campushire.dto.ExamDtos.ExamSummary;
import com.campushire.dto.ExamDtos.ExamView;
import com.campushire.dto.ExamDtos.OptionView;
import com.campushire.dto.ExamDtos.QuestionRequest;
import com.campushire.dto.ExamDtos.QuestionView;
import com.campushire.dto.ExamDtos.ResultRow;
import com.campushire.dto.ExamDtos.ResultsSummary;
import com.campushire.dto.ExamDtos.TopicFit;
import com.campushire.dto.ExamDtos.TopicScore;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAnswer;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.ExamOption;
import com.campushire.entity.ExamQuestion;
import com.campushire.entity.Job;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.ExamAnswerRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamOptionRepository;
import com.campushire.repository.ExamQuestionRepository;
import com.campushire.repository.ExamRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.StudentProfileRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Exams as the recruiter (and, read-only, the placement office) sees them: build, publish, watch, close, decide.
 * A recruiter only ever reaches exams of jobs that belong to their own company; anything else is a 404.
 */
@Service
@RequiredArgsConstructor
public class ExamService {

    private static final Set<String> KINDS = Set.of("SINGLE", "MULTIPLE");
    private static final Set<String> ADVANCE_TARGETS = Set.of("TECHNICAL_INTERVIEW", "HR_INTERVIEW", "SELECTED");

    private final RecruiterService recruiterService;
    private final ApplicationService applicationService;
    private final ExamAssignmentService assignment;
    private final ExamLifecycleService lifecycle;
    private final ExamMailer mailer;
    private final ExamAttemptService attemptService;
    private final ExamRepository exams;
    private final ExamQuestionRepository questions;
    private final ExamOptionRepository options;
    private final ExamAttemptRepository attempts;
    private final ExamAnswerRepository answers;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final StudentProfileRepository students;
    private final AuditService audit;

    // ------------------------------------------------------------------ recruiter: build

    @Transactional
    public ExamView create(Long userId, ExamRequest r) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        Job job = ownJob(rp, r.jobId());
        if (exams.findByJobId(job.getId()).isPresent()) {
            throw ApiException.conflict("This job already has an online exam. Open it from Online Exams.", "jobId");
        }
        validateWindow(r.opensAt(), r.closesAt(), r.durationMinutes());
        List<QuestionRequest> qs = r.questions() == null ? List.of() : r.questions();
        validateQuestions(qs);

        Exam e = new Exam();
        e.setJobId(job.getId());
        e.setCreatedBy(userId);
        fill(e, r);
        e = exams.saveAndFlush(e);
        saveQuestions(e, qs);
        audit.log(userId, "EXAM_CREATED", "EXAM", e.getId(), null);
        return view(e);
    }

    @Transactional
    public ExamView update(Long userId, Long id, ExamRequest r) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), id);
        if (e.getStatus() != ExamStatus.DRAFT) {
            throw ApiException.conflict("A published exam can no longer be edited. You can still extend its closing time or close it.", null);
        }
        if (!e.getJobId().equals(r.jobId())) {
            throw ApiException.badRequest("The job of an exam cannot be changed. Create a new exam for the other job.", "jobId");
        }
        validateWindow(r.opensAt(), r.closesAt(), r.durationMinutes());
        List<QuestionRequest> qs = r.questions() == null ? List.of() : r.questions();
        validateQuestions(qs);
        fill(e, r);
        questions.deleteAllByExam(e.getId());
        saveQuestions(e, qs);
        audit.log(userId, "EXAM_UPDATED", "EXAM", e.getId(), null);
        return view(e);
    }

    @Transactional
    public void delete(Long userId, Long id) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), id);
        if (e.getStatus() != ExamStatus.DRAFT) {
            throw ApiException.conflict("Only a draft exam can be deleted. Close it instead.", null);
        }
        exams.delete(e);
        audit.log(userId, "EXAM_DELETED", "EXAM", id, null);
    }

    // ------------------------------------------------------------------ recruiter: run

    @Transactional
    public ExamView publish(Long userId, Long id) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), id);
        if (e.getStatus() != ExamStatus.DRAFT) {
            throw ApiException.conflict("This exam has already been published.", null);
        }
        if (questions.findByExamIdOrderByPositionAscIdAsc(e.getId()).isEmpty()) {
            throw ApiException.badRequest("Add at least one question before publishing.", "questions");
        }
        if (!e.getClosesAt().isAfter(Instant.now())) {
            throw ApiException.badRequest("The closing time has already passed. Change the exam window before publishing.", "closesAt");
        }
        e.setStatus(ExamStatus.PUBLISHED);
        e.setPublishedAt(Instant.now());
        audit.log(userId, "EXAM_PUBLISHED", "EXAM", e.getId(), null);
        assignment.assignAll(e, userId);
        return view(e);
    }

    @Transactional
    public ExamView close(Long userId, Long id) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), id);
        if (e.getStatus() != ExamStatus.PUBLISHED) {
            throw ApiException.conflict(e.getStatus() == ExamStatus.CLOSED ? "This exam is already closed." : "Only a published exam can be closed.", null);
        }
        lifecycle.close(e);
        audit.log(userId, "EXAM_CLOSED", "EXAM", e.getId(), null);
        return view(e);
    }

    @Transactional
    public ExamView extend(Long userId, Long id, Instant closesAt) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), id);
        if (e.getStatus() != ExamStatus.PUBLISHED) {
            throw ApiException.conflict("Only a published exam can have its closing time changed.", null);
        }
        if (!closesAt.isAfter(Instant.now())) {
            throw ApiException.badRequest("The closing time must be in the future.", "closesAt");
        }
        validateWindow(e.getOpensAt(), closesAt, e.getDurationMinutes());
        e.setClosesAt(closesAt);
        audit.log(userId, "EXAM_WINDOW_CHANGED", "EXAM", e.getId(), null);
        for (ExamAttempt a : attempts.findByExamIdOrderByIdAsc(e.getId())) {
            if (a.getStatus() == AttemptStatus.NOT_STARTED || a.getStatus() == AttemptStatus.IN_PROGRESS) {
                a.setReminderSent(false); // the new deadline deserves its own reminder
                mailer.windowChanged(e, a);
            }
        }
        return view(e);
    }

    /** Lets a candidate start again, for example after a power cut. Only while the exam is open. */
    @Transactional
    public ResultRow resetAttempt(Long userId, Long examId, Long attemptId) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), examId);
        if (e.getStatus() != ExamStatus.PUBLISHED || !e.getClosesAt().isAfter(Instant.now())) {
            throw ApiException.conflict("An attempt can only be reset while the exam is open. Extend the closing time first.", null);
        }
        ExamAttempt a = attempts.findById(attemptId).filter(x -> x.getExamId().equals(e.getId()))
                .orElseThrow(() -> ApiException.notFound("Attempt not found."));
        a = attemptService.lockFresh(a.getId());
        Application app = applications.findById(a.getApplicationId()).orElseThrow();
        if (!ExamAssignmentService.ELIGIBLE.contains(app.getStatus())) {
            throw ApiException.conflict("This candidate is no longer in the process (application " + app.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ') + ").", null);
        }
        if (a.getStatus() == AttemptStatus.NOT_STARTED) {
            throw ApiException.conflict("This candidate has not started the exam yet, so there is nothing to reset.", null);
        }
        answers.deleteAllByAttempt(a.getId());
        a.setStatus(AttemptStatus.NOT_STARTED);
        a.setStartedAt(null);
        a.setDeadlineAt(null);
        a.setSubmittedAt(null);
        a.setAutoSubmitted(false);
        a.setScore(null);
        a.setMaxScore(null);
        a.setPercent(null);
        a.setPassed(null);
        a.setTabSwitches(0);
        a.setReminderSent(false);
        a.setSeed(java.util.concurrent.ThreadLocalRandom.current().nextLong());
        attempts.saveAndFlush(a);
        audit.log(userId, "EXAM_ATTEMPT_RESET", "EXAM", e.getId(), null);
        mailer.reset(e, a);
        return buildResults(e).rows().stream().filter(row -> row.attemptId().equals(attemptId)).findFirst().orElseThrow();
    }

    /** After the exam: move everyone who qualified to the next stage and, optionally, reject the rest with feedback. */
    @Transactional
    public DecideResult decide(Long userId, Long examId, DecideRequest r) {
        Exam e = ownExam(recruiterService.requireApprovedRecruiter(userId), examId);
        if (e.getStatus() != ExamStatus.CLOSED) {
            throw ApiException.conflict("Close the exam before deciding. Candidates who have not finished can still change their result.", null);
        }
        String advanceTo = r.advanceTo() == null || r.advanceTo().isBlank() ? null : r.advanceTo().trim().toUpperCase(Locale.ROOT);
        if (advanceTo != null && !ADVANCE_TARGETS.contains(advanceTo)) {
            throw ApiException.badRequest("Choose technical interview, HR interview or selected.", "advanceTo");
        }
        String feedback = ProfileService.blankToNull(r.feedback());
        if (r.rejectOthers() && feedback == null) {
            throw ApiException.badRequest("Please give feedback; the candidates who are rejected will see it.", "feedback");
        }
        if (advanceTo == null && !r.rejectOthers()) {
            throw ApiException.badRequest("Choose what should happen: move qualified candidates forward, reject the others, or both.", "advanceTo");
        }

        int advanced = 0;
        int rejected = 0;
        for (ExamAttempt a : attempts.findByExamIdOrderByIdAsc(e.getId())) {
            Application app = applications.findById(a.getApplicationId()).orElseThrow();
            if (app.getStatus() != ApplicationStatus.ASSESSMENT) {
                continue; // already decided by hand, withdrawn or rejected
            }
            boolean qualified = a.getStatus() == AttemptStatus.SUBMITTED && Boolean.TRUE.equals(a.getPassed());
            if (qualified && advanceTo != null) {
                applicationService.changeStatus(userId, RoleName.RECRUITER, app.getId(), ApplicationStatus.valueOf(advanceTo), null);
                advanced++;
            } else if (!qualified && r.rejectOthers()) {
                applicationService.changeStatus(userId, RoleName.RECRUITER, app.getId(), ApplicationStatus.REJECTED, feedback);
                rejected++;
            }
        }
        audit.log(userId, "EXAM_DECIDED", "EXAM", e.getId(), null);
        return new DecideResult(advanced, rejected);
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public List<ExamSummary> list(Long userId) {
        RecruiterProfile rp = recruiterService.requireRecruiter(userId);
        return summaries(exams.findForCompany(rp.getCompany().getId()));
    }

    @Transactional(readOnly = true)
    public ExamView get(Long userId, Long id) {
        return view(ownExam(recruiterService.requireRecruiter(userId), id));
    }

    @Transactional(readOnly = true)
    public ExamResults results(Long userId, Long id) {
        return buildResults(ownExam(recruiterService.requireRecruiter(userId), id));
    }

    @Transactional(readOnly = true)
    public List<ExamSummary> listAll() {
        return summaries(exams.findAllByOrderByCreatedAtDescIdDesc());
    }

    @Transactional(readOnly = true)
    public ExamResults resultsForAdmin(Long id) {
        return buildResults(exams.findById(id).orElseThrow(() -> ApiException.notFound("Exam not found.")));
    }

    // ------------------------------------------------------------------ validation and saving

    private Job ownJob(RecruiterProfile rp, Long jobId) {
        return jobs.findById(jobId).filter(j -> j.getCompanyId().equals(rp.getCompany().getId()))
                .orElseThrow(() -> ApiException.notFound("Job not found."));
    }

    private Exam ownExam(RecruiterProfile rp, Long id) {
        Exam e = exams.findById(id).orElseThrow(() -> ApiException.notFound("Exam not found."));
        Job job = jobs.findById(e.getJobId()).orElseThrow();
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Exam not found.");
        }
        return e;
    }

    private static void validateWindow(Instant opens, Instant closes, int durationMinutes) {
        if (!closes.isAfter(opens)) {
            throw ApiException.badRequest("The exam must close after it opens.", "closesAt");
        }
        if (Duration.between(opens, closes).compareTo(Duration.ofMinutes(durationMinutes)) < 0) {
            throw ApiException.badRequest("The window between opening and closing must be at least as long as the exam (" + durationMinutes + " minutes).", "closesAt");
        }
    }

    private static void validateQuestions(List<QuestionRequest> qs) {
        for (int i = 0; i < qs.size(); i++) {
            QuestionRequest q = qs.get(i);
            String field = "questions[" + i + "]";
            String n = "Question " + (i + 1);
            if (!KINDS.contains(q.kind())) {
                throw ApiException.badRequest(n + " must be single choice or multiple choice.", field + ".kind");
            }
            long correct = q.options().stream().filter(o -> o.correct()).count();
            if ("SINGLE".equals(q.kind()) && correct != 1) {
                throw ApiException.badRequest(n + " needs exactly one correct option.", field + ".options");
            }
            if ("MULTIPLE".equals(q.kind()) && correct < 1) {
                throw ApiException.badRequest(n + " needs at least one correct option.", field + ".options");
            }
            Set<String> seen = new HashSet<>();
            for (var o : q.options()) {
                if (!seen.add(o.label().trim().toLowerCase(Locale.ROOT))) {
                    throw ApiException.badRequest(n + " has two options with the same text.", field + ".options");
                }
            }
        }
    }

    private static void fill(Exam e, ExamRequest r) {
        e.setTitle(r.title().trim());
        e.setInstructions(ProfileService.blankToNull(r.instructions()));
        e.setDurationMinutes(r.durationMinutes());
        e.setPassPercent(r.passPercent().setScale(2, RoundingMode.HALF_UP));
        e.setNegativeMarking(r.negativeMarking().setScale(2, RoundingMode.HALF_UP));
        e.setShuffle(r.shuffle());
        e.setOpensAt(r.opensAt());
        e.setClosesAt(r.closesAt());
    }

    private void saveQuestions(Exam e, List<QuestionRequest> qs) {
        int position = 1;
        for (QuestionRequest r : qs) {
            ExamQuestion q = new ExamQuestion();
            q.setExamId(e.getId());
            q.setPosition(position++);
            q.setTopic(r.topic() == null || r.topic().isBlank() ? "General" : r.topic().trim());
            q.setPrompt(r.prompt().trim());
            q.setKind(r.kind());
            q.setMarks(r.marks());
            q = questions.saveAndFlush(q);
            int op = 1;
            List<ExamOption> opts = new ArrayList<>();
            for (var o : r.options()) {
                ExamOption eo = new ExamOption();
                eo.setQuestionId(q.getId());
                eo.setPosition(op++);
                eo.setLabel(o.label().trim());
                eo.setCorrect(o.correct());
                opts.add(eo);
            }
            options.saveAll(opts);
        }
    }

    // ------------------------------------------------------------------ assembling responses

    private ExamView view(Exam e) {
        ExamSummary s = summaries(List.of(e)).get(0);
        List<ExamQuestion> qs = questions.findByExamIdOrderByPositionAscIdAsc(e.getId());
        Map<Long, List<ExamOption>> opts = options.findByQuestionIdInOrderByPositionAscIdAsc(qs.stream().map(ExamQuestion::getId).toList())
                .stream().collect(Collectors.groupingBy(ExamOption::getQuestionId));
        List<QuestionView> views = qs.stream().map(q -> new QuestionView(q.getId(), q.getPosition(), q.getTopic(), q.getPrompt(), q.getKind(), q.getMarks(),
                opts.getOrDefault(q.getId(), List.of()).stream().map(o -> new OptionView(o.getId(), o.getLabel(), o.isCorrect())).toList())).toList();
        return new ExamView(s.id(), s.jobId(), s.jobTitle(), s.companyName(), s.title(), s.status(), s.durationMinutes(), s.passPercent(), s.negativeMarking(),
                s.opensAt(), s.closesAt(), s.publishedAt(), s.questionCount(), s.totalMarks(), s.stats(),
                e.getInstructions(), e.isShuffle(), views);
    }

    private List<ExamSummary> summaries(List<Exam> list) {
        if (list.isEmpty()) {
            return List.of();
        }
        List<Long> ids = list.stream().map(Exam::getId).toList();
        Map<Long, Job> jobMap = jobs.findAllById(list.stream().map(Exam::getJobId).distinct().toList()).stream()
                .collect(Collectors.toMap(Job::getId, Function.identity()));
        Map<Long, String> companyNames = companies.findAllById(jobMap.values().stream().map(Job::getCompanyId).distinct().toList()).stream()
                .collect(Collectors.toMap(Company::getId, Company::getName));
        Map<Long, long[]> totals = new LinkedHashMap<>();
        for (Object[] row : questions.totals(ids)) {
            totals.put((Long) row[0], new long[]{(Long) row[1], ((Number) row[2]).longValue()});
        }
        Map<Long, List<Object[]>> statRows = attempts.stats(ids).stream().collect(Collectors.groupingBy(r -> (Long) r[0]));

        return list.stream().map(e -> {
            Job job = jobMap.get(e.getJobId());
            long[] t = totals.getOrDefault(e.getId(), new long[]{0, 0});
            return new ExamSummary(e.getId(), e.getJobId(), job.getTitle(), companyNames.getOrDefault(job.getCompanyId(), ""), e.getTitle(),
                    e.getStatus().name(), e.getDurationMinutes(), e.getPassPercent(), e.getNegativeMarking(), e.getOpensAt(), e.getClosesAt(),
                    e.getPublishedAt(), (int) t[0], (int) t[1], stats(e, statRows.getOrDefault(e.getId(), List.of())));
        }).toList();
    }

    private ExamStats stats(Exam e, List<Object[]> rows) {
        long notStarted = 0, inProgress = 0, submitted = 0, absent = 0, passed = 0, failed = 0;
        for (Object[] r : rows) {
            AttemptStatus status = (AttemptStatus) r[1];
            Boolean ok = (Boolean) r[2];
            long n = (Long) r[3];
            switch (status) {
                case NOT_STARTED -> notStarted += n;
                case IN_PROGRESS -> inProgress += n;
                case ABSENT -> absent += n;
                case SUBMITTED -> {
                    submitted += n;
                    if (Boolean.TRUE.equals(ok)) passed += n; else failed += n;
                }
            }
        }
        long assigned = notStarted + inProgress + submitted + absent;
        long eligible = e.getStatus() == ExamStatus.DRAFT
                ? applications.countByJobIdAndStatusIn(e.getJobId(), ExamAssignmentService.ELIGIBLE) : assigned;
        return new ExamStats(eligible, assigned, notStarted, inProgress, submitted, absent, passed, failed);
    }

    private ExamResults buildResults(Exam e) {
        ExamSummary summary = summaries(List.of(e)).get(0);
        List<ExamAttempt> list = attempts.findByExamIdOrderByIdAsc(e.getId());
        Map<Long, Application> apps = applications.findAllById(list.stream().map(ExamAttempt::getApplicationId).toList()).stream()
                .collect(Collectors.toMap(Application::getId, Function.identity()));
        Map<Long, StudentProfile> profiles = students.findAllById(list.stream().map(ExamAttempt::getStudentId).distinct().toList()).stream()
                .collect(Collectors.toMap(StudentProfile::getId, Function.identity()));
        List<ExamQuestion> qs = questions.findByExamIdOrderByPositionAscIdAsc(e.getId());
        Map<Long, ExamQuestion> qById = qs.stream().collect(Collectors.toMap(ExamQuestion::getId, Function.identity()));
        Map<String, Integer> maxByTopic = new LinkedHashMap<>();
        for (ExamQuestion q : qs) {
            maxByTopic.merge(q.getTopic(), q.getMarks(), Integer::sum);
        }
        Map<Long, List<ExamAnswer>> answersByAttempt = answers.findByAttemptIdIn(list.stream().map(ExamAttempt::getId).toList()).stream()
                .collect(Collectors.groupingBy(ExamAnswer::getAttemptId));

        List<ResultRow> rows = new ArrayList<>();
        for (ExamAttempt a : list) {
            Application app = apps.get(a.getApplicationId());
            StudentProfile sp = profiles.get(a.getStudentId());
            List<TopicScore> topics = List.of();
            List<TopicFit> topicScores = List.of();
            if (a.getStatus() == AttemptStatus.SUBMITTED) {
                Map<String, BigDecimal> earned = new LinkedHashMap<>();
                maxByTopic.keySet().forEach(t -> earned.put(t, BigDecimal.ZERO));
                for (ExamAnswer an : answersByAttempt.getOrDefault(a.getId(), List.of())) {
                    ExamQuestion q = qById.get(an.getQuestionId());
                    if (q != null && an.getAwarded() != null) {
                        earned.merge(q.getTopic(), an.getAwarded(), BigDecimal::add);
                    }
                }
                topics = earned.entrySet().stream()
                        .map(en -> new TopicScore(en.getKey(), en.getValue().max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP), maxByTopic.get(en.getKey()))).toList();
                topicScores = topics.stream().map(t -> new TopicFit(t.topic(), t.earned(), t.max(),
                        t.max() == 0 ? BigDecimal.ZERO.setScale(2) : t.earned().multiply(BigDecimal.valueOf(100))
                                .divide(BigDecimal.valueOf(t.max()), 2, RoundingMode.HALF_UP))).toList();
            }
            Long taken = a.getStartedAt() != null && a.getSubmittedAt() != null ? Duration.between(a.getStartedAt(), a.getSubmittedAt()).getSeconds() : null;
            rows.add(new ResultRow(a.getId(), a.getApplicationId(), sp.getUser().getFullName(), sp.getUser().getEmail(), sp.getDepartment(), sp.getCgpa(),
                    app == null ? null : app.getStatus().name(), a.getStatus().name(), a.getScore(), a.getMaxScore(), a.getPercent(), a.getPassed(),
                    a.getStartedAt(), a.getSubmittedAt(), a.isAutoSubmitted(), taken, a.getTabSwitches(), topics, topicScores));
        }
        Map<String, Integer> order = Map.of("SUBMITTED", 0, "IN_PROGRESS", 1, "NOT_STARTED", 2, "ABSENT", 3);
        rows.sort(Comparator.<ResultRow>comparingInt(r -> order.get(r.status()))
                .thenComparing(ResultRow::percent, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(ResultRow::studentName, String.CASE_INSENSITIVE_ORDER));

        List<ResultRow> done = rows.stream().filter(r -> "SUBMITTED".equals(r.status())).toList();
        BigDecimal avg = done.isEmpty() ? BigDecimal.ZERO
                : done.stream().map(ResultRow::percent).reduce(BigDecimal.ZERO, BigDecimal::add).divide(BigDecimal.valueOf(done.size()), 2, RoundingMode.HALF_UP);
        BigDecimal best = done.stream().map(ResultRow::percent).max(Comparator.naturalOrder()).orElse(BigDecimal.ZERO);
        int appeared = (int) rows.stream().filter(r -> "SUBMITTED".equals(r.status()) || "IN_PROGRESS".equals(r.status())).count();
        ResultsSummary rs = new ResultsSummary(rows.size(), appeared, (int) rows.stream().filter(r -> "ABSENT".equals(r.status())).count(),
                (int) done.stream().filter(r -> Boolean.TRUE.equals(r.passed())).count(),
                (int) done.stream().filter(r -> !Boolean.TRUE.equals(r.passed())).count(), avg, best);
        return new ExamResults(summary, rs, rows);
    }
}
