package com.campushire.resumebuilder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.ReviewCheck;
import java.util.List;
import org.junit.jupiter.api.Test;

class ResumeReviewerTest {

    private static boolean ok(ResumeReviewer.Result r, String id) {
        return r.checks().stream().filter(c -> c.id().equals(id)).map(ReviewCheck::ok).findFirst().orElseThrow();
    }

    @Test
    void aWellBuiltDraftScoresStrong() {
        ResumeReviewer.Result r = ResumeReviewer.review(ResumeDraftSanitizer.strict(Drafts.strong("classic", "Asha Rao")));
        assertTrue(r.score() >= 80, "score " + r.score());
        assertEquals("STRONG", r.grade());
        for (ReviewCheck c : r.checks()) {
            assertTrue(c.ok(), c.id() + ": " + c.message());
        }
        assertEquals(1, r.tips().size());
        assertEquals(11, r.checks().size());
    }

    @Test
    void aNameOnlyDraftNeedsWorkAndEveryMissingPartHasATip() {
        ResumeReviewer.Result r = ResumeReviewer.review(ResumeDraftSanitizer.strict(Drafts.nameOnly("Asha Rao")));
        assertEquals("NEEDS_WORK", r.grade());
        assertTrue(r.score() < 30, "score " + r.score());
        assertTrue(ok(r, "name"));
        for (String id : List.of("email", "phone", "summary", "education", "skills", "experience", "action_verbs", "numbers", "length")) {
            assertFalse(ok(r, id), id);
        }
        assertTrue(ok(r, "pronouns"), "nothing written means no pronouns");
        assertTrue(r.tips().size() >= 8);
    }

    @Test
    void theSummaryNeedsBetween25And80Words() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        assertTrue(ok(ResumeReviewer.review(base), "summary"));
        ResumeDraft shortSummary = new ResumeDraft(base.template(), base.personal(), "Student who codes.", base.education(), base.skills(),
                base.projects(), base.experience(), base.certifications(), base.achievements());
        ResumeReviewer.Result r = ResumeReviewer.review(shortSummary);
        assertFalse(ok(r, "summary"));
        assertTrue(r.checks().stream().filter(c -> c.id().equals("summary")).findFirst().orElseThrow().message().contains("short"));
        ResumeDraft longSummary = new ResumeDraft(base.template(), base.personal(), "word ".repeat(90).trim(), base.education(), base.skills(),
                base.projects(), base.experience(), base.certifications(), base.achievements());
        assertFalse(ok(ResumeReviewer.review(longSummary), "summary"));
    }

    @Test
    void atLeastSixSkillsAreNeeded() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        ResumeDraft few = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(),
                List.of(new com.campushire.dto.ResumeBuilderDtos.SkillGroup("Languages", List.of("Java", "SQL"))), base.projects(),
                base.experience(), base.certifications(), base.achievements());
        assertFalse(ok(ResumeReviewer.review(few), "skills"));
    }

    @Test
    void atLeastTwoProjectsOrExperiencesAreNeeded() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        ResumeDraft one = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(), base.skills(),
                List.of(base.projects().get(0)), List.of(), base.certifications(), base.achievements());
        assertFalse(ok(ResumeReviewer.review(one), "experience"));
        ResumeDraft projectPlusJob = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(), base.skills(),
                List.of(base.projects().get(0)), base.experience(), base.certifications(), base.achievements());
        assertTrue(ok(ResumeReviewer.review(projectPlusJob), "experience"), "projects and experience are counted together");
    }

    @Test
    void bulletsMustStartWithActionVerbsAndAThirtyPercentShareNeedsNumbers() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        List<String> weak = List.of("Responsible for the backend", "Was part of a team", "Worked on the database", "Helped with testing");
        ResumeDraft d = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(), base.skills(),
                List.of(new ProjectEntry("P", "Java", "", weak), new ProjectEntry("Q", "Java", "", List.of("Built a thing"))),
                List.of(), base.certifications(), base.achievements());
        ResumeReviewer.Result r = ResumeReviewer.review(d);
        assertFalse(ok(r, "action_verbs"));
        assertFalse(ok(r, "numbers"));
        assertTrue(r.checks().stream().filter(c -> c.id().equals("action_verbs")).findFirst().orElseThrow().message().contains("20%"));
        assertTrue(r.score() < ResumeReviewer.review(base).score());
    }

    @Test
    void exactlyThirtyPercentNumbersPasses() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        List<String> ten = List.of("Built a", "Built b", "Built c", "Built d", "Built e", "Built f", "Built g", "Built 3 h", "Built 4 i", "Built 5 j");
        ResumeDraft d = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(), base.skills(),
                List.of(new ProjectEntry("P", "", "", ten.subList(0, 8)), new ProjectEntry("Q", "", "", ten.subList(8, 10))), List.of(),
                base.certifications(), base.achievements());
        // 10 bullets, 3 with digits
        assertTrue(ok(ResumeReviewer.review(d), "numbers"));
    }

    @Test
    void personalPronounsAreFlaggedAnywhereInTheSummaryOrBullets() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        ResumeDraft inSummary = new ResumeDraft(base.template(), base.personal(), "I am a student " + base.summary(), base.education(), base.skills(),
                base.projects(), base.experience(), base.certifications(), base.achievements());
        assertFalse(ok(ResumeReviewer.review(inSummary), "pronouns"));
        ResumeDraft inBullet = new ResumeDraft(base.template(), base.personal(), base.summary(), base.education(), base.skills(),
                List.of(new ProjectEntry("P", "", "", List.of("Built our team's tracker", "Built a second thing 5"))), base.experience(),
                base.certifications(), base.achievements());
        assertFalse(ok(ResumeReviewer.review(inBullet), "pronouns"));
        assertTrue(ResumeReviewer.hasPronoun("I built it"));
        assertTrue(ResumeReviewer.hasPronoun("It was my idea"));
        assertTrue(ResumeReviewer.hasPronoun("We shipped"));
        assertFalse(ResumeReviewer.hasPronoun("Implemented a pipeline"), "words that merely contain 'i' or 'me' are fine");
        assertFalse(ResumeReviewer.hasPronoun("Designed a messaging service"));
    }

    @Test
    void contactDetailsAreChecked() {
        ResumeDraft base = ResumeDraftSanitizer.strict(Drafts.strong("classic", "A"));
        ResumeDraft noContact = new ResumeDraft(base.template(),
                new com.campushire.dto.ResumeBuilderDtos.Personal("A", "", "", "", "", List.of()), base.summary(), base.education(),
                base.skills(), base.projects(), base.experience(), base.certifications(), base.achievements());
        ResumeReviewer.Result r = ResumeReviewer.review(noContact);
        assertFalse(ok(r, "email"));
        assertFalse(ok(r, "phone"));
    }

    @Test
    void actionVerbDetectionIgnoresLeadingMarksAndCase() {
        assertTrue(ResumeReviewer.startsWithActionVerb("- built a thing"));
        assertTrue(ResumeReviewer.startsWithActionVerb("  Optimised the query"));
        assertFalse(ResumeReviewer.startsWithActionVerb("Responsible for tests"));
        assertFalse(ResumeReviewer.startsWithActionVerb("123"));
        assertEquals("fine-tuned", ResumeReviewer.firstWord("Fine-tuned a model"));
    }

    @Test
    void theWeightsAddUpSoAPerfectDraftIsOneHundred() {
        ResumeReviewer.Result r = ResumeReviewer.review(ResumeDraftSanitizer.strict(Drafts.strong("classic", "Asha Rao")));
        assertEquals(100, r.score());
    }

    @Test
    void textWithoutContactLeavesOutPersonalDetails() {
        ResumeDraft d = ResumeDraftSanitizer.strict(Drafts.strong("classic", "Asha Rao"));
        String text = ResumeReviewer.textWithoutContact(d);
        assertFalse(text.contains("Asha Rao"));
        assertFalse(text.contains("asha@college.edu"));
        assertFalse(text.contains("9876543210"));
        assertFalse(text.contains("github.com/asha"));
        assertTrue(text.contains("Placement Tracker"));
        assertTrue(ResumeReviewer.fullText(d).contains("asha@college.edu"));
    }
}
