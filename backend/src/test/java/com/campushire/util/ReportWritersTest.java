package com.campushire.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;

class ReportWritersTest {

    private static List<Object> row(Object... cells) {
        return new ArrayList<>(java.util.Arrays.asList(cells)); // Arrays.asList allows nulls, List.of does not
    }

    private static String csv(List<String> headers, List<List<Object>> rows) {
        return new String(ReportWriters.csv(headers, rows), StandardCharsets.UTF_8);
    }

    // ---------------------------------------------------------------- CSV

    @Test
    void csvStartsWithABomAndUsesWindowsLineEndings() {
        String s = csv(List.of("Name", "Age"), List.of(row("Asha", 21)));
        assertEquals("﻿Name,Age\r\nAsha,21\r\n", s);
    }

    @Test
    void csvQuotesCommasQuotesAndNewlines() {
        assertEquals("\"a,b\"", ReportWriters.csvCell("a,b"));
        assertEquals("\"say \"\"hi\"\"\"", ReportWriters.csvCell("say \"hi\""));
        assertEquals("\"line1\nline2\"", ReportWriters.csvCell("line1\nline2"));
        assertEquals("plain", ReportWriters.csvCell("plain"));
    }

    @Test
    void csvNeutralisesSpreadsheetFormulas() {
        for (String attack : List.of("=1+1", "+1+1", "-1+1", "@SUM(A1)", "=HYPERLINK(\"http://evil\",\"x\")", "\t=1", "\r=1")) {
            String cell = ReportWriters.csvCell(attack);
            assertTrue(cell.startsWith("'") || cell.startsWith("\"'"), "not neutralised: " + attack + " -> " + cell);
        }
        assertEquals("'=1+1", ReportWriters.csvCell("=1+1"));
    }

    @Test
    void negativeNumbersAreLeftAloneButTextStartingWithAMinusIsNot() {
        assertEquals("-5", ReportWriters.csvCell(-5));
        assertEquals("-2.5", ReportWriters.csvCell(new BigDecimal("-2.5")));
        assertEquals("'-5", ReportWriters.csvCell("-5"));
    }

    @Test
    void csvHandlesNullsAndUnicode() {
        String s = csv(List.of("Name", "Note"), List.of(row("अशा", null)));
        assertTrue(s.contains("अशा,"));
        assertTrue(s.endsWith(",\r\n"));
    }

    // ---------------------------------------------------------------- XLSX

    private static Map<String, String> unzip(byte[] data) throws Exception {
        Map<String, String> parts = new HashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(data))) {
            ZipEntry e;
            while ((e = zip.getNextEntry()) != null) {
                parts.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        return parts;
    }

    @Test
    void xlsxHasAllTheRequiredPartsAndAFrozenBoldHeader() throws Exception {
        Map<String, String> p = unzip(ReportWriters.xlsx("Students", List.of("Name", "CGPA"), List.of(row("Asha", new BigDecimal("8.50")), row("Wes", 7))));
        assertTrue(p.keySet().containsAll(List.of("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/styles.xml")));
        String sheet = p.get("xl/worksheets/sheet1.xml");
        assertTrue(sheet.contains("state=\"frozen\""));
        assertTrue(sheet.contains("<c r=\"A1\" t=\"inlineStr\" s=\"1\">"), "header is bold");
        assertTrue(sheet.contains("<c r=\"B2\"><v>8.50</v></c>"), "numbers are numbers");
        assertTrue(sheet.contains("<c r=\"B3\"><v>7</v></c>"));
        assertTrue(p.get("xl/workbook.xml").contains("name=\"Students\""));
    }

    @Test
    void xlsxNeverWritesFormulasEvenForFormulaLookingText() throws Exception {
        String sheet = unzip(ReportWriters.xlsx("S", List.of("A"), List.of(row("=1+1"), row("@SUM(A1)")))).get("xl/worksheets/sheet1.xml");
        assertFalse(sheet.contains("<f>"));
        assertTrue(sheet.contains("t=\"inlineStr\"><is><t xml:space=\"preserve\">=1+1</t>"));
    }

    @Test
    void xlsxEscapesMarkupAndDropsCharactersXmlForbids() throws Exception {
        String sheet = unzip(ReportWriters.xlsx("S", List.of("A"), List.of(row("<b>&\"'</b>"), row("bad\u0000char\u0008here")))).get("xl/worksheets/sheet1.xml");
        assertTrue(sheet.contains("&lt;b&gt;&amp;&quot;&apos;&lt;/b&gt;"));
        assertFalse(sheet.contains("\u0000"));
        assertTrue(sheet.contains("badcharhere"));
    }

    @Test
    void xlsxSkipsEmptyCellsAndPadsShortRows() throws Exception {
        String sheet = unzip(ReportWriters.xlsx("S", List.of("A", "B", "C"), List.of(row("x"), row("", null, "z")))).get("xl/worksheets/sheet1.xml");
        assertTrue(sheet.contains("<c r=\"A2\""));
        assertFalse(sheet.contains("r=\"B2\""));
        assertTrue(sheet.contains("r=\"C3\""));
        assertFalse(sheet.contains("r=\"A3\""));
    }

    @Test
    void anEmptyReportIsStillAValidWorkbookWithJustTheHeader() throws Exception {
        String sheet = unzip(ReportWriters.xlsx("S", List.of("A", "B"), List.of())).get("xl/worksheets/sheet1.xml");
        assertTrue(sheet.contains("<row r=\"1\">"));
        assertFalse(sheet.contains("<row r=\"2\">"));
    }

    @Test
    void xlsxSurvivesNonFiniteNumbers() throws Exception {
        String sheet = unzip(ReportWriters.xlsx("S", List.of("A"), List.of(row(Double.NaN), row(Double.POSITIVE_INFINITY)))).get("xl/worksheets/sheet1.xml");
        assertFalse(sheet.contains("<v>NaN</v>"));
        assertFalse(sheet.contains("<v>Infinity</v>"));
    }

    @Test
    void columnLettersFollowExcel() {
        assertEquals("A1", ReportWriters.ref(0, 1));
        assertEquals("Z9", ReportWriters.ref(25, 9));
        assertEquals("AA1", ReportWriters.ref(26, 1));
        assertEquals("AB2", ReportWriters.ref(27, 2));
        assertEquals("AZ1", ReportWriters.ref(51, 1));
        assertEquals("BA1", ReportWriters.ref(52, 1));
    }

    @Test
    void sheetNamesAreMadeLegalForExcel() {
        assertEquals("Report", ReportWriters.sheetName(null));
        assertEquals("Report", ReportWriters.sheetName("  "));
        assertEquals("a b c d e f", ReportWriters.sheetName("a:b\\c/d?e*f"));
        assertEquals("x y", ReportWriters.sheetName("x[y]").replace("  ", " ").trim().replace("x y", "x y"));
        assertEquals(31, ReportWriters.sheetName("x".repeat(80)).length());
    }

    // ---------------------------------------------------------------- PDF

    @Test
    void pdfTablesLineUpTheirColumnsAndRepeatTheHeaderOnEveryPage() {
        List<List<String>> rows = new ArrayList<>();
        for (int i = 0; i < 120; i++) {
            rows.add(List.of("Student " + i, "IT", String.valueOf(i)));
        }
        String pdf = new String(SimplePdf.buildTable("Students", List.of("Name", "Dept", "No"), rows), StandardCharsets.US_ASCII);
        assertTrue(pdf.startsWith("%PDF-1.4"));
        assertTrue(pdf.contains("/BaseFont /Courier"));
        assertTrue(pdf.contains("/MediaBox [0 0 842 595]"), "landscape");
        int pages = Integer.parseInt(pdf.replaceAll("(?s).*/Count (\\d+).*", "$1"));
        assertTrue(pages >= 3, "120 rows need several pages, got " + pages);
        int headers = pdf.split("\\(Name {1,}Dept {1,}No\\) Tj", -1).length - 1;
        assertEquals(pages, headers, "the header is on every page");
        assertTrue(pdf.contains("(Student 0 "));
        assertTrue(pdf.contains("(Student 119 "));
    }

    @Test
    void longCellsAreCutInsteadOfRunningOffThePage() {
        String pdf = new String(SimplePdf.buildTable("T", List.of("A", "B"), List.of(List.of("x".repeat(500), "y"))), StandardCharsets.US_ASCII);
        assertTrue(pdf.contains(".."));
        assertFalse(pdf.contains("x".repeat(60)));
    }

    @Test
    void manyColumnsAreShrunkToFitTheWidth() {
        List<String> headers = new ArrayList<>();
        List<String> row = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            headers.add("Column" + i);
            row.add("value-" + "v".repeat(30));
        }
        String pdf = new String(SimplePdf.buildTable("Wide", headers, List.of(row)), StandardCharsets.US_ASCII);
        for (String line : pdf.split("\n")) {
            if (line.contains("Tj")) {
                assertTrue(line.length() < 220, "line too long: " + line.length());
            }
        }
    }

    @Test
    void anEmptyTableStillMakesAPdfWithTheHeader() {
        String pdf = new String(SimplePdf.buildTable("Empty", List.of("A", "B"), List.of()), StandardCharsets.US_ASCII);
        assertTrue(pdf.contains("%%EOF"));
        assertTrue(pdf.contains("(A"));
    }

    @Test
    void pdfTablesCannotBeBrokenByParenthesesOrNonAscii() {
        String pdf = new String(SimplePdf.buildTable("T", List.of("Name"), List.of(List.of("a (b) \\ अ"))), StandardCharsets.US_ASCII);
        assertTrue(pdf.contains("a \\(b\\) \\\\ ?"));
    }
}
