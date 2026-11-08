package com.campushire.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;

/**
 * The built-in question bank: tough, first-round style aptitude and coding questions that recruiters can drop into an exam.
 * The files live on the server (src/main/resources/question-bank) and are only ever sent to recruiters, because they carry the
 * answer keys. Every question is checked against the same rules an exam enforces, so anything that loads can always be imported;
 * a question that breaks a rule is skipped and reported by {@link #problems()} (a test makes sure that list is empty).
 */
@Service
@Slf4j
public class QuestionBankService {

    public static final Set<String> TOPICS = Set.of("Quantitative Aptitude", "Logical Reasoning", "Verbal Ability", "Coding & Technical");
    private static final Set<String> DIFFICULTIES = Set.of("MEDIUM", "HARD");

    public record BankOption(String label, boolean correct) {}

    public record BankQuestion(String id, String topic, String subtopic, String difficulty, String kind, int marks, String prompt,
                               List<BankOption> options, String explanation) {}

    /** How many questions of a topic a ready-made exam takes. The recruiter can still change everything afterwards. */
    public record Slot(String topic, int count) {}

    public record Template(String id, String name, String description, int durationMinutes, int passPercent, double negativeMarking,
                           List<Slot> composition) {}

    public record Bank(List<BankQuestion> questions, List<Template> templates) {}

    /** Short skill checks: ten questions is the normal first-round screen. The first template is the default. */
    private static final List<Template> TEMPLATES = List.of(
            new Template("skill-check", "Skill check",
                    "A quick mixed screen of aptitude, reasoning, English and coding: 10 questions in 20 minutes.",
                    20, 50, 0.25, List.of(new Slot("Quantitative Aptitude", 3), new Slot("Logical Reasoning", 2),
                    new Slot("Verbal Ability", 1), new Slot("Coding & Technical", 4))),
            new Template("technical-skill-check", "Technical skill check",
                    "Code reading and computer-science fundamentals only: 10 questions in 15 minutes.",
                    15, 50, 0.25, List.of(new Slot("Coding & Technical", 10))),
            new Template("aptitude-check", "Aptitude check",
                    "Quant, logic and a little English, with no coding: 10 questions in 12 minutes.",
                    12, 50, 0.25, List.of(new Slot("Quantitative Aptitude", 5), new Slot("Logical Reasoning", 4), new Slot("Verbal Ability", 1))),
            new Template("extended-assessment", "Extended assessment",
                    "A fuller paper covering every area when you need more signal: 20 questions in 35 minutes.",
                    35, 55, 0.25, List.of(new Slot("Quantitative Aptitude", 6), new Slot("Logical Reasoning", 5),
                    new Slot("Verbal Ability", 2), new Slot("Coding & Technical", 7))));

    private final List<BankQuestion> questions;
    private final List<String> problems;

    public QuestionBankService(ObjectMapper mapper) {
        List<BankQuestion> loaded = new ArrayList<>();
        List<String> issues = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        Set<String> prompts = new HashSet<>();
        try {
            Resource[] files = new PathMatchingResourcePatternResolver().getResources("classpath:question-bank/*.json");
            Arrays.sort(files, Comparator.comparing(r -> String.valueOf(r.getFilename())));
            for (Resource file : files) {
                if ("mock-interview.json".equals(file.getFilename())) {
                    continue; // the student mock-interview bank lives in the same folder but has its own format and loader
                }
                try (InputStream in = file.getInputStream()) {
                    for (BankQuestion q : mapper.readValue(in, new TypeReference<List<BankQuestion>>() {})) {
                        String problem = check(q);
                        if (problem == null && !ids.add(q.id())) {
                            problem = "duplicate id";
                        }
                        if (problem == null && !prompts.add(sameQuestionKey(q))) {
                            problem = "duplicate question (same text and options)";
                        }
                        if (problem == null) {
                            loaded.add(q);
                        } else {
                            issues.add(file.getFilename() + " " + q.id() + ": " + problem);
                        }
                    }
                } catch (IOException | RuntimeException e) {
                    issues.add(file.getFilename() + ": cannot be read (" + e.getClass().getSimpleName() + ")");
                }
            }
        } catch (IOException e) {
            issues.add("question bank folder cannot be listed");
        }
        issues.forEach(i -> log.warn("Question bank: skipped {}", i));
        this.questions = List.copyOf(loaded);
        this.problems = List.copyOf(issues);
        log.info("Question bank loaded: {} questions", questions.size());
    }

    public Bank bank() {
        return new Bank(questions, TEMPLATES);
    }

    public List<String> problems() {
        return problems;
    }

    /**
     * What makes two questions the same one: the text and the set of options. The text alone is not enough, because several
     * questions share a stem ("Choose the grammatically correct sentence.") and differ only in their options.
     */
    static String sameQuestionKey(BankQuestion q) {
        String options = q.options().stream().map(o -> o.label().trim().toLowerCase(Locale.ROOT)).sorted().collect(java.util.stream.Collectors.joining("|"));
        return q.prompt().trim().toLowerCase(Locale.ROOT) + "||" + options;
    }

    /** Null when the question follows every rule an exam question has to follow; otherwise what is wrong. */
    static String check(BankQuestion q) {
        if (q == null || q.id() == null || q.id().isBlank()) return "missing id";
        if (q.topic() == null || !TOPICS.contains(q.topic())) return "unknown topic";
        if (q.subtopic() == null || q.subtopic().isBlank() || q.subtopic().length() > 60) return "bad subtopic";
        if (q.difficulty() == null || !DIFFICULTIES.contains(q.difficulty())) return "bad difficulty";
        if (q.kind() == null || !(q.kind().equals("SINGLE") || q.kind().equals("MULTIPLE"))) return "bad kind";
        if (q.marks() < 1 || q.marks() > 20) return "marks out of range";
        if (q.prompt() == null || q.prompt().isBlank() || q.prompt().length() > 4000) return "bad prompt";
        if (q.explanation() == null || q.explanation().isBlank()) return "missing explanation";
        if (q.options() == null || q.options().size() < 2 || q.options().size() > 6) return "needs 2 to 6 options";
        Set<String> seen = new HashSet<>();
        long correct = 0;
        for (BankOption o : q.options()) {
            if (o == null || o.label() == null || o.label().isBlank() || o.label().length() > 500) return "bad option text";
            if (!seen.add(o.label().trim().toLowerCase(Locale.ROOT))) return "two options with the same text";
            if (o.correct()) correct++;
        }
        if (q.kind().equals("SINGLE") && correct != 1) return "a single-answer question needs exactly one correct option";
        if (q.kind().equals("MULTIPLE") && correct < 1) return "a multiple-answer question needs a correct option";
        return null;
    }
}
