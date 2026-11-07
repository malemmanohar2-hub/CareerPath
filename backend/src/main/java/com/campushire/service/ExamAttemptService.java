package com.campushire.service;

import com.campushire.entity.Exam;
import com.campushire.entity.ExamAnswer;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.ExamOption;
import com.campushire.entity.ExamQuestion;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.repository.ExamAnswerRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamOptionRepository;
import com.campushire.repository.ExamQuestionRepository;
import com.campushire.repository.ExamRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Grades and finishes an attempt. The one place an attempt turns into a score, whoever triggers it. */
@Service
@RequiredArgsConstructor
public class ExamAttemptService {

    private final ExamRepository exams;
    private final ExamQuestionRepository questions;
    private final ExamOptionRepository options;
    private final ExamAnswerRepository answers;
    private final ExamAttemptRepository attempts;
    private final ExamMailer mailer;

    @PersistenceContext
    private EntityManager em;

    /**
     * Takes a row lock on the attempt and re-reads it, so a student's Submit, a late save and the scheduler can never
     * grade the same attempt twice or work from a stale copy.
     */
    @Transactional
    public ExamAttempt lockFresh(Long attemptId) {
        ExamAttempt a = attempts.lockById(attemptId).orElseThrow();
        em.refresh(a);
        return a;
    }

    /** True when the attempt had run out of time and was submitted just now. */
    @Transactional
    public boolean expireIfDue(ExamAttempt attempt) {
        if (attempt.getStatus() == AttemptStatus.IN_PROGRESS && attempt.getDeadlineAt() != null
                && !Instant.now().isBefore(attempt.getDeadlineAt())) {
            submit(attempt.getId(), true);
            return true;
        }
        return false;
    }

    /** Grades what was saved and finishes the attempt. Safe to call twice: the second call changes nothing. */
    @Transactional
    public ExamAttempt submit(Long attemptId, boolean auto) {
        ExamAttempt a = lockFresh(attemptId);
        if (a.getStatus() != AttemptStatus.IN_PROGRESS) {
            return a;
        }
        Exam exam = exams.findById(a.getExamId()).orElseThrow();
        List<ExamQuestion> qs = questions.findByExamIdOrderByPositionAscIdAsc(exam.getId());
        Map<Long, Set<Long>> correct = options.findByQuestionIdInOrderByPositionAscIdAsc(qs.stream().map(ExamQuestion::getId).toList())
                .stream().filter(ExamOption::isCorrect)
                .collect(Collectors.groupingBy(ExamOption::getQuestionId, Collectors.mapping(ExamOption::getId, Collectors.toSet())));
        List<ExamAnswer> given = answers.findByAttemptId(a.getId());
        Map<Long, Set<Long>> selected = new HashMap<>();
        for (ExamAnswer an : given) {
            selected.put(an.getQuestionId(), ExamGrader.parse(an.getSelected()));
        }

        List<ExamGrader.Question> gq = qs.stream()
                .map(q -> new ExamGrader.Question(q.getId(), q.getMarks(), correct.getOrDefault(q.getId(), Set.of()))).toList();
        ExamGrader.Graded graded = ExamGrader.grade(gq, selected, exam.getNegativeMarking());
        for (ExamAnswer an : given) {
            an.setAwarded(graded.perQuestion().getOrDefault(an.getQuestionId(), BigDecimal.ZERO));
        }

        Instant now = Instant.now();
        a.setScore(graded.score());
        a.setMaxScore(graded.max());
        a.setPercent(graded.percent());
        a.setPassed(graded.percent().compareTo(exam.getPassPercent()) >= 0);
        a.setStatus(AttemptStatus.SUBMITTED);
        a.setAutoSubmitted(auto);
        // A late submit is counted as ending at the deadline, so the time taken can never exceed the time allowed.
        a.setSubmittedAt(a.getDeadlineAt() != null && now.isAfter(a.getDeadlineAt()) ? a.getDeadlineAt() : now);
        attempts.saveAndFlush(a);
        mailer.submitted(exam, a);
        return a;
    }
}
