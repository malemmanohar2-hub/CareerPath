package com.campushire.mockinterview;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * The curated interview questions (src/main/resources/question-bank/mock-interview.json). An entry that breaks a rule is skipped
 * and listed by {@link #problems()}; a test requires that list to be empty, so a typo in the file cannot silently shrink the bank.
 */
@Component
@Slf4j
public class MockInterviewBank {

    public static final String RESOURCE = "question-bank/mock-interview.json";
    /** Skill tags a technical question may carry. */
    public static final Set<String> SKILLS = Set.of("java", "python", "javascript", "react", "sql", "dsa", "oop", "dbms", "os",
            "networks", "cloud", "git", "testing", "spring", "html-css");
    private static final Set<String> TYPES = Set.of(InterviewQuestion.HR, InterviewQuestion.BEHAVIORAL, InterviewQuestion.TECHNICAL);

    private final List<InterviewQuestion> questions;
    private final List<String> problems;

    @Autowired
    public MockInterviewBank(ObjectMapper mapper) {
        List<InterviewQuestion> raw = new ArrayList<>();
        List<String> issues = new ArrayList<>();
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            raw = mapper.readValue(in, new TypeReference<List<InterviewQuestion>>() { });
        } catch (IOException | RuntimeException e) {
            issues.add(RESOURCE + " cannot be read (" + e.getClass().getSimpleName() + ")");
        }
        List<InterviewQuestion> ok = validate(raw, issues);
        issues.forEach(i -> log.warn("Mock interview bank: {}", i));
        this.questions = List.copyOf(ok);
        this.problems = List.copyOf(issues);
        log.info("Mock interview bank loaded: {} questions", questions.size());
    }

    /** For tests: a bank made of the given questions (still validated). */
    public MockInterviewBank(List<InterviewQuestion> given) {
        List<String> issues = new ArrayList<>();
        this.questions = List.copyOf(validate(given, issues));
        this.problems = List.copyOf(issues);
    }

    static List<InterviewQuestion> validate(List<InterviewQuestion> raw, List<String> issues) {
        List<InterviewQuestion> ok = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        Set<String> texts = new HashSet<>();
        for (InterviewQuestion q : raw) {
            String problem = check(q);
            if (problem == null && !ids.add(q.id())) {
                problem = "duplicate id";
            }
            if (problem == null && !texts.add(q.text().trim().toLowerCase(Locale.ROOT))) {
                problem = "duplicate question text";
            }
            if (problem == null) {
                ok.add(q);
            } else {
                issues.add(q == null ? "null entry" : q.id() + ": " + problem);
            }
        }
        return ok;
    }

    /** Null when the entry follows every rule; otherwise what is wrong. */
    static String check(InterviewQuestion q) {
        if (q == null) {
            return "empty entry";
        }
        if (q.id() == null || q.id().isBlank()) {
            return "missing id";
        }
        if (q.type() == null || !TYPES.contains(q.type())) {
            return "type must be HR, BEHAVIORAL or TECHNICAL";
        }
        if (q.text() == null || q.text().isBlank() || q.text().length() > 400) {
            return "text must be 1 to 400 characters";
        }
        if (q.tip() == null || q.tip().isBlank() || q.tip().length() > 500) {
            return "tip must be 1 to 500 characters";
        }
        if (q.isTechnical()) {
            if (q.skill() == null || !SKILLS.contains(q.skill())) {
                return "technical question needs a known skill tag";
            }
            if (q.keyPoints().size() < 2 || q.keyPoints().stream().anyMatch(k -> k == null || k.isBlank())) {
                return "technical question needs at least 2 key points";
            }
            if (q.keywords().size() < 4 || q.keywords().stream().anyMatch(k -> k == null || k.isBlank() || !k.equals(k.toLowerCase(Locale.ROOT)))) {
                return "technical question needs at least 4 lower-case keywords";
            }
        } else if (q.skill() != null) {
            return "only technical questions carry a skill";
        }
        return null;
    }

    public List<InterviewQuestion> all() {
        return questions;
    }

    public List<InterviewQuestion> ofType(String type) {
        return questions.stream().filter(q -> q.type().equals(type)).toList();
    }

    public List<String> problems() {
        return problems;
    }
}
