package com.campushire.resumebuilder;

import java.io.IOException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;

/**
 * A small text-flow helper over PDFBox: A4 pages, margins, wrapped text, hanging bullets, right-aligned dates and thin rules,
 * with automatic page breaks. Fonts are the standard 14 (WinAnsi), so every string is sanitised first: characters the font cannot
 * encode are replaced (accents are stripped, anything else becomes "?"), which keeps PDFBox from throwing on odd input.
 * Text stays real and selectable, in reading order, so recruiter tools and the text extractor read it back correctly.
 */
public final class PdfTextLayout implements AutoCloseable {

    public record Rgb(float r, float g, float b) {
        public static final Rgb BLACK = new Rgb(0, 0, 0);
    }

    public enum Align { LEFT, CENTER }

    private static final Map<String, Boolean> ENCODABLE = new ConcurrentHashMap<>();

    private final PDDocument doc;
    private final float margin;
    private final float pageWidth;
    private final float pageHeight;
    private PDPage page;
    private PDPageContentStream cs;
    private float y;

    public PdfTextLayout(PDDocument doc, float margin) throws IOException {
        this.doc = doc;
        this.margin = margin;
        this.pageWidth = PDRectangle.A4.getWidth();
        this.pageHeight = PDRectangle.A4.getHeight();
        newPage();
    }

    public float contentWidth() {
        return pageWidth - 2 * margin;
    }

    public int pageCount() {
        return doc.getNumberOfPages();
    }

    // ------------------------------------------------------------------ drawing

    public void space(float points) throws IOException {
        y -= points;
        if (y < margin) {
            newPage();
        }
    }

    /** Wrapped paragraph. {@code indent} shifts the left edge; CENTER centres every line inside the content box. */
    public void paragraph(String text, PDFont font, float size, float leading, float indent, Rgb color, Align align) throws IOException {
        for (String line : wrap(text, font, size, contentWidth() - indent)) {
            ensureSpace(size * leading);
            float width = width(line, font, size);
            float x = align == Align.CENTER ? margin + (contentWidth() - width) / 2 : margin + indent;
            drawText(line, font, size, x, color);
            y -= size * leading;
        }
    }

    /** A bold label followed by text that wraps under itself ("Languages: Java, Python, ..."). */
    public void labelled(String label, PDFont labelFont, String text, PDFont font, float size, float leading, Rgb color) throws IOException {
        String l = sanitize(label, labelFont);
        float labelWidth = width(l, labelFont, size) + (l.isEmpty() ? 0 : width(" ", font, size));
        List<String> lines = wrapFirst(text, font, size, contentWidth() - labelWidth, contentWidth());
        if (lines.isEmpty()) {
            lines = List.of("");
        }
        for (int i = 0; i < lines.size(); i++) {
            ensureSpace(size * leading);
            if (i == 0) {
                drawText(l, labelFont, size, margin, color);
                drawText(lines.get(0), font, size, margin + labelWidth, color);
            } else {
                drawText(lines.get(i), font, size, margin, color);
            }
            y -= size * leading;
        }
    }

    /** A hanging bullet: the glyph in the margin, the text wrapped to the right of it. */
    public void bullet(String text, String glyph, PDFont font, float size, float leading, float indent, Rgb color) throws IOException {
        String g = sanitize(glyph, font);
        float textIndent = indent + width(g, font, size) + 5;
        List<String> lines = wrap(text, font, size, contentWidth() - textIndent);
        for (int i = 0; i < lines.size(); i++) {
            ensureSpace(size * leading);
            if (i == 0) {
                drawText(g, font, size, margin + indent, color);
            }
            drawText(lines.get(i), font, size, margin + textIndent, color);
            y -= size * leading;
        }
    }

    /**
     * Left text (usually a bold title) with a right-aligned part (dates). When they do not fit on one line the right part is
     * appended in parentheses and the whole thing wraps normally.
     */
    public void leftRight(String left, PDFont leftFont, String right, PDFont rightFont, float size, float leading, Rgb color) throws IOException {
        String l = sanitize(left, leftFont);
        String r = sanitize(right, rightFont);
        if (r.isEmpty()) {
            paragraph(l, leftFont, size, leading, 0, color, Align.LEFT);
            return;
        }
        float gap = 12;
        if (width(l, leftFont, size) + gap + width(r, rightFont, size) > contentWidth()) {
            paragraph(l + " (" + r + ")", leftFont, size, leading, 0, color, Align.LEFT);
            return;
        }
        ensureSpace(size * leading);
        drawText(l, leftFont, size, margin, color);
        drawText(r, rightFont, size, pageWidth - margin - width(r, rightFont, size), color);
        y -= size * leading;
    }

    /** Horizontal line of the given width (points), starting at the left margin, drawn at the current position. */
    public void rule(float lineWidth, float thickness, Rgb color) throws IOException {
        ensureSpace(thickness + 1);
        cs.setStrokingColor(color.r(), color.g(), color.b());
        cs.setLineWidth(thickness);
        cs.moveTo(margin, y);
        cs.lineTo(margin + Math.min(lineWidth, contentWidth()), y);
        cs.stroke();
        y -= thickness;
    }

    /** Starts a new page if fewer than {@code height} points remain. */
    public void ensureSpace(float height) throws IOException {
        if (y - height < margin) {
            newPage();
        }
    }

    @Override
    public void close() throws IOException {
        if (cs != null) {
            cs.close();
            cs = null;
        }
    }

    // ------------------------------------------------------------------ internals

    private void newPage() throws IOException {
        if (cs != null) {
            cs.close();
        }
        page = new PDPage(PDRectangle.A4);
        doc.addPage(page);
        cs = new PDPageContentStream(doc, page);
        y = pageHeight - margin;
    }

    private void drawText(String text, PDFont font, float size, float x, Rgb color) throws IOException {
        if (text.isEmpty()) {
            return;
        }
        cs.beginText();
        cs.setFont(font, size);
        cs.setNonStrokingColor(color.r(), color.g(), color.b());
        cs.newLineAtOffset(x, y - size * 0.82f); // baseline sits a little below the top of the line box
        cs.showText(text);
        cs.endText();
    }

    static float width(String s, PDFont font, float size) {
        try {
            return font.getStringWidth(s) / 1000f * size;
        } catch (IOException | IllegalArgumentException e) {
            return s.length() * size * 0.5f;
        }
    }

    // ------------------------------------------------------------------ text helpers (static, unit-tested)

    /** Words wrapped to maxWidth points. Words longer than a line are split. Input is sanitised for the font first. */
    public static List<String> wrap(String text, PDFont font, float size, float maxWidth) {
        return wrapFirst(text, font, size, maxWidth, maxWidth);
    }

    /** Like {@link #wrap} but the first line may be narrower (a label sits in front of it). */
    static List<String> wrapFirst(String text, PDFont font, float size, float firstWidth, float maxWidth) {
        List<String> lines = new ArrayList<>();
        String clean = sanitize(text, font);
        if (clean.isEmpty()) {
            return lines;
        }
        StringBuilder line = new StringBuilder();
        float limit = Math.max(firstWidth, size * 4);
        for (String word : clean.split(" ")) {
            if (word.isEmpty()) {
                continue;
            }
            String candidate = line.length() == 0 ? word : line + " " + word;
            if (width(candidate, font, size) <= limit) {
                line = new StringBuilder(candidate);
                continue;
            }
            if (line.length() > 0) {
                lines.add(line.toString());
                line = new StringBuilder();
                limit = maxWidth;
            }
            // a single word wider than a line: cut it
            String rest = word;
            while (width(rest, font, size) > limit) {
                int cut = rest.length();
                while (cut > 1 && width(rest.substring(0, cut), font, size) > limit) {
                    cut--;
                }
                lines.add(rest.substring(0, cut));
                rest = rest.substring(cut);
                limit = maxWidth;
            }
            line = new StringBuilder(rest);
        }
        if (line.length() > 0) {
            lines.add(line.toString());
        }
        return lines;
    }

    /**
     * Makes a string safe for a WinAnsi standard font: tabs, newlines and other whitespace become one space, characters the font can
     * encode are kept, accented letters it cannot encode lose their accent, and anything else becomes "?".
     */
    public static String sanitize(String text, PDFont font) {
        if (text == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(text.length());
        text.codePoints().forEach(cp -> {
            if (Character.isWhitespace(cp) || Character.isSpaceChar(cp)) {
                sb.append(' ');
            } else if (Character.isISOControl(cp) || cp == 0x200B || cp == 0xFEFF) {
                // dropped
            } else if (canEncode(font, cp)) {
                sb.appendCodePoint(cp);
            } else {
                String base = Normalizer.normalize(new String(Character.toChars(cp)), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
                if (!base.isEmpty() && base.codePoints().allMatch(c -> canEncode(font, c))) {
                    sb.append(base);
                } else {
                    sb.append('?');
                }
            }
        });
        return sb.toString().replaceAll(" {2,}", " ").trim();
    }

    /** Whether the font can encode this code point (cached; the standard fonts never change). */
    public static boolean canEncode(PDFont font, int codePoint) {
        return ENCODABLE.computeIfAbsent(font.getName() + "/" + codePoint, k -> {
            try {
                font.encode(new String(Character.toChars(codePoint)));
                return true;
            } catch (IOException | IllegalArgumentException e) {
                return false;
            }
        });
    }
}
