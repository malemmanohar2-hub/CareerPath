package com.campushire.resumebuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import com.campushire.exception.ApiException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class ResumeDraftSanitizerTest {

    private static ResumeDraft with(String summary, List<Education> edu, List<SkillGroup> skills, List<ProjectEntry> projects,
                                    List<ExperienceEntry> exp, List<CertificationEntry> certs, List<String> ach) {
        return new ResumeDraft("classic", new Personal("Asha", "", "", "", "", List.of()), summary, edu, skills, projects, exp, certs, ach);
    }

    private static ResumeDraft only(String summary) {
        return with(summary, List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
    }

    private static List<String> fields(ApiException e) {
        return e.getFieldErrors().stream().map(f -> f.field()).toList();
    }

    @Test
    void nullAndMissingPartsBecomeAnEmptyButCompleteDraft() {
        ResumeDraft d = ResumeDraftSanitizer.strict(new ResumeDraft(null, null, null, null, null, null, null, null, null));
        assertEquals("classic", d.template());
        assertEquals("", d.personal().fullName());
        assertEquals("", d.summary());
        assertTrue(d.education().isEmpty() && d.skills().isEmpty() && d.projects().isEmpty() && d.achievements().isEmpty());
        assertEquals("classic", ResumeDraftSanitizer.strict(null).template());
    }

    @Test
    void controlCharactersAndAngleBracketsAreStrippedAndWhitespaceCollapsed() {
        ResumeDraft d = ResumeDraftSanitizer.strict(only("  Hello\u0000\u0007   <b>world</b>\n\tagain  "));
        assertEquals("Hello b world /b again", d.summary());
        assertFalse(d.summary().contains("<"));
    }

    @Test
    void emptyRowsAreDropped() {
        ResumeDraft d = ResumeDraftSanitizer.strict(with("",
                List.of(new Education("", "", "", "", "", ""), new Education("College", "", "", "", "", "")),
                List.of(new SkillGroup("Empty", List.of("", "  ")), new SkillGroup("Langs", List.of("Java", " "))),
                List.of(new ProjectEntry("", "", "", List.of("", " "))),
                List.of(new ExperienceEntry("", "", "", "", List.of())),
                List.of(new CertificationEntry("", "", "")),
                new ArrayList<>(java.util.Arrays.asList("", null, "Won a prize"))));
        assertEquals(1, d.education().size());
        assertEquals(1, d.skills().size());
        assertEquals(List.of("Java"), d.skills().get(0).items());
        assertTrue(d.projects().isEmpty() && d.experience().isEmpty() && d.certifications().isEmpty());
        assertEquals(List.of("Won a prize"), d.achievements());
    }

    @Test
    void theTemplateMustBeOneOfTheThree() {
        ResumeDraft base = only("");
        assertEquals("modern", ResumeDraftSanitizer.strict(new ResumeDraft(" Modern ", base.personal(), "", List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of())).template());
        ApiException e = assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(new ResumeDraft("fancy", base.personal(), "",
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of())));
        assertEquals(List.of("template"), fields(e));
        assertEquals("classic", ResumeDraftSanitizer.lenient(new ResumeDraft("fancy", base.personal(), "", List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of())).template());
    }

    @Test
    void linksMustBeHttpOrHttps() {
        for (String bad : List.of("javascript:alert(1)", "ftp://x.com/a", "//evil.com", "https://", "http://exa mple.com", "data:text/html,hi", "www.example.com")) {
            ResumeDraft d = new ResumeDraft("classic", new Personal("A", "", "", "", "", List.of(new Link("Site", bad))), "", List.of(), List.of(),
                    List.of(), List.of(), List.of(), List.of());
            ApiException e = assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(d), bad);
            assertEquals(List.of("personal.links[0].url"), fields(e), bad);
            assertTrue(ResumeDraftSanitizer.lenient(d).personal().links().isEmpty(), "lenient mode drops it: " + bad);
        }
        ResumeDraft ok = new ResumeDraft("classic", new Personal("A", "", "", "", "", List.of(new Link("GitHub", "HTTPS://github.com/a"),
                new Link("", ""))), "", List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        assertEquals(1, ResumeDraftSanitizer.strict(ok).personal().links().size());
        ProjectEntry p = new ProjectEntry("P", "", "javascript:alert(1)", List.of());
        assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(), List.of(p), List.of(), List.of(), List.of())));
    }

    @Test
    void theEmailMustLookLikeOne() {
        ResumeDraft d = new ResumeDraft("classic", new Personal("A", "", "not an email", "", "", List.of()), "", List.of(), List.of(), List.of(),
                List.of(), List.of(), List.of());
        assertEquals(List.of("personal.email"), fields(assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(d))));
    }

    @Test
    void everyLimitIsEnforcedWithAPreciseField() {
        assertEquals(List.of("summary"), fields(assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(only("x".repeat(701))))));
        assertEquals("x".repeat(700), ResumeDraftSanitizer.strict(only("x".repeat(700))).summary());

        List<Education> nine = Collections.nCopies(9, new Education("College", "", "", "", "", ""));
        assertEquals(List.of("education"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", nine, List.of(), List.of(), List.of(), List.of(), List.of())))));

        List<SkillGroup> eleven = Collections.nCopies(11, new SkillGroup("G", List.of("Java")));
        assertEquals(List.of("skills"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), eleven, List.of(), List.of(), List.of(), List.of())))));

        List<String> thirtyOne = new ArrayList<>();
        for (int i = 0; i < 31; i++) {
            thirtyOne.add("S" + i);
        }
        assertEquals(List.of("skills[0].items"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(new SkillGroup("G", thirtyOne)), List.of(), List.of(), List.of(),
                        List.of())))));

        List<ProjectEntry> eleven2 = Collections.nCopies(11, new ProjectEntry("P", "", "", List.of()));
        assertEquals(List.of("projects"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(), eleven2, List.of(), List.of(), List.of())))));

        List<ExperienceEntry> elevenExp = Collections.nCopies(11, new ExperienceEntry("C", "", "", "", List.of()));
        assertEquals(List.of("experience"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(), List.of(), elevenExp, List.of(), List.of())))));

        List<CertificationEntry> elevenCerts = Collections.nCopies(11, new CertificationEntry("C", "", ""));
        assertEquals(List.of("certifications"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(), List.of(), List.of(), elevenCerts, List.of())))));

        List<String> elevenAch = Collections.nCopies(11, "Won");
        assertEquals(List.of("achievements"), fields(assertThrows(ApiException.class,
                () -> ResumeDraftSanitizer.strict(with("", List.of(), List.of(), List.of(), List.of(), List.of(), elevenAch)))));
    }

    @Test
    void bulletsAreLimitedInCountAndLength() {
        List<String> nine = Collections.nCopies(9, "Built a thing");
        assertEquals(List.of("projects[0].bullets"), fields(assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(
                with("", List.of(), List.of(), List.of(new ProjectEntry("P", "", "", nine)), List.of(), List.of(), List.of())))));
        assertEquals(List.of("experience[0].bullets[0]"), fields(assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(
                with("", List.of(), List.of(), List.of(), List.of(new ExperienceEntry("C", "", "", "", List.of("x".repeat(301)))), List.of(), List.of())))));
        assertEquals("x".repeat(300), ResumeDraftSanitizer.strict(with("", List.of(), List.of(),
                List.of(new ProjectEntry("P", "", "", List.of("x".repeat(300)))), List.of(), List.of(), List.of())).projects().get(0).bullets().get(0));
    }

    @Test
    void otherStringsAreLimitedToTwoHundredCharacters() {
        ApiException e = assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(with("", List.of(new Education("x".repeat(201), "", "", "", "", "")),
                List.of(), List.of(), List.of(), List.of(), List.of())));
        assertEquals(List.of("education[0].institution"), fields(e));
    }

    @Test
    void severalProblemsAreReportedTogether() {
        ResumeDraft d = new ResumeDraft("fancy", new Personal("A", "", "bad", "", "", List.of(new Link("x", "javascript:1"))), "x".repeat(800),
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        ApiException e = assertThrows(ApiException.class, () -> ResumeDraftSanitizer.strict(d));
        assertEquals(400, e.getStatus().value());
        assertTrue(fields(e).containsAll(List.of("template", "personal.email", "personal.links[0].url", "summary")), fields(e).toString());
    }

    @Test
    void lenientModeCutsInsteadOfFailing() {
        ResumeDraft d = ResumeDraftSanitizer.lenient(with("x".repeat(900), Collections.nCopies(12, new Education("C", "", "", "", "", "")),
                List.of(), List.of(), List.of(), List.of(), Collections.nCopies(14, "Won")));
        assertEquals(700, d.summary().length());
        assertEquals(ResumeDraftSanitizer.MAX_EDUCATION, d.education().size());
        assertEquals(ResumeDraftSanitizer.MAX_ACHIEVEMENTS, d.achievements().size());
    }
}
