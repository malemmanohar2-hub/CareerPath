package com.campushire.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class SimplePdfTest {

    private static String text(byte[] pdf) {
        return new String(pdf, StandardCharsets.US_ASCII);
    }

    @Test
    void producesAStructurallyValidPdf() {
        String s = text(SimplePdf.build("Offer summary", List.of("Company: Acme", "Package: 8 LPA")));
        assertTrue(s.startsWith("%PDF-1.4"));
        assertTrue(s.trim().endsWith("%%EOF"));
        assertTrue(s.contains("/Type /Catalog"));
        assertTrue(s.contains("(Offer summary) Tj"));
        assertTrue(s.contains("(Company: Acme) Tj"));
        assertTrue(s.contains("startxref"));
    }

    @Test
    void theCrossReferenceTablePointsAtTheRealObjects() {
        byte[] pdf = SimplePdf.build("T", List.of("a", "b"));
        String s = text(pdf);
        int xref = Integer.parseInt(s.substring(s.indexOf("startxref") + "startxref".length()).trim().split("\\s+")[0]);
        assertTrue(s.substring(xref).startsWith("xref"));
        String[] entries = s.substring(xref).split("\n");
        // entry 1 is "0000000000 65535 f", the rest are objects in order
        int firstObjectOffset = Integer.parseInt(entries[3].substring(0, 10));
        assertTrue(s.substring(firstObjectOffset).startsWith("1 0 obj"));
    }

    @Test
    void escapesParenthesesAndBackslashesSoTextCannotBreakTheContentStream() {
        String s = text(SimplePdf.build("T", List.of("a (b) c \\ d")));
        assertTrue(s.contains("(a \\(b\\) c \\\\ d) Tj"));
    }

    @Test
    void replacesNonAsciiCharactersWithAQuestionMark() {
        String s = text(SimplePdf.build("Pay", List.of("Package: ₹8 LPA é")));
        assertTrue(s.contains("(Package: ?8 LPA ?) Tj"));
    }

    @Test
    void wrapsLongLinesAtWordBoundaries() {
        List<String> out = new ArrayList<>();
        SimplePdf.wrap("word ".repeat(60).trim(), out);
        assertTrue(out.size() > 1);
        out.forEach(l -> assertTrue(l.length() <= 92, "line too long: " + l.length()));
        assertEquals(60, String.join(" ", out).split(" ").length); // nothing lost
    }

    @Test
    void cutsASingleHugeWordInsteadOfRunningOffThePage() {
        List<String> out = new ArrayList<>();
        SimplePdf.wrap("x".repeat(300), out);
        out.forEach(l -> assertTrue(l.length() <= 92));
        assertEquals(300, String.join("", out).length());
    }

    @Test
    void keepsShortLinesAndBlankLinesAsTheyAre() {
        List<String> out = new ArrayList<>();
        SimplePdf.wrap("", out);
        SimplePdf.wrap("short", out);
        assertEquals(List.of("", "short"), out);
    }

    @Test
    void startsANewPageWhenTheTextIsLong() {
        List<String> lines = Collections.nCopies(100, "line");
        String s = text(SimplePdf.build("Long", lines));
        assertTrue(s.contains("/Count 3"), "100 lines should need three pages");
        assertFalse(s.contains("/Count 1"));
    }

    @Test
    void anEmptyDocumentStillHasOnePage() {
        String s = text(SimplePdf.build("Empty", List.of()));
        assertTrue(s.contains("/Count 1"));
    }

    @Test
    void toleratesNullLines() {
        List<String> lines = new ArrayList<>();
        lines.add(null);
        lines.add("ok");
        assertTrue(text(SimplePdf.build("T", lines)).contains("(ok) Tj"));
    }
}
