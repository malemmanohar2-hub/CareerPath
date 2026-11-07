package com.campushire.util;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * A tiny, dependency-free writer for simple text PDFs. Text is limited to printable ASCII; anything else prints as "?".
 * {@link #build} makes a portrait A4 text document (Helvetica, long lines wrapped); {@link #buildTable} makes a landscape
 * table in a fixed-width font so the columns line up. Meant for short summaries and reports, not for typesetting.
 */
public final class SimplePdf {

    private static final int WRAP_AT = 92;
    private static final int LINES_PER_PAGE = 42;

    private SimplePdf() {}

    /** Portrait text document with a heading. */
    public static byte[] build(String title, List<String> lines) {
        List<String> wrapped = new ArrayList<>();
        for (String line : lines) {
            wrap(line == null ? "" : line, wrapped);
        }
        return render(title, null, wrapped, "Helvetica", 11, 20, 595, 842, 17, LINES_PER_PAGE, 50);
    }

    /**
     * Landscape table. Every column is as wide as its longest cell up to a limit, and the whole row is shrunk to fit the page,
     * so very long text is cut with ".." rather than running off the edge. The header repeats on every page.
     */
    public static byte[] buildTable(String title, List<String> headers, List<List<String>> rows) {
        final int charsPerLine = 150;
        int cols = headers.size();
        int[] widths = new int[cols];
        for (int c = 0; c < cols; c++) {
            widths[c] = Math.min(Math.max(headers.get(c).length(), 3), 40);
        }
        for (List<String> row : rows) {
            for (int c = 0; c < cols && c < row.size(); c++) {
                String cell = row.get(c) == null ? "" : row.get(c);
                widths[c] = Math.max(widths[c], Math.min(cell.length(), 40));
            }
        }
        // shrink the widest columns until the row fits, leaving two spaces between columns
        while (sum(widths) + 2 * (cols - 1) > charsPerLine) {
            int widest = 0;
            for (int c = 1; c < cols; c++) {
                if (widths[c] > widths[widest]) {
                    widest = c;
                }
            }
            if (widths[widest] <= 6) {
                break;
            }
            widths[widest]--;
        }
        String header = row(headers, widths);
        String rule = "-".repeat(Math.min(header.length(), charsPerLine));
        List<String> body = new ArrayList<>();
        for (List<String> r : rows) {
            body.add(row(r, widths));
        }
        return render(title, List.of(header, rule), body, "Courier", 8, 16, 842, 595, 11, 44, 40);
    }

    private static int sum(int[] a) {
        int s = 0;
        for (int v : a) {
            s += v;
        }
        return s;
    }

    private static String row(List<String> cells, int[] widths) {
        StringBuilder sb = new StringBuilder();
        for (int c = 0; c < widths.length; c++) {
            String cell = c < cells.size() && cells.get(c) != null ? cells.get(c).replace('\n', ' ').replace('\r', ' ') : "";
            if (cell.length() > widths[c]) {
                cell = widths[c] > 2 ? cell.substring(0, widths[c] - 2) + ".." : cell.substring(0, widths[c]);
            }
            sb.append(cell);
            if (c < widths.length - 1) {
                sb.append(" ".repeat(widths[c] - cell.length() + 2));
            }
        }
        return sb.toString();
    }

    /**
     * @param repeat lines shown at the top of every page after the title (the table header); null for none
     * @param body   lines flowed onto as many pages as needed
     */
    private static byte[] render(String title, List<String> repeat, List<String> body, String font, int size, int titleSize,
                                 int width, int height, int lineGap, int perPage, int margin) {
        int repeatLines = repeat == null ? 0 : repeat.size();
        int room = Math.max(perPage - repeatLines, 1);
        List<List<String>> pages = new ArrayList<>();
        for (int i = 0; i < Math.max(body.size(), 1); i += room) {
            pages.add(body.subList(i, Math.min(i + room, body.size())));
        }

        // objects: 1 catalog, 2 pages, 3 font, then (page, content) pairs
        List<String> objects = new ArrayList<>();
        objects.add("<< /Type /Catalog /Pages 2 0 R >>");
        StringBuilder kids = new StringBuilder();
        for (int p = 0; p < pages.size(); p++) {
            kids.append(4 + p * 2).append(" 0 R ");
        }
        objects.add("<< /Type /Pages /Kids [" + kids.toString().trim() + "] /Count " + pages.size() + " >>");
        objects.add("<< /Type /Font /Subtype /Type1 /BaseFont /" + font + " >>");
        for (int p = 0; p < pages.size(); p++) {
            StringBuilder content = new StringBuilder();
            int y = height - margin;
            if (p == 0) {
                content.append("BT /F1 ").append(titleSize).append(" Tf ").append(margin).append(' ').append(y).append(" Td (").append(esc(title)).append(") Tj ET\n");
                y -= titleSize + 14;
            }
            if (repeat != null) {
                for (String line : repeat) {
                    content.append("BT /F1 ").append(size).append(" Tf ").append(margin).append(' ').append(y).append(" Td (").append(esc(line)).append(") Tj ET\n");
                    y -= lineGap;
                }
            }
            for (String line : pages.get(p)) {
                content.append("BT /F1 ").append(size).append(" Tf ").append(margin).append(' ').append(y).append(" Td (").append(esc(line)).append(") Tj ET\n");
                y -= lineGap;
            }
            int length = content.toString().getBytes(StandardCharsets.US_ASCII).length;
            objects.add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Contents " + (5 + p * 2) + " 0 R /Resources << /Font << /F1 3 0 R >> >> >>");
            objects.add("<< /Length " + length + " >>\nstream\n" + content + "endstream");
        }

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Integer> offsets = new ArrayList<>();
        write(out, "%PDF-1.4\n");
        for (int i = 0; i < objects.size(); i++) {
            offsets.add(out.size());
            write(out, (i + 1) + " 0 obj\n" + objects.get(i) + "\nendobj\n");
        }
        int xref = out.size();
        write(out, "xref\n0 " + (objects.size() + 1) + "\n0000000000 65535 f \n");
        for (int off : offsets) {
            write(out, String.format("%010d 00000 n \n", off));
        }
        write(out, "trailer\n<< /Size " + (objects.size() + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
        return out.toByteArray();
    }

    /** Breaks a line at spaces so that none is longer than the page allows (a single huge word is cut). */
    static void wrap(String line, List<String> out) {
        if (line.length() <= WRAP_AT) {
            out.add(line);
            return;
        }
        StringBuilder current = new StringBuilder();
        for (String word : line.split(" ")) {
            while (word.length() > WRAP_AT) {
                if (current.length() > 0) {
                    out.add(current.toString());
                    current.setLength(0);
                }
                out.add(word.substring(0, WRAP_AT));
                word = word.substring(WRAP_AT);
            }
            if (current.length() + word.length() + (current.length() > 0 ? 1 : 0) > WRAP_AT) {
                out.add(current.toString());
                current.setLength(0);
            }
            if (current.length() > 0) {
                current.append(' ');
            }
            current.append(word);
        }
        if (current.length() > 0) {
            out.add(current.toString());
        }
    }

    private static void write(ByteArrayOutputStream out, String s) {
        out.writeBytes(s.getBytes(StandardCharsets.US_ASCII));
    }

    static String esc(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c == '\\' || c == '(' || c == ')') {
                b.append('\\').append(c);
            } else {
                b.append(c >= 32 && c < 127 ? c : '?');
            }
        }
        return b.toString();
    }
}
