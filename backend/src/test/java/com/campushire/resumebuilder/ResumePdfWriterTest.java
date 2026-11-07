package com.campushire.resumebuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import java.util.ArrayList;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class ResumePdfWriterTest {

    private static String text(byte[] pdf) throws Exception {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    @Test
    void everyTemplateProducesAReadableA4PdfWithRealText() throws Exception {
        for (String template : List.of("classic", "modern", "compact")) {
            byte[] pdf = ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.strong(template, "Asha Rao")));
            assertTrue(pdf.length > 1000);
            assertEquals("%PDF-", new String(pdf, 0, 5));
            try (PDDocument doc = Loader.loadPDF(pdf)) {
                assertFalse(doc.isEncrypted());
                assertEquals(1, doc.getNumberOfPages(), template + " should fit on one page");
                assertEquals(PDRectangle.A4.getWidth(), doc.getPage(0).getMediaBox().getWidth(), 0.5);
                assertEquals(PDRectangle.A4.getHeight(), doc.getPage(0).getMediaBox().getHeight(), 0.5);
            }
            String t = text(pdf);
            assertTrue(t.contains("Asha Rao"), template);
            assertTrue(t.contains("asha@college.edu"));
            assertTrue(t.contains("9876543210"));
            assertTrue(t.contains("github.com/asha"));
            assertTrue(t.contains("Placement Tracker"));
            assertTrue(t.contains("Reduced report generation time by 40%"), "bullet text is selectable: " + template);
            assertTrue(t.contains("•"), "bullet glyph");
            assertTrue(t.contains("Java, Python, SQL"));
            assertTrue(t.contains("Software Intern, Acme Software"));
            assertTrue(t.contains("Jun 2025 - Aug 2025"));
            assertTrue(t.contains("Test College of Engineering"));
            assertTrue(t.contains("SQL Fundamentals - Coursera (2025)"));
            assertTrue(t.contains("Winner, college hackathon 2025"));
        }
    }

    @Test
    void headingsUseTheTemplateStyleButAreAlwaysPlainWords() throws Exception {
        String classic = text(ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.strong("classic", "Asha Rao"))));
        String modern = text(ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.strong("modern", "Asha Rao"))));
        String compact = text(ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.strong("compact", "Asha Rao"))));
        for (String upper : List.of("SUMMARY", "EDUCATION", "SKILLS", "PROJECTS", "EXPERIENCE", "CERTIFICATIONS", "ACHIEVEMENTS")) {
            assertTrue(classic.contains(upper), "classic: " + upper);
            assertTrue(modern.contains(upper), "modern: " + upper);
        }
        for (String title : List.of("Summary", "Education", "Skills", "Projects", "Experience", "Certifications", "Achievements")) {
            assertTrue(compact.contains(title), "compact: " + title);
        }
        assertFalse(compact.contains("EDUCATION"));
    }

    @Test
    void sectionsAreWrittenInReadingOrder() throws Exception {
        String t = text(ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.strong("classic", "Asha Rao"))));
        int[] positions = {t.indexOf("Asha Rao"), t.indexOf("SUMMARY"), t.indexOf("EDUCATION"), t.indexOf("SKILLS"), t.indexOf("PROJECTS"),
                t.indexOf("EXPERIENCE"), t.indexOf("CERTIFICATIONS"), t.indexOf("ACHIEVEMENTS")};
        for (int i = 1; i < positions.length; i++) {
            assertTrue(positions[i] > positions[i - 1], "section " + i + " out of order");
        }
    }

    @Test
    void emptySectionsAreLeftOut() throws Exception {
        String t = text(ResumePdfWriter.render(ResumeDraftSanitizer.strict(Drafts.nameOnly("Asha Rao"))));
        assertTrue(t.contains("Asha Rao"));
        assertFalse(t.contains("SKILLS"));
        assertFalse(t.contains("PROJECTS"));
    }

    @Test
    void charactersThePdfFontCannotHoldDoNotBreakGeneration() throws Exception {
        ResumeDraft d = new ResumeDraft("classic", new Personal("Zoë नमस्ते 😀 Ng", "", "z@x.com", "", "", List.of()),
                "Café – résumé with “smart quotes”, an emoji 🚀 and Hindi नमस्ते.",
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        byte[] pdf = ResumePdfWriter.render(ResumeDraftSanitizer.lenient(d));
        String t = text(pdf);
        assertTrue(t.contains("Zoë"));
        assertTrue(t.contains("Café"));
        assertTrue(t.contains("smart quotes"));
    }

    @Test
    void aLongResumeFlowsOntoMoreThanOnePageWithoutLosingText() throws Exception {
        List<ProjectEntry> projects = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            projects.add(new ProjectEntry("Project " + i, "Java, SQL", "https://example.com/p" + i,
                    List.of("Built component number " + i + " handling " + (i + 1) * 100 + " requests with detailed logging and monitoring support",
                            "Reduced latency by " + (10 + i) + "% by caching hot queries and batching writes in the persistence layer",
                            "Designed a review workflow for the team including a checklist, tests and a short demo for every release")));
        }
        List<ExperienceEntry> exp = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            exp.add(new ExperienceEntry("Company " + i, "Engineer " + i, "Jan 202" + i, "Dec 202" + i,
                    List.of("Led a team of " + (i + 2) + " engineers delivering weekly releases with automated checks and clear documentation for support")));
        }
        ResumeDraft d = ResumeDraftSanitizer.strict(new ResumeDraft("modern", new Personal("Long Resume", "", "", "", "", List.of()), Drafts.SUMMARY,
                List.of(new Education("College", "B.Tech", "IT", "2022", "2026", "8 CGPA")),
                List.of(new SkillGroup("Languages", List.of("Java"))), projects, exp, List.of(), List.of()));
        byte[] pdf = ResumePdfWriter.render(d);
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertTrue(doc.getNumberOfPages() >= 2);
        }
        String t = text(pdf);
        assertTrue(t.contains("Project 0"));
        assertTrue(t.contains("Project 9"));
        assertTrue(t.contains("Company 5"));
    }

    @Test
    void aVeryLongUrlAndWordWrapInsteadOfRunningOffThePage() throws Exception {
        String url = "https://example.com/" + "a".repeat(150);
        ResumeDraft d = new ResumeDraft("classic", new Personal("Asha", "", "", "", "", List.of(new Link("Portfolio", url))),
                "", List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        byte[] pdf = ResumePdfWriter.render(d);
        assertTrue(text(pdf).replaceAll("\\s", "").contains("a".repeat(100)));
    }

    @Test
    void educationWithOnlyAYearStillRenders() throws Exception {
        ResumeDraft d = ResumeDraftSanitizer.strict(new ResumeDraft("classic", new Personal("Asha", "", "", "", "", List.of()), "",
                List.of(new Education("", "", "", "", "2026", "")), List.of(), List.of(), List.of(), List.of(), List.of()));
        assertTrue(text(ResumePdfWriter.render(d)).contains("2026"));
    }
}
