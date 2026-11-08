package com.campushire.mockinterview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.mockinterview.BasicRubric.Evaluation;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The AI reply is untrusted text: every shape of it is parsed defensively and anything doubtful is rejected. */
class AiFeedbackParserTest {

    private static final String PLAIN = "{\"score\": 7, \"strengths\": [\"Clear structure\"], \"improvements\": [\"Add a number\"], \"sampleAnswer\": \"A model answer.\"}";

    @Test
    void plainJsonIsParsed() {
        Evaluation e = AiFeedbackParser.parse(PLAIN);
        assertNotNull(e);
        assertEquals(7, e.score());
        assertEquals(List.of("Clear structure"), e.strengths());
        assertEquals(List.of("Add a number"), e.improvements());
        assertEquals("A model answer.", e.sampleAnswer());
    }

    @Test
    void fencedJsonAndSurroundingProseAreTolerated() {
        assertEquals(7, AiFeedbackParser.parse("```json\n" + PLAIN + "\n```").score());
        assertEquals(7, AiFeedbackParser.parse("```\n" + PLAIN + "\n```").score());
        assertEquals(7, AiFeedbackParser.parse("Sure! Here is my evaluation:\n" + PLAIN + "\nHope this helps {really}.").score());
    }

    @Test
    void bracesInsideStringsDoNotConfuseTheScanner() {
        String json = "{\"score\": 6, \"strengths\": [\"You wrote {x} well\"], \"improvements\": [\"Close the } carefully\"], \"sampleAnswer\": null}";
        Evaluation e = AiFeedbackParser.parse("Result: " + json + " done");
        assertEquals(6, e.score());
        assertEquals(List.of("You wrote {x} well"), e.strengths());
        assertNull(e.sampleAnswer());
    }

    @Test
    void aFirstBrokenObjectDoesNotHideALaterValidOne() {
        Evaluation e = AiFeedbackParser.parse("{not json at all} then " + PLAIN);
        assertNotNull(e);
        assertEquals(7, e.score());
    }

    @Test
    void scoresAreClampedRoundedAndAcceptedAsText() {
        assertEquals(10, AiFeedbackParser.parse(PLAIN.replace("7", "42")).score());
        assertEquals(0, AiFeedbackParser.parse(PLAIN.replace("\"score\": 7", "\"score\": -3")).score());
        assertEquals(8, AiFeedbackParser.parse(PLAIN.replace("\"score\": 7", "\"score\": 7.6")).score());
        assertEquals(8, AiFeedbackParser.parse(PLAIN.replace("\"score\": 7", "\"score\": \"8\"")).score());
        assertEquals(9, AiFeedbackParser.parse(PLAIN.replace("\"score\": 7", "\"score\": \"9/10\"")).score());
        assertEquals(5, AiFeedbackParser.parse(PLAIN.replace("\"score\": 7", "\"score\": \"5,4\"")).score());
    }

    @Test
    void listsAreCappedCleanedAndMayArriveAsOneString() {
        String json = "{\"score\": 5, \"strengths\": [\"<b>One</b>\", \"- Two\", \"1. Three\", \"Four\", \"One\"], "
                + "\"improvements\": \"- First tip\\n- Second tip\\n\\n- Third tip\\n- Fourth tip\"}";
        Evaluation e = AiFeedbackParser.parse(json);
        assertEquals(List.of("One", "Two", "Three"), e.strengths());
        assertEquals(List.of("First tip", "Second tip", "Third tip"), e.improvements());
    }

    @Test
    void longTextIsTruncatedAndTagsAndControlCharactersAreRemoved() {
        String longItem = "x".repeat(500);
        String json = "{\"score\": 5, \"strengths\": [\"" + longItem + "\"], \"improvements\": [\"Fine <script>alert(1)</script> tip\\u0007\"], "
                + "\"sampleAnswer\": \"" + "y".repeat(3000) + "\"}";
        Evaluation e = AiFeedbackParser.parse(json);
        assertEquals(AiFeedbackParser.MAX_ITEM_CHARS, e.strengths().get(0).length());
        assertFalse(e.improvements().get(0).contains("<"));
        assertFalse(e.improvements().get(0).contains("\u0007"));
        assertTrue(e.sampleAnswer().length() <= AiFeedbackParser.MAX_SAMPLE_CHARS);
    }

    @Test
    void sampleAnswerOfNullOrNothingIsNull() {
        assertNull(AiFeedbackParser.parse(PLAIN.replace("\"A model answer.\"", "\"null\"")).sampleAnswer());
        assertNull(AiFeedbackParser.parse(PLAIN.replace("\"A model answer.\"", "\"  \"")).sampleAnswer());
        assertNull(AiFeedbackParser.parse(PLAIN.replace("\"A model answer.\"", "42")).sampleAnswer());
        assertNull(AiFeedbackParser.parse(PLAIN.replace(", \"sampleAnswer\": \"A model answer.\"", "")).sampleAnswer());
    }

    @Test
    void garbageIsRejected() {
        for (String raw : new String[] {null, "", "   ", "I cannot help with that.", "{", "{}", "[1,2,3]", "{\"score\": \"great\", \"strengths\": [\"a\"]}",
                "{\"score\": 5}", "{\"score\": 5, \"strengths\": [], \"improvements\": []}", "{\"score\": null, \"strengths\": [\"a\"]}",
                "{\"score\": [5], \"strengths\": [\"a\"]}", "{\"scores\": 5, \"strengths\": [\"a\"]}", "{\"score\": 5, \"strengths\": [7, null, {}]}",
                "```json\n{\"score\": 5,\n```"}) {
            assertNull(AiFeedbackParser.parse(raw), String.valueOf(raw));
        }
    }
}
