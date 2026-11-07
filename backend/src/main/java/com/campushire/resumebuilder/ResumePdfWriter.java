package com.campushire.resumebuilder;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import com.campushire.resumebuilder.PdfTextLayout.Align;
import com.campushire.resumebuilder.PdfTextLayout.Rgb;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

/**
 * Renders a draft to a clean single-column A4 PDF: no tables, images or columns, plain section headings, real selectable text, so
 * applicant-tracking systems and the portal's own text extractor read it in order. The three templates differ in fonts, spacing and
 * heading style only.
 */
public final class ResumePdfWriter {

    private ResumePdfWriter() {}

    /** Visual identity of a template. */
    record Style(String id, Standard14Fonts.FontName body, Standard14Fonts.FontName bold, Standard14Fonts.FontName italic,
                 float bodySize, float nameSize, float headingSize, float leading, float sectionGap, float itemGap, float margin,
                 boolean centerHeader, Rgb accent, HeadingStyle heading) {}

    /** classic: caps with a full rule below; modern: coloured caps with a short accent bar; compact: bold title case over a hairline. */
    enum HeadingStyle { CAPS_RULE, CAPS_ACCENT_BAR, TITLE_HAIRLINE }

    static final Style CLASSIC = new Style("classic", Standard14Fonts.FontName.TIMES_ROMAN, Standard14Fonts.FontName.TIMES_BOLD,
            Standard14Fonts.FontName.TIMES_ITALIC, 10.5f, 20f, 11.5f, 1.25f, 10f, 4f, 50f, true, Rgb.BLACK, HeadingStyle.CAPS_RULE);
    static final Style MODERN = new Style("modern", Standard14Fonts.FontName.HELVETICA, Standard14Fonts.FontName.HELVETICA_BOLD,
            Standard14Fonts.FontName.HELVETICA_OBLIQUE, 10f, 22f, 11f, 1.3f, 12f, 5f, 48f, false, new Rgb(0.10f, 0.24f, 0.48f),
            HeadingStyle.CAPS_ACCENT_BAR);
    static final Style COMPACT = new Style("compact", Standard14Fonts.FontName.HELVETICA, Standard14Fonts.FontName.HELVETICA_BOLD,
            Standard14Fonts.FontName.HELVETICA_OBLIQUE, 9.2f, 16f, 10f, 1.18f, 7f, 3f, 40f, false, new Rgb(0.25f, 0.25f, 0.25f),
            HeadingStyle.TITLE_HAIRLINE);

    static Style styleFor(String template) {
        return switch (template == null ? "classic" : template.toLowerCase(Locale.ROOT)) {
            case "modern" -> MODERN;
            case "compact" -> COMPACT;
            default -> CLASSIC;
        };
    }

    public static byte[] render(ResumeDraft d) {
        Style s = styleFor(d.template());
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDFont body = new PDType1Font(s.body());
            PDFont bold = new PDType1Font(s.bold());
            PDFont italic = new PDType1Font(s.italic());
            String name = d.personal() == null ? "" : d.personal().fullName();
            try (PdfTextLayout t = new PdfTextLayout(doc, s.margin())) {
                header(t, d.personal(), s, body, bold);
                summary(t, d.summary(), s, body, bold);
                education(t, d.education(), s, body, bold, italic);
                skills(t, d.skills(), s, body, bold);
                projects(t, d.projects(), s, body, bold, italic);
                experience(t, d.experience(), s, body, bold, italic);
                certifications(t, d.certifications(), s, body, bold);
                achievements(t, d.achievements(), s, body, bold);
            }
            PDDocumentInformation info = doc.getDocumentInformation();
            info.setTitle(PdfTextLayout.sanitize("Resume - " + (name == null || name.isBlank() ? "CampusHire" : name), body));
            info.setCreator("CampusHire Resume Builder");
            info.setCreationDate(Calendar.getInstance());
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Could not generate the resume PDF", e);
        }
    }

    // ------------------------------------------------------------------ sections

    private static void header(PdfTextLayout t, Personal p, Style s, PDFont body, PDFont bold) throws IOException {
        Align align = s.centerHeader() ? Align.CENTER : Align.LEFT;
        String name = p == null || p.fullName().isBlank() ? "Resume" : p.fullName();
        t.paragraph(name, bold, s.nameSize(), 1.15f, 0, s.id().equals("modern") ? s.accent() : Rgb.BLACK, align);
        if (p == null) {
            return;
        }
        if (!p.headline().isBlank()) {
            t.paragraph(p.headline(), body, s.bodySize() + 1, s.leading(), 0, Rgb.BLACK, align);
        }
        List<String> contact = new ArrayList<>();
        for (String c : new String[]{p.email(), p.phone(), p.location()}) {
            if (!c.isBlank()) {
                contact.add(c);
            }
        }
        for (Link l : p.links()) {
            contact.add(l.label().isBlank() ? l.url() : l.label() + ": " + l.url());
        }
        if (!contact.isEmpty()) {
            t.paragraph(String.join(" | ", contact), body, s.bodySize(), s.leading(), 0, Rgb.BLACK, align);
        }
    }

    private static void heading(PdfTextLayout t, String title, Style s, PDFont bold) throws IOException {
        t.space(s.sectionGap());
        t.ensureSpace(s.headingSize() * 3 + s.bodySize() * s.leading()); // never leave a heading alone at the bottom of a page
        switch (s.heading()) {
            case CAPS_RULE -> {
                t.paragraph(title.toUpperCase(Locale.ROOT), bold, s.headingSize(), 1.2f, 0, Rgb.BLACK, Align.LEFT);
                t.space(1);
                t.rule(t.contentWidth(), 0.7f, Rgb.BLACK);
            }
            case CAPS_ACCENT_BAR -> {
                t.paragraph(title.toUpperCase(Locale.ROOT), bold, s.headingSize(), 1.2f, 0, s.accent(), Align.LEFT);
                t.space(1);
                t.rule(34, 2f, s.accent());
            }
            case TITLE_HAIRLINE -> {
                t.rule(t.contentWidth(), 0.4f, new Rgb(0.6f, 0.6f, 0.6f));
                t.space(2);
                t.paragraph(title, bold, s.headingSize(), 1.2f, 0, s.accent(), Align.LEFT);
            }
        }
        t.space(s.itemGap());
    }

    private static void summary(PdfTextLayout t, String summary, Style s, PDFont body, PDFont bold) throws IOException {
        if (summary == null || summary.isBlank()) {
            return;
        }
        heading(t, "Summary", s, bold);
        t.paragraph(summary, body, s.bodySize(), s.leading(), 0, Rgb.BLACK, Align.LEFT);
    }

    private static void education(PdfTextLayout t, List<Education> list, Style s, PDFont body, PDFont bold, PDFont italic) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Education", s, bold);
        for (Education e : list) {
            t.leftRight(first(e.institution(), "Education"), bold, years(e.startYear(), e.endYear()), body, s.bodySize(), s.leading(), Rgb.BLACK);
            String degree = e.degree().isBlank() ? e.field() : e.field().isBlank() ? e.degree() : e.degree() + ", " + e.field();
            String line = degree.isBlank() ? e.grade() : e.grade().isBlank() ? degree : degree + " | " + e.grade();
            if (!line.isBlank()) {
                t.paragraph(line, italic, s.bodySize(), s.leading(), 0, Rgb.BLACK, Align.LEFT);
            }
            t.space(s.itemGap());
        }
    }

    private static void skills(PdfTextLayout t, List<SkillGroup> list, Style s, PDFont body, PDFont bold) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Skills", s, bold);
        for (SkillGroup g : list) {
            String label = g.category().isBlank() ? "" : g.category() + ":";
            t.labelled(label, bold, String.join(", ", g.items()), body, s.bodySize(), s.leading(), Rgb.BLACK);
        }
    }

    private static void projects(PdfTextLayout t, List<ProjectEntry> list, Style s, PDFont body, PDFont bold, PDFont italic) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Projects", s, bold);
        for (ProjectEntry p : list) {
            t.ensureSpace(s.bodySize() * s.leading() * 3);
            t.labelled(first(p.name(), "Project"), bold, p.tech().isBlank() ? "" : "| " + p.tech(), italic, s.bodySize(), s.leading(), Rgb.BLACK);
            if (!p.link().isBlank()) {
                t.paragraph(p.link(), body, s.bodySize(), s.leading(), 0, Rgb.BLACK, Align.LEFT);
            }
            bullets(t, p.bullets(), s, body);
            t.space(s.itemGap());
        }
    }

    private static void experience(PdfTextLayout t, List<ExperienceEntry> list, Style s, PDFont body, PDFont bold, PDFont italic) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Experience", s, bold);
        for (ExperienceEntry e : list) {
            t.ensureSpace(s.bodySize() * s.leading() * 3);
            String title = e.role().isBlank() ? first(e.company(), "Experience") : e.company().isBlank() ? e.role() : e.role() + ", " + e.company();
            t.leftRight(title, bold, years(e.start(), e.end()), body, s.bodySize(), s.leading(), Rgb.BLACK);
            bullets(t, e.bullets(), s, body);
            t.space(s.itemGap());
        }
    }

    private static void certifications(PdfTextLayout t, List<CertificationEntry> list, Style s, PDFont body, PDFont bold) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Certifications", s, bold);
        List<String> lines = new ArrayList<>();
        for (CertificationEntry c : list) {
            String line = c.name();
            if (!c.issuer().isBlank()) {
                line += line.isBlank() ? c.issuer() : " - " + c.issuer();
            }
            if (!c.year().isBlank()) {
                line += " (" + c.year() + ")";
            }
            lines.add(line);
        }
        bullets(t, lines, s, body);
    }

    private static void achievements(PdfTextLayout t, List<String> list, Style s, PDFont body, PDFont bold) throws IOException {
        if (list.isEmpty()) {
            return;
        }
        heading(t, "Achievements", s, bold);
        bullets(t, list, s, body);
    }

    private static void bullets(PdfTextLayout t, List<String> list, Style s, PDFont body) throws IOException {
        String glyph = PdfTextLayout.canEncode(body, 0x2022) ? "•" : "-";
        for (String b : list) {
            t.bullet(b, glyph, body, s.bodySize(), s.leading(), 8, Rgb.BLACK);
        }
    }

    private static String years(String from, String to) {
        if (from.isBlank()) {
            return to;
        }
        return to.isBlank() ? from : from + " - " + to;
    }

    private static String first(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
