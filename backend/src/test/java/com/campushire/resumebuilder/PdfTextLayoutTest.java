package com.campushire.resumebuilder;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class PdfTextLayoutTest {

    private final PDFont font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

    @Test
    void wrapsToTheWidthAndKeepsEveryWord() throws Exception {
        String text = "Built a placement tracking application used by two hundred students and recruiters across several departments";
        List<String> lines = PdfTextLayout.wrap(text, font, 10, 150);
        assertTrue(lines.size() > 2);
        for (String line : lines) {
            assertTrue(PdfTextLayout.width(line, font, 10) <= 150.01f, "line too wide: " + line);
        }
        assertEquals(text, String.join(" ", lines));
    }

    @Test
    void aWordWiderThanTheLineIsSplit() {
        String word = "Supercalifragilisticexpialidocious".repeat(3);
        List<String> lines = PdfTextLayout.wrap(word, font, 10, 100);
        assertTrue(lines.size() > 1);
        assertEquals(word, String.join("", lines));
        for (String line : lines) {
            assertTrue(PdfTextLayout.width(line, font, 10) <= 100.01f);
        }
    }

    @Test
    void emptyAndBlankTextWrapToNothing() {
        assertEquals(List.of(), PdfTextLayout.wrap("", font, 10, 100));
        assertEquals(List.of(), PdfTextLayout.wrap("   \t\n ", font, 10, 100));
        assertEquals(List.of(), PdfTextLayout.wrap(null, font, 10, 100));
    }

    @Test
    void sanitiseKeepsEncodableCharactersAndReplacesTheRest() {
        assertEquals("Café résumé", PdfTextLayout.sanitize("Café résumé", font)); // WinAnsi has these
        assertEquals("• bullet", PdfTextLayout.sanitize("• bullet", font));
        assertEquals("a b c", PdfTextLayout.sanitize("a\tb\nc", font));
        assertEquals("ab", PdfTextLayout.sanitize("a\u0007​b", font));
        assertEquals("Ola", PdfTextLayout.sanitize("Olā", font).replace("ā", "a"));
        String devanagari = PdfTextLayout.sanitize("नमस्ते hello", font);
        assertTrue(devanagari.endsWith("hello"));
        assertFalse(devanagari.codePoints().anyMatch(cp -> cp > 0x2022), devanagari);
        assertEquals("?", PdfTextLayout.sanitize("😀", font)); // an emoji
        assertEquals("", PdfTextLayout.sanitize(null, font));
    }

    @Test
    void accentedLettersTheFontCannotEncodeLoseTheirAccent() {
        assertEquals("a", PdfTextLayout.sanitize("ā", font)); // a with macron is not in WinAnsi
    }

    @Test
    void layoutNeverThrowsOnOddInputAndSpillsOntoNewPages() throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            try (PdfTextLayout t = new PdfTextLayout(doc, 48)) {
                for (int i = 0; i < 120; i++) {
                    int n = i;
                    assertDoesNotThrow(() -> t.bullet("Item " + n + " नम 😀 with some wrapped words that run on and on to fill the line", "•",
                            font, 10, 1.25f, 8, PdfTextLayout.Rgb.BLACK));
                }
                assertTrue(t.pageCount() >= 2);
            }
            doc.save(out);
            try (PDDocument back = Loader.loadPDF(out.toByteArray())) {
                assertTrue(back.getNumberOfPages() >= 2);
                String text = new PDFTextStripper().getText(back);
                assertTrue(text.contains("Item 0"));
                assertTrue(text.contains("Item 119"));
            }
        }
    }

    @Test
    void leftRightFallsBackWhenBothPartsDoNotFit() throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            try (PdfTextLayout t = new PdfTextLayout(doc, 48)) {
                t.leftRight("Software Engineering Intern", font, "Jun 2025 - Aug 2025", font, 10, 1.2f, PdfTextLayout.Rgb.BLACK);
                t.leftRight("X".repeat(90) + " Corporation International", font, "Jun 2025 - Aug 2025", font, 10, 1.2f, PdfTextLayout.Rgb.BLACK);
            }
            doc.save(out);
            try (PDDocument back = Loader.loadPDF(out.toByteArray())) {
                String text = new PDFTextStripper().getText(back);
                assertTrue(text.contains("Software Engineering Intern"));
                assertTrue(text.contains("Jun 2025 - Aug 2025"));
            }
        }
    }
}
