package com.campushire.resumebuilder;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.ReviewCheck;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Rule-based, explainable resume review. Pure functions over a draft: no database, no network. The score is a weighted sum of the
 * checks (the weights add up to 100); action verbs and numbers earn partial credit in proportion to the bullets that satisfy them.
 */
public final class ResumeReviewer {

    private ResumeReviewer() {}

    public record Result(int score, String grade, List<ReviewCheck> checks, List<String> tips) {}

    static final int MIN_SUMMARY_WORDS = 25;
    static final int MAX_SUMMARY_WORDS = 80;
    static final int MIN_SKILLS = 6;
    static final int MIN_ENTRIES = 2;
    static final double VERB_TARGET = 0.7;
    static final double NUMBER_TARGET = 0.3;
    static final int MIN_WORDS = 150;
    static final int MAX_WORDS = 800;

    private static final Pattern PRONOUNS = Pattern.compile("(?i:\\b(my|me|mine|myself|we|our|ours)\\b)|\\bI\\b");
    private static final Pattern NUMBER = Pattern.compile("\\d");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    /** Lower-case first words that read as a strong opening for a bullet. */
    static final Set<String> ACTION_VERBS = Set.of(
            "achieved", "analysed", "analyzed", "applied", "architected", "authored", "automated", "awarded", "built", "cleaned", "collaborated",
            "completed", "conducted", "configured", "contributed", "coordinated", "created", "debugged", "decreased", "delivered",
            "deployed", "designed", "developed", "directed", "documented", "drove", "earned", "enabled", "enhanced", "engineered",
            "established", "evaluated", "executed", "expanded", "explored", "facilitated", "fixed", "founded", "generated", "guided",
            "handled", "identified", "implemented", "improved", "increased", "initiated", "integrated", "introduced", "investigated",
            "launched", "led", "maintained", "managed", "mentored", "migrated", "modelled", "modeled", "monitored", "optimised", "optimized",
            "organised", "organized", "owned", "partnered", "performed", "planned", "presented", "prepared", "produced", "programmed",
            "published", "ranked", "rebuilt", "reduced", "refactored", "released", "replaced", "researched", "resolved", "restructured",
            "reviewed", "scaled", "secured", "shipped", "simplified", "solved", "spearheaded", "streamlined", "supported", "taught",
            "tested", "trained", "transformed", "troubleshot", "upgraded", "utilised", "utilized", "validated", "visualised",
            "visualized", "won", "wrote", "coached", "composed", "crafted", "curated", "customised", "customized", "demonstrated",
            "devised", "drafted", "formulated", "mapped", "measured", "negotiated", "orchestrated", "pioneered", "proposed", "tuned");

    public static Result review(ResumeDraft d) {
        List<String> bullets = bullets(d);
        List<ReviewCheck> checks = new ArrayList<>();
        double score = 0;

        boolean hasName = !d.personal().fullName().isBlank();
        checks.add(check("name", hasName, "Your name is on the resume.", "Add your full name at the top."));
        score += hasName ? 6 : 0;

        String email = d.personal().email();
        boolean hasEmail = !email.isBlank() && EMAIL.matcher(email).matches();
        checks.add(check("email", hasEmail, "A contact email is included.", "Add a professional email address."));
        score += hasEmail ? 6 : 0;

        boolean hasPhone = !d.personal().phone().isBlank();
        checks.add(check("phone", hasPhone, "A phone number is included.", "Add a phone number recruiters can call."));
        score += hasPhone ? 4 : 0;

        int summaryWords = words(d.summary());
        boolean summaryOk = summaryWords >= MIN_SUMMARY_WORDS && summaryWords <= MAX_SUMMARY_WORDS;
        checks.add(check("summary", summaryOk, "Your summary is a good length (" + summaryWords + " words).",
                summaryWords == 0 ? "Add a short summary of 25-80 words: who you are, your strongest skills and what you want."
                        : summaryWords < MIN_SUMMARY_WORDS ? "Your summary is short (" + summaryWords + " words). Aim for 25-80 words."
                        : "Your summary is long (" + summaryWords + " words). Trim it to 80 words or fewer."));
        score += summaryOk ? 12 : 0;

        boolean hasEducation = d.education().stream().anyMatch(e -> !e.institution().isBlank());
        checks.add(check("education", hasEducation, "Education is listed.", "Add your college and degree under Education."));
        score += hasEducation ? 10 : 0;

        int skillCount = d.skills().stream().mapToInt(g -> g.items().size()).sum();
        boolean skillsOk = skillCount >= MIN_SKILLS;
        checks.add(check("skills", skillsOk, "You list " + skillCount + " skills.",
                "List at least " + MIN_SKILLS + " skills (you have " + skillCount + "), grouped by category."));
        score += skillsOk ? 10 : 0;

        int entries = d.projects().size() + d.experience().size();
        boolean entriesOk = entries >= MIN_ENTRIES;
        checks.add(check("experience", entriesOk, "You show " + entries + " projects or experiences.",
                "Add at least " + MIN_ENTRIES + " projects or internships (you have " + entries + "). Projects count for freshers."));
        score += entriesOk ? 14 : 0;

        int withVerb = (int) bullets.stream().filter(ResumeReviewer::startsWithActionVerb).count();
        double verbShare = bullets.isEmpty() ? 0 : (double) withVerb / bullets.size();
        boolean verbsOk = !bullets.isEmpty() && verbShare >= VERB_TARGET;
        checks.add(check("action_verbs", verbsOk, percent(verbShare) + " of your bullets start with an action verb.",
                bullets.isEmpty() ? "Add bullet points under your projects and experience, each starting with a verb like Built or Reduced."
                        : "Only " + percent(verbShare) + " of your bullets start with an action verb. Begin each with one (Built, Designed, Automated, Led)."));
        score += 12 * Math.min(1.0, verbShare / VERB_TARGET);

        int withNumber = (int) bullets.stream().filter(b -> NUMBER.matcher(b).find()).count();
        double numberShare = bullets.isEmpty() ? 0 : (double) withNumber / bullets.size();
        boolean numbersOk = !bullets.isEmpty() && numberShare >= NUMBER_TARGET;
        checks.add(check("numbers", numbersOk, percent(numberShare) + " of your bullets include a number.",
                "Quantify your impact: only " + percent(numberShare) + " of your bullets include a number. Add results like \"cut load time by 40%\" where true."));
        score += 12 * Math.min(1.0, numberShare / NUMBER_TARGET);

        boolean noPronouns = pronounFree(d, bullets);
        checks.add(check("pronouns", noPronouns, "No personal pronouns (I, my, we) found.",
                "Remove personal pronouns (I, my, we, our) from the summary and bullets; start with the action instead."));
        score += noPronouns ? 8 : 0;

        int totalWords = totalWords(d);
        boolean lengthOk = totalWords >= MIN_WORDS && totalWords <= MAX_WORDS;
        checks.add(check("length", lengthOk, "The length is reasonable (about " + totalWords + " words).",
                totalWords < MIN_WORDS ? "The resume looks thin (about " + totalWords + " words). Add detail to your projects and skills."
                        : "The resume is long (about " + totalWords + " words). Freshers are best served by one page."));
        score += lengthOk ? 6 : 0;

        int rounded = (int) Math.round(score);
        String grade = rounded >= 80 ? "STRONG" : rounded >= 55 ? "GOOD" : "NEEDS_WORK";
        List<String> tips = new ArrayList<>();
        for (ReviewCheck c : checks) {
            if (!c.ok()) {
                tips.add(c.message());
            }
        }
        if (tips.isEmpty()) {
            tips.add("Your resume covers the basics. Tailor the skills and wording to each job you apply for.");
        }
        return new Result(rounded, grade, checks, tips);
    }

    // ------------------------------------------------------------------ text views of a draft

    /** Every bullet of every project and experience entry. */
    public static List<String> bullets(ResumeDraft d) {
        List<String> out = new ArrayList<>();
        for (ProjectEntry p : d.projects()) {
            out.addAll(p.bullets());
        }
        for (ExperienceEntry e : d.experience()) {
            out.addAll(e.bullets());
        }
        return out;
    }

    /** All of the draft's text, one item per line (used for keyword matching against a job). */
    public static String fullText(ResumeDraft d) {
        return join(d, true);
    }

    /** The same without name, email, phone, location and links: what may be shown to the AI reviewer. */
    public static String textWithoutContact(ResumeDraft d) {
        return join(d, false);
    }

    private static String join(ResumeDraft d, boolean withContact) {
        List<String> parts = new ArrayList<>();
        if (withContact) {
            add(parts, d.personal().fullName(), d.personal().email(), d.personal().phone(), d.personal().location());
            d.personal().links().forEach(l -> add(parts, l.label(), l.url()));
        }
        add(parts, d.personal().headline(), d.summary());
        for (Education e : d.education()) {
            add(parts, e.institution(), e.degree(), e.field(), e.startYear(), e.endYear(), e.grade());
        }
        for (SkillGroup g : d.skills()) {
            add(parts, g.category());
            add(parts, String.join(", ", g.items()));
        }
        for (ProjectEntry p : d.projects()) {
            add(parts, p.name(), p.tech());
            p.bullets().forEach(b -> add(parts, b));
        }
        for (ExperienceEntry e : d.experience()) {
            add(parts, e.company(), e.role(), e.start(), e.end());
            e.bullets().forEach(b -> add(parts, b));
        }
        for (CertificationEntry c : d.certifications()) {
            add(parts, c.name(), c.issuer(), c.year());
        }
        d.achievements().forEach(a -> add(parts, a));
        return String.join("\n", parts);
    }

    private static void add(List<String> out, String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                out.add(v);
            }
        }
    }

    // ------------------------------------------------------------------ helpers

    static boolean startsWithActionVerb(String bullet) {
        String first = firstWord(bullet);
        return !first.isEmpty() && ACTION_VERBS.contains(first);
    }

    static String firstWord(String text) {
        String t = text.trim().replaceFirst("^[^A-Za-z]+", "");
        int end = 0;
        while (end < t.length() && (Character.isLetter(t.charAt(end)) || t.charAt(end) == '-')) {
            end++;
        }
        return t.substring(0, end).toLowerCase(Locale.ROOT);
    }

    private static boolean pronounFree(ResumeDraft d, List<String> bullets) {
        if (PRONOUNS.matcher(d.summary()).find() || PRONOUNS.matcher(d.personal().headline()).find()) {
            return false;
        }
        return bullets.stream().noneMatch(b -> PRONOUNS.matcher(b).find())
                && d.achievements().stream().noneMatch(a -> PRONOUNS.matcher(a).find());
    }

    static boolean hasPronoun(String text) {
        return PRONOUNS.matcher(text).find();
    }

    static int words(String text) {
        return text == null || text.isBlank() ? 0 : text.trim().split("\\s+").length;
    }

    private static int totalWords(ResumeDraft d) {
        return words(fullText(d).replace('\n', ' '));
    }

    private static String percent(double share) {
        return Math.round(share * 100) + "%";
    }

    private static ReviewCheck check(String id, boolean ok, String good, String bad) {
        return new ReviewCheck(id, ok, ok ? good : bad);
    }
}
