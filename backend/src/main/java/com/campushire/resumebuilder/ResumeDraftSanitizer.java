package com.campushire.resumebuilder;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import com.campushire.exception.ApiException;
import com.campushire.exception.FieldIssue;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * Cleans and validates a {@link ResumeDraft}. Control characters and angle brackets are stripped, whitespace is collapsed, empty
 * rows are dropped, links must be http(s). STRICT mode (saving what the student sent) reports every limit that is exceeded as a field
 * error; LENIENT mode (prefilled or previously stored drafts) truncates instead, so it never fails.
 */
public final class ResumeDraftSanitizer {

    public static final Set<String> TEMPLATES = Set.of("classic", "modern", "compact");
    public static final int MAX_EDUCATION = 8;
    public static final int MAX_SKILL_GROUPS = 10;
    public static final int MAX_SKILL_ITEMS = 30;
    public static final int MAX_PROJECTS = 10;
    public static final int MAX_EXPERIENCE = 10;
    public static final int MAX_BULLETS = 8;
    public static final int MAX_BULLET = 300;
    public static final int MAX_CERTIFICATIONS = 10;
    public static final int MAX_ACHIEVEMENTS = 10;
    public static final int MAX_LINKS = 6;
    public static final int MAX_SUMMARY = 700;
    public static final int MAX_TEXT = 200;

    private static final Pattern URL = Pattern.compile("^https?://[^\\s<>\"']+$", Pattern.CASE_INSENSITIVE);
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+$");

    private final boolean strict;
    private final List<FieldIssue> issues = new ArrayList<>();

    private ResumeDraftSanitizer(boolean strict) {
        this.strict = strict;
    }

    /** Throws a 400 with one field error per problem. */
    public static ResumeDraft strict(ResumeDraft in) {
        ResumeDraftSanitizer s = new ResumeDraftSanitizer(true);
        ResumeDraft out = s.run(in);
        if (!s.issues.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Validation failed", List.copyOf(s.issues));
        }
        return out;
    }

    /** Never throws: over-long values are cut, bad links dropped. */
    public static ResumeDraft lenient(ResumeDraft in) {
        return new ResumeDraftSanitizer(false).run(in);
    }

    public static ResumeDraft empty() {
        return new ResumeDraft("classic", new Personal("", "", "", "", "", List.of()), "", List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of());
    }

    // ------------------------------------------------------------------ the walk

    private ResumeDraft run(ResumeDraft in) {
        if (in == null) {
            in = empty();
        }
        String template = in.template() == null || in.template().isBlank() ? "classic" : in.template().trim().toLowerCase(Locale.ROOT);
        if (!TEMPLATES.contains(template)) {
            problem("template", "must be classic, modern or compact");
            template = "classic";
        }
        Personal p = in.personal() == null ? new Personal("", "", "", "", "", List.of()) : in.personal();
        String email = text(p.email(), MAX_TEXT, "personal.email");
        if (!email.isEmpty() && !EMAIL.matcher(email).matches()) {
            problem("personal.email", "must be a valid email address");
            email = "";
        }
        Personal personal = new Personal(
                text(p.fullName(), MAX_TEXT, "personal.fullName"),
                text(p.headline(), MAX_TEXT, "personal.headline"),
                email,
                text(p.phone(), MAX_TEXT, "personal.phone"),
                text(p.location(), MAX_TEXT, "personal.location"),
                links(p.links()));
        return new ResumeDraft(template, personal, text(in.summary(), MAX_SUMMARY, "summary"),
                education(in.education()), skills(in.skills()), projects(in.projects()), experience(in.experience()),
                certifications(in.certifications()), simpleList(in.achievements(), MAX_ACHIEVEMENTS, MAX_TEXT, "achievements"));
    }

    private List<Link> links(List<Link> in) {
        List<Link> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            Link l = in.get(i);
            if (l == null) {
                continue;
            }
            String path = "personal.links[" + i + "]";
            String label = text(l.label(), MAX_TEXT, path + ".label");
            String url = text(l.url(), MAX_TEXT, path + ".url");
            if (label.isEmpty() && url.isEmpty()) {
                continue;
            }
            if (!validUrl(url)) {
                problem(path + ".url", "must be a link starting with http:// or https://");
                continue;
            }
            if (out.size() >= MAX_LINKS) {
                problem("personal.links", "at most " + MAX_LINKS + " links");
                break;
            }
            out.add(new Link(label, url));
        }
        return out;
    }

    private List<Education> education(List<Education> in) {
        List<Education> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            Education e = in.get(i);
            if (e == null) {
                continue;
            }
            String p = "education[" + i + "].";
            Education c = new Education(text(e.institution(), MAX_TEXT, p + "institution"), text(e.degree(), MAX_TEXT, p + "degree"),
                    text(e.field(), MAX_TEXT, p + "field"), text(e.startYear(), MAX_TEXT, p + "startYear"),
                    text(e.endYear(), MAX_TEXT, p + "endYear"), text(e.grade(), MAX_TEXT, p + "grade"));
            if (c.institution().isEmpty() && c.degree().isEmpty() && c.field().isEmpty() && c.startYear().isEmpty()
                    && c.endYear().isEmpty() && c.grade().isEmpty()) {
                continue;
            }
            if (add(out, c, MAX_EDUCATION, "education")) {
                break;
            }
        }
        return out;
    }

    private List<SkillGroup> skills(List<SkillGroup> in) {
        List<SkillGroup> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            SkillGroup g = in.get(i);
            if (g == null) {
                continue;
            }
            String p = "skills[" + i + "].";
            String category = text(g.category(), MAX_TEXT, p + "category");
            List<String> items = simpleList(g.items(), MAX_SKILL_ITEMS, MAX_TEXT, p + "items");
            if (items.isEmpty()) {
                continue; // a group without skills carries nothing
            }
            if (add(out, new SkillGroup(category, items), MAX_SKILL_GROUPS, "skills")) {
                break;
            }
        }
        return out;
    }

    private List<ProjectEntry> projects(List<ProjectEntry> in) {
        List<ProjectEntry> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            ProjectEntry e = in.get(i);
            if (e == null) {
                continue;
            }
            String p = "projects[" + i + "].";
            String link = text(e.link(), MAX_TEXT, p + "link");
            if (!link.isEmpty() && !validUrl(link)) {
                problem(p + "link", "must be a link starting with http:// or https://");
                link = "";
            }
            ProjectEntry c = new ProjectEntry(text(e.name(), MAX_TEXT, p + "name"), text(e.tech(), MAX_TEXT, p + "tech"), link,
                    simpleList(e.bullets(), MAX_BULLETS, MAX_BULLET, p + "bullets"));
            if (c.name().isEmpty() && c.tech().isEmpty() && c.link().isEmpty() && c.bullets().isEmpty()) {
                continue;
            }
            if (add(out, c, MAX_PROJECTS, "projects")) {
                break;
            }
        }
        return out;
    }

    private List<ExperienceEntry> experience(List<ExperienceEntry> in) {
        List<ExperienceEntry> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            ExperienceEntry e = in.get(i);
            if (e == null) {
                continue;
            }
            String p = "experience[" + i + "].";
            ExperienceEntry c = new ExperienceEntry(text(e.company(), MAX_TEXT, p + "company"), text(e.role(), MAX_TEXT, p + "role"),
                    text(e.start(), MAX_TEXT, p + "start"), text(e.end(), MAX_TEXT, p + "end"),
                    simpleList(e.bullets(), MAX_BULLETS, MAX_BULLET, p + "bullets"));
            if (c.company().isEmpty() && c.role().isEmpty() && c.start().isEmpty() && c.end().isEmpty() && c.bullets().isEmpty()) {
                continue;
            }
            if (add(out, c, MAX_EXPERIENCE, "experience")) {
                break;
            }
        }
        return out;
    }

    private List<CertificationEntry> certifications(List<CertificationEntry> in) {
        List<CertificationEntry> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            CertificationEntry e = in.get(i);
            if (e == null) {
                continue;
            }
            String p = "certifications[" + i + "].";
            CertificationEntry c = new CertificationEntry(text(e.name(), MAX_TEXT, p + "name"), text(e.issuer(), MAX_TEXT, p + "issuer"),
                    text(e.year(), MAX_TEXT, p + "year"));
            if (c.name().isEmpty() && c.issuer().isEmpty() && c.year().isEmpty()) {
                continue;
            }
            if (add(out, c, MAX_CERTIFICATIONS, "certifications")) {
                break;
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ helpers

    /** Adds unless the list is full. Returns true when the limit was hit (the caller stops). */
    private <T> boolean add(List<T> out, T item, int max, String path) {
        if (out.size() >= max) {
            problem(path, "at most " + max + " entries");
            return true;
        }
        out.add(item);
        return false;
    }

    private List<String> simpleList(List<String> in, int maxItems, int maxLen, String path) {
        List<String> out = new ArrayList<>();
        if (in == null) {
            return out;
        }
        for (int i = 0; i < in.size(); i++) {
            String s = text(in.get(i), maxLen, path + "[" + i + "]");
            if (s.isEmpty()) {
                continue;
            }
            if (out.size() >= maxItems) {
                problem(path, "at most " + maxItems + " entries");
                break;
            }
            out.add(s);
        }
        return out;
    }

    /** Single-line text: control characters and angle brackets removed, whitespace collapsed, trimmed, length checked. */
    private String text(String raw, int max, String path) {
        String s = clean(raw);
        if (s.length() > max) {
            problem(path, "must be at most " + max + " characters");
            s = s.substring(0, max).trim();
        }
        return s;
    }

    public static String clean(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("[\\p{Cntrl}\\u2028\\u2029<>]", " ").replaceAll("\\s+", " ").trim();
    }

    private void problem(String field, String message) {
        if (strict) {
            issues.add(new FieldIssue(field, message));
        }
    }

    static boolean validUrl(String url) {
        if (!URL.matcher(url).matches()) {
            return false;
        }
        try {
            return URI.create(url).getHost() != null;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
