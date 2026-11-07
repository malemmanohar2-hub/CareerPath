package com.campushire.service;

import com.campushire.entity.enums.ReviewCriterion;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Advisory scoring of an applicant against a job. A pure function of the facts, so it is easy to test.
 * Every score (0-100) comes with a plain-English reason, and scores never change an application's status:
 * the recruiter always decides. A criterion that cannot be judged returns a null score and is left out of the total.
 */
@Component
public class ScoringService {

    public record ProjectFact(String title, String techStack, String description) {}

    public record Facts(Set<String> skillsLower, List<String> required, List<String> preferred, List<ProjectFact> projects,
                        int internshipCount, long internshipMonths, int certifications,
                        boolean hasSummary, boolean hasLinks, boolean hasResume) {}

    public record Auto(Integer score, String reason) {}

    /** A criterion's weight and the score that counts for it (the recruiter's score if given, else the automatic one). */
    public record Weighted(int weight, Integer effectiveScore) {}

    public record Overall(Integer score, int coveragePercent) {}

    public Auto score(ReviewCriterion criterion, Facts f) {
        return switch (criterion) {
            case RELEVANT_SKILLS -> skills(f);
            case PROJECT_RELEVANCE -> projects(f);
            case INTERNSHIP_EXPERIENCE -> internships(f);
            case RESUME_COMPLETENESS -> completeness(f);
            case ASSESSMENT_PERFORMANCE -> new Auto(null, "Not scored automatically. Enter a score after the assessment round.");
        };
    }

    /**
     * Weighted average of the criteria that have a score. Criteria without a score are skipped, and
     * coveragePercent says how much of the total weight the result is based on.
     */
    public Overall overall(List<Weighted> items) {
        int totalWeight = items.stream().mapToInt(Weighted::weight).sum();
        int counted = 0;
        double sum = 0;
        for (Weighted w : items) {
            if (w.weight() > 0 && w.effectiveScore() != null) {
                counted += w.weight();
                sum += (double) w.weight() * w.effectiveScore();
            }
        }
        if (counted == 0) {
            return new Overall(null, 0);
        }
        return new Overall((int) Math.round(sum / counted), totalWeight == 0 ? 0 : (int) Math.round(100.0 * counted / totalWeight));
    }

    // ------------------------------------------------------------------ criteria

    private Auto skills(Facts f) {
        if (f.required().isEmpty()) {
            return new Auto(null, "This job lists no required skills, so skills are not scored.");
        }
        List<String> missingReq = missing(f.required(), f.skillsLower());
        int reqHave = f.required().size() - missingReq.size();
        double reqRatio = (double) reqHave / f.required().size();
        StringBuilder reason = new StringBuilder("Has " + reqHave + " of " + f.required().size() + " required skills");
        if (!missingReq.isEmpty()) {
            reason.append(" (missing: ").append(String.join(", ", missingReq)).append(")");
        }
        int score;
        if (f.preferred().isEmpty()) {
            score = (int) Math.round(reqRatio * 100);
        } else {
            int prefHave = f.preferred().size() - missing(f.preferred(), f.skillsLower()).size();
            score = (int) Math.round(reqRatio * 85 + 15.0 * prefHave / f.preferred().size());
            reason.append("; ").append(prefHave).append(" of ").append(f.preferred().size()).append(" preferred skills");
        }
        return new Auto(score, reason.toString());
    }

    private Auto projects(Facts f) {
        int n = f.projects().size();
        if (n == 0) {
            return new Auto(0, "No projects on the profile.");
        }
        int countScore = (int) Math.round(Math.min(n, 3) / 3.0 * 100);
        String noun = n + (n == 1 ? " project" : " projects");
        if (f.required().isEmpty()) {
            return new Auto(countScore, noun + ". The job lists no required skills to match them against.");
        }
        List<String> covered = f.required().stream().filter(s -> f.projects().stream().anyMatch(p -> mentions(p, s))).toList();
        double coverage = (double) covered.size() / f.required().size();
        int score = (int) Math.round(coverage * 70 + countScore * 0.30);
        String reason = noun + "; they use " + covered.size() + " of " + f.required().size() + " required skills"
                + (covered.isEmpty() ? "" : " (" + String.join(", ", covered) + ")");
        return new Auto(score, reason);
    }

    private Auto internships(Facts f) {
        if (f.internshipCount() == 0) {
            return new Auto(0, "No internships or work experience listed.");
        }
        long months = f.internshipMonths();
        int score = (int) Math.min(100, Math.round(months * 100.0 / 6)); // six months counts as full marks
        String entries = f.internshipCount() + (f.internshipCount() == 1 ? " entry" : " entries");
        return new Auto(score, entries + ", about " + months + (months == 1 ? " month" : " months") + " in total.");
    }

    private Auto completeness(Facts f) {
        int score = 0;
        List<String> missing = new ArrayList<>();
        score += f.hasResume() ? 25 : 0;
        if (!f.hasResume()) missing.add("a resume");
        score += f.hasSummary() ? 15 : 0;
        if (!f.hasSummary()) missing.add("a profile summary");
        boolean skills = f.skillsLower().size() >= 3;
        score += skills ? 15 : 0;
        if (!skills) missing.add("at least 3 skills");
        boolean projects = !f.projects().isEmpty();
        score += projects ? 15 : 0;
        if (!projects) missing.add("a project");
        score += f.certifications() > 0 ? 10 : 0;
        if (f.certifications() == 0) missing.add("a certification");
        score += f.hasLinks() ? 10 : 0;
        if (!f.hasLinks()) missing.add("a GitHub or LinkedIn link");
        boolean experience = f.internshipCount() > 0;
        score += experience ? 10 : 0;
        if (!experience) missing.add("an internship");
        return new Auto(score, missing.isEmpty() ? "The profile is complete." : "Missing: " + String.join(", ", missing) + ".");
    }

    // ------------------------------------------------------------------ helpers

    static List<String> missing(List<String> wanted, Set<String> haveLower) {
        return wanted.stream().filter(s -> !haveLower.contains(s.toLowerCase(Locale.ROOT))).collect(Collectors.toList());
    }

    /** Whole-word match, so "Java" is not found in "JavaScript". */
    static boolean mentions(ProjectFact p, String skill) {
        String text = ((p.title() == null ? "" : p.title()) + " " + (p.techStack() == null ? "" : p.techStack()) + " "
                + (p.description() == null ? "" : p.description())).toLowerCase(Locale.ROOT);
        Pattern pattern = Pattern.compile("(?<![a-z0-9+#])" + Pattern.quote(skill.toLowerCase(Locale.ROOT)) + "(?![a-z0-9+#])");
        return pattern.matcher(text).find();
    }
}
