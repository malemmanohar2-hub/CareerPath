package com.campushire.service;

import com.campushire.dto.PracticeDtos.AnswerIn;
import com.campushire.dto.PracticeDtos.CheckRequest;
import com.campushire.dto.PracticeDtos.CheckResponse;
import com.campushire.dto.PracticeDtos.PracticeOption;
import com.campushire.dto.PracticeDtos.PracticeQuestion;
import com.campushire.dto.PracticeDtos.ReviewItem;
import com.campushire.dto.PracticeDtos.ReviewOption;
import com.campushire.dto.PracticeDtos.SessionRequest;
import com.campushire.dto.PracticeDtos.SessionResponse;
import com.campushire.dto.PracticeDtos.TopicInfo;
import com.campushire.dto.PracticeDtos.TopicScore;
import com.campushire.exception.ApiException;
import com.campushire.service.QuestionBankService.BankOption;
import com.campushire.service.QuestionBankService.BankQuestion;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/**
 * Self-paced aptitude practice from the built-in question bank. It is stateless: a session is just a shuffled draw of questions
 * that carries NO answer key, and /check re-reads the bank by id, so nothing the client sends can influence the marking.
 * Marking is exact-set-only, like the exams ({@link ExamGrader}), with no negative marking.
 */
@Service
public class PracticeService {

    static final int MIN_COUNT = 5;
    static final int MAX_COUNT = 30;
    static final int DEFAULT_COUNT = 10;
    static final int MAX_ANSWERS = 60;
    static final int MAX_SELECTED = 6;
    static final int MAX_LABEL = 500;
    static final int MAX_ID = 40;
    private static final Set<String> DIFFICULTIES = Set.of("ANY", "MEDIUM", "HARD");
    /** Display order of the topics. */
    private static final List<String> TOPIC_ORDER = List.of("Quantitative Aptitude", "Logical Reasoning", "Verbal Ability", "Coding & Technical");

    private final List<BankQuestion> questions;
    private final Map<String, BankQuestion> byId;

    public PracticeService(QuestionBankService bank) {
        this.questions = bank.bank().questions();
        this.byId = questions.stream().collect(Collectors.toMap(BankQuestion::id, q -> q, (a, b) -> a, LinkedHashMap::new));
    }

    public List<TopicInfo> topics() {
        List<TopicInfo> out = new ArrayList<>();
        for (String topic : orderedTopics()) {
            List<BankQuestion> of = questions.stream().filter(q -> q.topic().equals(topic)).toList();
            out.add(new TopicInfo(topic, of.size(), (int) of.stream().filter(q -> "MEDIUM".equals(q.difficulty())).count(),
                    (int) of.stream().filter(q -> "HARD".equals(q.difficulty())).count(),
                    of.stream().map(BankQuestion::subtopic).collect(Collectors.toCollection(TreeSet::new)).stream().toList()));
        }
        return out;
    }

    public SessionResponse session(SessionRequest r) {
        int count = r.count() == null ? DEFAULT_COUNT : r.count();
        if (count < MIN_COUNT || count > MAX_COUNT) {
            throw ApiException.badRequest("Choose between " + MIN_COUNT + " and " + MAX_COUNT + " questions.", "count");
        }
        String difficulty = r.difficulty() == null || r.difficulty().isBlank() ? "ANY" : r.difficulty().trim().toUpperCase(Locale.ROOT);
        if (!DIFFICULTIES.contains(difficulty)) {
            throw ApiException.badRequest("Difficulty must be ANY, MEDIUM or HARD.", "difficulty");
        }
        Set<String> available = new HashSet<>(orderedTopics());
        Set<String> wanted = new HashSet<>();
        List<String> asked = r.topics() == null ? List.of() : r.topics();
        if (asked.size() > TOPIC_ORDER.size() * 2) {
            throw ApiException.badRequest("Too many topics.", "topics");
        }
        for (String t : asked) {
            if (t == null || !available.contains(t.trim())) {
                throw ApiException.badRequest("Unknown topic. Pick topics from the list.", "topics");
            }
            wanted.add(t.trim());
        }
        List<BankQuestion> pool = new ArrayList<>(questions.stream()
                .filter(q -> wanted.isEmpty() || wanted.contains(q.topic()))
                .filter(q -> difficulty.equals("ANY") || difficulty.equals(q.difficulty())).toList());
        Collections.shuffle(pool);
        List<PracticeQuestion> out = pool.stream().limit(count).map(PracticeService::toQuestion).toList();
        return new SessionResponse(out);
    }

    public CheckResponse check(CheckRequest r) {
        List<AnswerIn> answers = r.answers();
        if (answers == null || answers.isEmpty()) {
            throw ApiException.badRequest("Send at least one answer.", "answers");
        }
        if (answers.size() > MAX_ANSWERS) {
            throw ApiException.badRequest("At most " + MAX_ANSWERS + " answers can be checked at once.", "answers");
        }
        Map<String, Set<String>> chosen = new LinkedHashMap<>(); // first answer per question wins
        for (AnswerIn a : answers) {
            if (a == null || a.questionId() == null || a.questionId().isBlank() || a.questionId().length() > MAX_ID) {
                throw ApiException.badRequest("Each answer needs a question id.", "answers");
            }
            List<String> sel = a.selected() == null ? List.of() : a.selected();
            if (sel.size() > MAX_SELECTED) {
                throw ApiException.badRequest("Too many options selected for one question.", "answers");
            }
            Set<String> labels = new HashSet<>();
            for (String s : sel) {
                if (s == null || s.length() > MAX_LABEL) {
                    throw ApiException.badRequest("An option label is invalid or too long.", "answers");
                }
                labels.add(s);
            }
            chosen.putIfAbsent(a.questionId().trim(), labels);
        }

        List<ReviewItem> items = new ArrayList<>();
        Map<String, int[]> perTopic = new LinkedHashMap<>(); // topic -> {score, max}
        int score = 0;
        int max = 0;
        int correctCount = 0;
        int answered = 0;
        for (Map.Entry<String, Set<String>> e : chosen.entrySet()) {
            BankQuestion q = byId.get(e.getKey());
            if (q == null) {
                continue; // unknown ids are ignored
            }
            Set<String> selected = e.getValue();
            Set<String> correct = q.options().stream().filter(BankOption::correct).map(BankOption::label).collect(Collectors.toSet());
            boolean skipped = selected.isEmpty();
            boolean right = !skipped && selected.equals(correct);
            int awarded = right ? q.marks() : 0;
            score += awarded;
            max += q.marks();
            if (right) correctCount++;
            if (!skipped) answered++;
            int[] t = perTopic.computeIfAbsent(q.topic(), k -> new int[2]);
            t[0] += awarded;
            t[1] += q.marks();
            items.add(new ReviewItem(q.id(), q.topic(), q.subtopic(), q.prompt(), q.kind(), q.marks(),
                    q.options().stream().map(o -> new ReviewOption(o.label(), o.correct(), selected.contains(o.label()))).toList(),
                    right, skipped, awarded, q.explanation()));
        }
        List<TopicScore> byTopic = perTopic.entrySet().stream()
                .map(en -> new TopicScore(en.getKey(), en.getValue()[0], en.getValue()[1], percent(en.getValue()[0], en.getValue()[1]))).toList();
        return new CheckResponse(score, max, percent(score, max), correctCount, answered, items.size(), items, byTopic);
    }

    // ------------------------------------------------------------------ internals

    private List<String> orderedTopics() {
        Set<String> present = questions.stream().map(BankQuestion::topic).collect(Collectors.toSet());
        List<String> out = new ArrayList<>(TOPIC_ORDER.stream().filter(present::contains).toList());
        present.stream().filter(t -> !TOPIC_ORDER.contains(t)).sorted().forEach(out::add);
        return out;
    }

    private static PracticeQuestion toQuestion(BankQuestion q) {
        List<BankOption> shuffled = new ArrayList<>(q.options());
        Collections.shuffle(shuffled);
        return new PracticeQuestion(q.id(), q.topic(), q.subtopic(), q.difficulty(), q.kind(), q.marks(), q.prompt(),
                shuffled.stream().map(o -> new PracticeOption(o.label())).toList());
    }

    private static BigDecimal percent(int score, int max) {
        return max == 0 ? BigDecimal.ZERO.setScale(2)
                : BigDecimal.valueOf(score).multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(max), 2, RoundingMode.HALF_UP);
    }
}
