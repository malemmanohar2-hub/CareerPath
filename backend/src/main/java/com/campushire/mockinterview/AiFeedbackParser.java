package com.campushire.mockinterview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns the model's reply into an {@link BasicRubric.Evaluation}, defensively: the JSON may be wrapped in a code fence or in prose,
 * numbers may arrive as text, lists as one string. Values are clamped and cleaned (tags and control characters removed, lengths
 * capped). Anything that cannot be trusted yields {@code null} so the caller falls back to the BASIC rubric.
 */
public final class AiFeedbackParser {

    private AiFeedbackParser() {}

    static final int MAX_ITEMS = 3;
    static final int MAX_ITEM_CHARS = 240;
    static final int MAX_SAMPLE_CHARS = 1200;

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Pattern TAGS = Pattern.compile("<[^>]{0,200}>");
    private static final Pattern CONTROL = Pattern.compile("[\\p{Cntrl}&&[^\\n\\t]]");
    private static final Pattern NUMBER = Pattern.compile("-?\\d+(?:[.,]\\d+)?");
    private static final Pattern BULLET = Pattern.compile("^\\s*(?:[-*\\u2022]|\\d+[.)])\\s+");

    /** The evaluation, or null when the reply is unusable. */
    public static BasicRubric.Evaluation parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        int from = 0;
        while (from < raw.length()) {
            int start = raw.indexOf('{', from);
            if (start < 0) {
                return null;
            }
            int end = matchingBrace(raw, start);
            if (end > start) {
                BasicRubric.Evaluation e = fromJson(raw.substring(start, end + 1));
                if (e != null) {
                    return e;
                }
            }
            from = start + 1;
        }
        return null;
    }

    private static BasicRubric.Evaluation fromJson(String json) {
        JsonNode node;
        try {
            node = MAPPER.readTree(json);
        } catch (Exception e) {
            return null;
        }
        if (node == null || !node.isObject() || !node.has("score")) {
            return null;
        }
        Integer score = score(node.get("score"));
        if (score == null) {
            return null;
        }
        List<String> strengths = items(node.get("strengths"));
        List<String> improvements = items(node.get("improvements"));
        if (strengths.isEmpty() && improvements.isEmpty()) {
            return null;
        }
        return new BasicRubric.Evaluation(score, strengths, improvements, sample(node.get("sampleAnswer")));
    }

    /** 0..10, rounded; accepts 7, 7.5, "7" and "7/10". Null when there is no number at all. */
    static Integer score(JsonNode n) {
        if (n == null || n.isNull()) {
            return null;
        }
        double v;
        if (n.isNumber()) {
            v = n.asDouble();
        } else if (n.isTextual()) {
            Matcher m = NUMBER.matcher(n.asText());
            if (!m.find()) {
                return null;
            }
            v = Double.parseDouble(m.group().replace(',', '.'));
        } else {
            return null;
        }
        if (Double.isNaN(v) || Double.isInfinite(v)) {
            return null;
        }
        return (int) Math.max(0, Math.min(10, Math.round(v)));
    }

    static List<String> items(JsonNode n) {
        List<String> out = new ArrayList<>();
        if (n == null || n.isNull()) {
            return out;
        }
        if (n.isArray()) {
            for (JsonNode item : n) {
                add(out, item.isTextual() ? item.asText() : null);
            }
        } else if (n.isTextual()) {
            for (String line : n.asText().split("\\R")) {
                add(out, line);
            }
        }
        return out;
    }

    private static void add(List<String> out, String raw) {
        if (raw == null || out.size() >= MAX_ITEMS) {
            return;
        }
        String s = clean(BULLET.matcher(raw).replaceFirst(""));
        if (s.length() > MAX_ITEM_CHARS) {
            s = s.substring(0, MAX_ITEM_CHARS - 1).trim() + "…";
        }
        if (!s.isEmpty() && !out.contains(s)) {
            out.add(s);
        }
    }

    static String sample(JsonNode n) {
        if (n == null || !n.isTextual()) {
            return null;
        }
        String s = clean(n.asText());
        if (s.isEmpty() || s.equalsIgnoreCase("null") || s.equalsIgnoreCase("none") || s.equalsIgnoreCase("n/a")) {
            return null;
        }
        return s.length() > MAX_SAMPLE_CHARS ? s.substring(0, MAX_SAMPLE_CHARS - 1).trim() + "…" : s;
    }

    /** Removes tags and control characters and collapses whitespace. The result is plain text (the page never renders it as HTML). */
    static String clean(String s) {
        String t = TAGS.matcher(s == null ? "" : s).replaceAll(" ");
        t = CONTROL.matcher(t).replaceAll(" ");
        return t.replaceAll("\\s+", " ").trim();
    }

    /** Index of the brace that closes the one at {@code start}, honouring strings and escapes; -1 when unbalanced. */
    static int matchingBrace(String s, int start) {
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = start; i < s.length(); i++) {
            char c = s.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                }
                continue;
            }
            if (c == '"') {
                inString = true;
            } else if (c == '{') {
                depth++;
            } else if (c == '}') {
                depth--;
                if (depth == 0) {
                    return i;
                }
            }
        }
        return -1;
    }
}
