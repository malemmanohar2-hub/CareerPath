package com.campushire.mockinterview;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Chooses the questions of a session: random, never a repeat, deterministic for a given {@link Random}. With a job, about
 * {@value #JOB_SHARE_PERCENT}% of the technical questions come from skills the job asks for.
 */
@Component
public class MockInterviewPicker {

    static final int JOB_SHARE_PERCENT = 70;

    /** What a job skill name (lower-cased words or the joined form, e.g. "springboot") points to in the bank. */
    private static final Map<String, List<String>> SKILL_WORDS = new LinkedHashMap<>();

    static {
        add("java", "java", "jvm", "jdk", "jsp", "servlet", "hibernate", "jpa", "maven", "gradle");
        add("spring", "spring", "springboot", "springmvc");
        add("python", "python", "django", "flask", "pandas", "numpy", "fastapi");
        add("javascript", "javascript", "js", "typescript", "ts", "nodejs", "node", "express", "expressjs", "angular", "vue", "vuejs");
        add("react", "react", "reactjs", "redux", "nextjs", "reactnative");
        add("sql", "sql", "mysql", "postgres", "postgresql", "oracle", "sqlite", "mariadb", "plsql", "mssql");
        add("dbms", "dbms", "database", "databases", "mongodb", "nosql", "rdbms");
        add("dsa", "dsa", "algorithm", "algorithms", "datastructures", "datastructure");
        add("oop", "oop", "oops", "objectoriented");
        add("os", "os", "linux", "unix", "operatingsystem", "operatingsystems");
        add("networks", "network", "networks", "networking", "tcp", "http", "dns", "ccna");
        add("cloud", "aws", "azure", "gcp", "cloud", "docker", "kubernetes", "devops", "terraform", "lambda", "ec2");
        add("git", "git", "github", "gitlab", "bitbucket", "versioncontrol");
        add("testing", "testing", "test", "junit", "selenium", "jest", "cypress", "mockito", "qa", "automation");
        add("html-css", "html", "html5", "css", "css3", "tailwind", "bootstrap", "sass", "scss");
    }

    private static void add(String tag, String... words) {
        for (String w : words) {
            SKILL_WORDS.computeIfAbsent(w, k -> new ArrayList<>()).add(tag);
        }
        if ("spring".equals(tag)) {
            SKILL_WORDS.computeIfAbsent("spring", k -> new ArrayList<>()).add("java");
            SKILL_WORDS.computeIfAbsent("springboot", k -> new ArrayList<>()).add("java");
        }
    }

    private final MockInterviewBank bank;

    public MockInterviewPicker(MockInterviewBank bank) {
        this.bank = bank;
    }

    /** Bank tags (java, sql, ...) for a list of job skill names, in the order the skills were given, without repeats. */
    public static List<String> tagsFor(Collection<String> jobSkills) {
        Set<String> tags = new LinkedHashSet<>();
        if (jobSkills == null) {
            return List.of();
        }
        for (String skill : jobSkills) {
            if (skill == null) {
                continue;
            }
            String lower = skill.toLowerCase(Locale.ROOT).replace("c++", "cpp").replace("c#", "csharp");
            String[] words = lower.split("[^a-z0-9]+");
            Set<String> candidates = new LinkedHashSet<>();
            candidates.add(lower.replaceAll("[^a-z0-9]+", ""));
            for (String w : words) {
                if (!w.isEmpty()) {
                    candidates.add(w);
                }
            }
            // "javascript" must not also count as "java": a whole-word match wins over a partial one
            for (String c : candidates) {
                List<String> hit = SKILL_WORDS.get(c);
                if (hit != null) {
                    tags.addAll(hit);
                }
            }
        }
        return new ArrayList<>(tags);
    }

    /** How many HR, behavioural and technical questions a kind of interview takes. */
    static int[] split(String kind, int count) {
        return switch (kind) {
            case "HR" -> new int[] {count, 0, 0};
            case "BEHAVIORAL" -> new int[] {0, count, 0};
            case "TECHNICAL" -> new int[] {0, 0, count};
            default -> {
                int hr = Math.max(1, count / 4);
                int beh = Math.max(1, count / 4);
                yield new int[] {hr, beh, count - hr - beh};
            }
        };
    }

    public List<InterviewQuestion> pick(String kind, int count, Collection<String> jobSkills, Random random) {
        int[] n = split(kind, count);
        List<InterviewQuestion> hr = take(bank.ofType(InterviewQuestion.HR), n[0], random);
        List<InterviewQuestion> beh = take(bank.ofType(InterviewQuestion.BEHAVIORAL), n[1], random);
        List<InterviewQuestion> tech = pickTechnical(n[2], tagsFor(jobSkills), random);

        List<InterviewQuestion> out = new ArrayList<>(hr);
        if ("MIXED".equals(kind)) {
            // an interview opens with the HR questions, then alternates technical and behavioural
            int i = 0;
            int j = 0;
            while (i < tech.size() || j < beh.size()) {
                if (i < tech.size()) {
                    out.add(tech.get(i++));
                }
                if (j < beh.size()) {
                    out.add(beh.get(j++));
                }
            }
        } else {
            out.addAll(beh);
            out.addAll(tech);
        }
        return dedupe(out);
    }

    private List<InterviewQuestion> pickTechnical(int n, List<String> tags, Random random) {
        List<InterviewQuestion> pool = bank.ofType(InterviewQuestion.TECHNICAL);
        if (n <= 0) {
            return List.of();
        }
        if (tags.isEmpty()) {
            return take(pool, n, random);
        }
        int favoured = (n * JOB_SHARE_PERCENT + 99) / 100;
        // one shuffled queue of matching questions per job skill tag, drained round-robin so every skill gets a turn
        List<List<InterviewQuestion>> queues = new ArrayList<>();
        for (String tag : tags) {
            List<InterviewQuestion> matching = new ArrayList<>(pool.stream().filter(q -> tag.equals(q.skill())).toList());
            if (!matching.isEmpty()) {
                Collections.shuffle(matching, random);
                queues.add(matching);
            }
        }
        List<InterviewQuestion> chosen = new ArrayList<>();
        Set<String> used = new HashSet<>();
        boolean progress = true;
        while (chosen.size() < favoured && progress) {
            progress = false;
            for (List<InterviewQuestion> queue : queues) {
                if (chosen.size() >= favoured) {
                    break;
                }
                while (!queue.isEmpty()) {
                    InterviewQuestion q = queue.remove(0);
                    if (used.add(q.id())) {
                        chosen.add(q);
                        progress = true;
                        break;
                    }
                }
            }
        }
        List<InterviewQuestion> rest = new ArrayList<>(pool.stream().filter(q -> !used.contains(q.id())).toList());
        Collections.shuffle(rest, random);
        for (InterviewQuestion q : rest) {
            if (chosen.size() >= n) {
                break;
            }
            chosen.add(q);
        }
        Collections.shuffle(chosen, random);
        return chosen;
    }

    private static List<InterviewQuestion> take(List<InterviewQuestion> pool, int n, Random random) {
        if (n <= 0) {
            return List.of();
        }
        List<InterviewQuestion> copy = new ArrayList<>(pool);
        Collections.shuffle(copy, random);
        return new ArrayList<>(copy.subList(0, Math.min(n, copy.size())));
    }

    private static List<InterviewQuestion> dedupe(List<InterviewQuestion> in) {
        Set<String> ids = new HashSet<>();
        List<InterviewQuestion> out = new ArrayList<>();
        for (InterviewQuestion q : in) {
            if (ids.add(q.id())) {
                out.add(q);
            }
        }
        return out;
    }
}
