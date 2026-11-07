package com.campushire.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.ai.AssistantKnowledge.Entry;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class BasicAssistantTest {

    private final BasicAssistant basic = new BasicAssistant();

    private String id(String question) {
        return basic.answer(question, null, null).entryId();
    }

    @Test
    void theKnowledgeBaseHasAboutThirtyWellFormedEntries() {
        assertTrue(basic.entryCount() >= 30, "expected ~30 curated entries, found " + basic.entryCount());
        Set<String> ids = new HashSet<>();
        for (Entry e : AssistantKnowledge.ENTRIES) {
            assertTrue(ids.add(e.id()), "duplicate id " + e.id());
            assertFalse(e.title().isBlank());
            assertFalse(e.keywords().isBlank());
            assertTrue(e.answer().length() > 120, e.id() + " answer is too short");
            assertTrue(e.answer().length() < 1800, e.id() + " answer is too long");
        }
    }

    @Test
    void everyEntryIsReachableByItsOwnFirstKeyword() {
        for (Entry e : AssistantKnowledge.ENTRIES) {
            String firstPhrase = e.keywords().split(",")[0].replaceAll("\\^\\d+$", "").trim();
            assertEquals(e.id(), id(firstPhrase), "'" + firstPhrase + "' should lead to " + e.id());
        }
    }

    @Test
    void portalQuestionsFindTheRightEntry() {
        assertEquals("apply", id("How do I apply for a job?"));
        assertEquals("match-score", id("What is the match score and how is it calculated?"));
        assertEquals("saved-jobs", id("how can I save a job for later"));
        assertEquals("exams", id("How does the exam timer work?"));
        assertEquals("exam-tab-switching", id("What happens if I switch tabs during the exam?"));
        assertEquals("video-interviews", id("My camera is not working in the video interview"));
        assertEquals("calendar-export", id("how do I add my interview to Google Calendar"));
        assertEquals("certificate-verification", id("How can someone verify my certificate?"));
        assertEquals("notifications-email", id("I want to stop job alert emails"));
        assertEquals("resume-upload-builder", id("should I upload a PDF or use the resume builder"));
        assertEquals("profile-completeness", id("why is my profile completion only 60%"));
        assertEquals("jobs-eligibility", id("Why am I not eligible for this job?"));
    }

    @Test
    void placementPreparationQuestionsFindTheRightEntry() {
        assertEquals("complexity", id("Explain time complexity of binary search"));
        assertEquals("star-method", id("What is the STAR method?"));
        assertEquals("introduce-yourself", id("How should I introduce myself in an interview?"));
        assertEquals("time-and-work", id("A can do a work in 12 days and B in 6 days: time and work shortcut"));
        assertEquals("percentages", id("percentage change tricks"));
        assertEquals("sql-basics", id("difference between inner join and left join"));
        assertEquals("oop", id("what are the pillars of OOP"));
        assertEquals("dbms", id("explain ACID properties"));
        assertEquals("os-basics", id("process vs thread"));
        assertEquals("networks", id("TCP vs UDP"));
        assertEquals("hr-interview", id("common HR interview questions"));
        assertEquals("aptitude-shortcuts", id("aptitude shortcuts for fast calculation"));
    }

    @Test
    void matchingIgnoresCaseAndPunctuation() {
        assertEquals("star-method", id("WHAT IS THE   star-method???"));
    }

    @Test
    void theAnswerAlwaysSaysItIsBasicMode() {
        assertTrue(basic.answer("How do I apply?", null, null).text().contains("Basic mode"));
        assertTrue(basic.answer("zzz qqq", null, null).text().contains("Basic mode"));
    }

    @Test
    void aTieOrNoMatchIsHandledSensibly() {
        BasicAssistant.Answer none = basic.answer("what is the capital of France", null, null);
        assertNull(none.entryId());
        assertTrue(none.text().contains("could not find"));
        assertTrue(none.text().contains("Using CampusHire"));
        assertTrue(none.text().contains("Placement preparation"));
        assertTrue(none.text().contains("STAR method"), "the fallback lists what it can help with");

        assertNull(basic.answer("", null, null).entryId());
        assertNull(basic.answer("???", null, null).entryId());
        assertNull(basic.answer(null, null, null).entryId());
    }

    @Test
    void greetingsAndThanksGetFriendlyReplies() {
        BasicAssistant.Answer hi = basic.answer("hi", null, null);
        assertNull(hi.entryId());
        assertTrue(hi.text().startsWith("Hello!"));
        assertTrue(basic.answer("thanks!", null, null).text().startsWith("You're welcome"));
    }

    @Test
    void aShortFollowUpUsesThePreviousQuestion() {
        // "and for the practice one?" alone matches "practice"; "tell me more" alone matches nothing
        assertNull(basic.answer("tell me more", null, null).entryId());
        assertEquals("match-score", basic.answer("tell me more", "How is the match score calculated?", null).entryId());
    }

    @Test
    void thePageHintNeverCreatesAMatchOnItsOwn() {
        assertNull(basic.answer("zzz", null, "jobs").entryId());
        assertNull(basic.answer("hello there friend", null, "resume").entryId());
    }

    @Test
    void relatedTopicsAreSuggestedWhenAnotherEntryAlsoScoresWell() {
        String text = basic.answer("exam timer and practice test", null, null).text();
        assertTrue(text.contains("Related topics"), text);
    }

    @Test
    void stemmingTreatsPluralsAndEndingsAlike() {
        assertEquals(BasicAssistant.stem("jobs"), BasicAssistant.stem("job"));
        assertEquals(BasicAssistant.stem("switching"), BasicAssistant.stem("switch"));
        assertEquals(BasicAssistant.stem("applied"), BasicAssistant.stem("apply"));
        assertEquals("string", BasicAssistant.stem("string"));
        assertEquals("process", BasicAssistant.stem("process"));
        assertEquals("process", BasicAssistant.stem("processes"));
    }

    @Test
    void chunksJoinBackToTheExactText() {
        String text = BasicAssistant.chunks("x", 10).get(0);
        assertEquals("x", text);
        String answer = basic.answer("what is the STAR method", null, null).text();
        List<String> chunks = BasicAssistant.chunks(answer, 48);
        assertTrue(chunks.size() > 3);
        assertEquals(answer, String.join("", chunks));
        for (String c : chunks) {
            assertFalse(c.isEmpty());
        }
        assertEquals(List.of(), BasicAssistant.chunks("", 10));
        assertNotNull(BasicAssistant.chunks("one two three", 1));
        assertEquals("one two three", String.join("", BasicAssistant.chunks("one two three", 1)));
    }
}
