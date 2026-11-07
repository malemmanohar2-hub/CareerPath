package com.campushire.service;

import com.campushire.dto.AdvancedDtos.JobFit;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.StudentProfile;
import com.campushire.repository.StudentSkillRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * How well a resume's text covers what one job asks for. Keywords are the job's required and preferred skills plus a few
 * distinctive words from its title and description. Advisory only: it is shown to the student and never stored or used to rank anyone.
 */
@Service
@RequiredArgsConstructor
public class ResumeFitService {

    static final int MAX_WORDS = 10;
    private static final int MAX_ADVICE = 4;
    private static final int MIN_WORD_LENGTH = 3;
    private static final Pattern WORD = Pattern.compile("[A-Za-z][A-Za-z0-9+#.]*[A-Za-z0-9+#]|[A-Za-z]");

    private static final Set<String> STOP_WORDS = Set.copyOf(java.util.List.of(
            "a", "about", "above", "across", "after", "all", "also", "an", "and", "any", "are", "as", "at", "be", "been", "being",
            "both", "but", "by", "can", "could", "do", "does", "each", "etc", "for", "from", "get", "has", "have", "having", "how",
            "if", "in", "into", "is", "it", "its", "may", "more", "most", "must", "new", "no", "not", "of", "on", "one", "only", "or",
            "other", "our", "out", "over", "per", "should", "so", "some", "such", "than", "that", "the", "their", "them", "then",
            "there", "these", "they", "this", "those", "through", "to", "under", "up", "use", "using", "very", "was", "we", "well",
            "were", "what", "when", "where", "which", "while", "who", "will", "with", "within", "would", "you", "your",
            // words that fill every job posting and say nothing about the candidate
            "ability", "able", "apply", "candidate", "candidates", "company", "day", "description", "develop", "good", "great",
            "help", "ideal", "including", "job", "join", "knowledge", "looking", "make", "need", "opportunity", "position", "preferred",
            "required", "requirements", "responsibilities", "responsible", "role", "skills", "skill", "strong", "team", "teams", "work",
            "working", "year", "years", "experience", "build", "building", "support", "ensure", "across", "high", "quality", "plus",
            "understanding", "familiarity", "basic", "excellent", "fresher", "freshers", "graduate", "graduates", "intern", "interns",
            "internship", "engineer", "engineers"));

    private final StudentJobService studentJobs;
    private final ProfileService profileService;
    private final StudentSkillRepository studentSkills;

    /** 404 when the job does not exist or the student cannot see it (same rules as the job detail page). */
    public JobFit fit(Long userId, Long jobId, String resumeText) {
        JobResponse job = studentJobs.detail(userId, jobId).job();
        StudentProfile student = profileService.requireStudent(userId);
        Set<String> profileSkills = studentSkills.findViews(student.getId()).stream().map(SkillResponse::name)
                .map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());

        // keyword -> weight (required skills count double); LinkedHashMap keeps a stable, readable order
        Map<String, Integer> keywords = new LinkedHashMap<>();
        Set<String> required = new LinkedHashSet<>();
        job.requiredSkills().forEach(s -> {
            keywords.putIfAbsent(s, 2);
            required.add(s);
        });
        job.preferredSkills().forEach(s -> keywords.putIfAbsent(s, 1));
        Set<String> skillTokens = new LinkedHashSet<>();
        keywords.keySet().forEach(s -> {
            skillTokens.add(s.toLowerCase(Locale.ROOT));
            Matcher m = WORD.matcher(s);
            while (m.find()) {
                skillTokens.add(m.group().toLowerCase(Locale.ROOT));
            }
        });
        distinctiveWords(job.title(), job.description(), skillTokens).forEach(w -> keywords.putIfAbsent(w, 1));

        String text = resumeText == null ? "" : resumeText;
        List<String> found = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        int total = 0;
        int got = 0;
        for (Map.Entry<String, Integer> e : keywords.entrySet()) {
            total += e.getValue();
            if (!text.isBlank() && ResumeService.mentions(text, e.getKey())) {
                found.add(e.getKey());
                got += e.getValue();
            } else {
                missing.add(e.getKey());
            }
        }
        int score = total == 0 ? 0 : Math.round(got * 100f / total);
        return new JobFit(job.id(), job.title(), job.companyName(), score, found, missing,
                advice(text, score, missing, required, profileSkills));
    }

    private static List<String> advice(String text, int score, List<String> missing, Set<String> required, Set<String> profileSkills) {
        List<String> advice = new ArrayList<>();
        if (text.isBlank()) {
            advice.add("This resume has no readable text, so none of the job's keywords could be found. Export a text-based PDF.");
            return advice;
        }
        for (String k : missing) {
            if (advice.size() >= MAX_ADVICE) {
                break;
            }
            if (!required.contains(k)) {
                continue;
            }
            advice.add(profileSkills.contains(k.toLowerCase(Locale.ROOT))
                    ? "You list " + k + " on your profile but it is missing from this resume. Mention it, ideally next to a project that used it."
                    : k + " is required for this job and does not appear in your resume. Add it only if you have really used it.");
        }
        if (advice.size() < MAX_ADVICE && !missing.isEmpty()) {
            String others = missing.stream().filter(k -> !required.contains(k)).limit(3).collect(Collectors.joining(", "));
            if (!others.isEmpty()) {
                advice.add("Other words from this posting that your resume does not use: " + others + ".");
            }
        }
        if (advice.isEmpty()) {
            advice.add(score >= 80 ? "Your resume already covers the keywords this job asks for."
                    : "Your resume covers the job's skills. Add a line about projects that match its description.");
        }
        return advice;
    }

    /** Up to ten words: title words first, then the most frequent description words; stop-words and the job's own skill names are skipped. */
    static List<String> distinctiveWords(String title, String description, Set<String> skipTokens) {
        Map<String, Integer> freq = new LinkedHashMap<>();
        Set<String> inTitle = new LinkedHashSet<>();
        collect(title, freq, inTitle, skipTokens, true);
        collect(description, freq, inTitle, skipTokens, false);
        List<String> out = new ArrayList<>(inTitle);
        freq.entrySet().stream().filter(e -> !inTitle.contains(e.getKey()))
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed()) // stable: ties keep first-seen order
                .forEach(e -> out.add(e.getKey()));
        return out.size() > MAX_WORDS ? new ArrayList<>(out.subList(0, MAX_WORDS)) : out;
    }

    private static void collect(String text, Map<String, Integer> freq, Set<String> inTitle, Set<String> skip, boolean isTitle) {
        if (text == null) {
            return;
        }
        Matcher m = WORD.matcher(text);
        while (m.find()) {
            String w = m.group().toLowerCase(Locale.ROOT);
            if (w.length() < MIN_WORD_LENGTH || STOP_WORDS.contains(w) || skip.contains(w)) {
                continue;
            }
            if (isTitle) {
                inTitle.add(w);
            } else {
                freq.merge(w, 1, Integer::sum);
            }
        }
    }
}
