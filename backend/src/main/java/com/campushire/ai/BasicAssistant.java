package com.campushire.ai;

import com.campushire.ai.AssistantKnowledge.Entry;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * BASIC mode: no network, no key. Scores the curated entries by keyword overlap with the student's last question and answers with
 * the best one; when nothing matches well it says so and lists what it can help with. Deterministic and side-effect free.
 */
@Component
public class BasicAssistant {

    /** Below this score nothing is considered a match. */
    static final int MIN_SCORE = 2;

    static final String FOOTER = "\n\n(Basic mode: this answer comes from CampusHire's built-in guide. "
            + "An administrator can enable full AI for detailed, personalised help.)";

    /** entryId is null for the greeting and the fallback. */
    public record Answer(String text, String entryId) {}

    private static final Pattern TOKEN = Pattern.compile("[a-z0-9+#]+");
    private static final Pattern PHRASE_WEIGHT = Pattern.compile("^(.*?)\\^(\\d+)$");

    private static final Set<String> STOP = Set.of(
            "a", "an", "the", "is", "are", "am", "was", "were", "be", "do", "does", "did", "i", "me", "my", "we", "you", "your",
            "how", "what", "whats", "why", "when", "where", "which", "who", "can", "could", "should", "would", "will", "shall",
            "to", "of", "in", "on", "at", "for", "and", "or", "with", "it", "its", "this", "that", "these", "those", "please", "pls",
            "tell", "explain", "give", "show", "about", "some", "any", "there", "here", "if", "so", "as", "by", "from", "need", "want",
            "like", "get", "us", "our");

    private static final Set<String> GREETINGS = Set.of(
            "hi", "hii", "hiii", "hello", "hey", "heya", "namaste", "yo", "greetings", "morning", "afternoon", "evening");
    private static final Set<String> THANKS = Set.of("thanks", "thank", "thankyou", "thx", "tysm", "ty");

    private record Compiled(Entry entry, List<Phrase> phrases) {}

    private record Phrase(Set<String> tokens, int weight) {}

    private final List<Compiled> compiled;

    public BasicAssistant() {
        this(AssistantKnowledge.ENTRIES);
    }

    BasicAssistant(List<Entry> entries) {
        this.compiled = entries.stream().map(BasicAssistant::compile).toList();
    }

    public int entryCount() {
        return compiled.size();
    }

    /** previousQuestion (the user turn before the last one) is only consulted when the last one alone matches nothing. */
    public Answer answer(String question, String previousQuestion, String page) {
        Set<String> tokens = tokens(question);
        Scored best = best(tokens, page);
        if (best == null && previousQuestion != null && tokens.size() <= 3) {
            Set<String> merged = new LinkedHashSet<>(tokens(previousQuestion));
            merged.addAll(tokens);
            best = best(merged, page);
        }
        if (best != null) {
            return new Answer(best.entry().answer().strip() + related(best.runnersUp()) + FOOTER, best.entry().id());
        }
        return new Answer(smallTalk(question, tokens) + FOOTER, null);
    }

    // ------------------------------------------------------------------ scoring

    private record Scored(Entry entry, int score, List<Entry> runnersUp) {}

    private Scored best(Set<String> tokens, String page) {
        if (tokens.isEmpty()) {
            return null;
        }
        List<int[]> scores = new ArrayList<>(); // {index, score}
        for (int i = 0; i < compiled.size(); i++) {
            Compiled c = compiled.get(i);
            int s = 0;
            for (Phrase p : c.phrases()) {
                if (tokens.containsAll(p.tokens())) {
                    s += p.weight();
                }
            }
            if (s > 0 && page != null && c.entry().pages().contains(page)) {
                s += 1;
            }
            if (s >= MIN_SCORE) {
                scores.add(new int[]{i, s});
            }
        }
        if (scores.isEmpty()) {
            return null;
        }
        // highest score first; the earlier entry wins a tie, so the result is deterministic
        scores.sort(Comparator.<int[]>comparingInt(a -> -a[1]).thenComparingInt(a -> a[0]));
        int top = scores.get(0)[1];
        List<Entry> runnersUp = scores.stream().skip(1).filter(a -> a[1] * 2 >= top).limit(2)
                .map(a -> compiled.get(a[0]).entry()).toList();
        return new Scored(compiled.get(scores.get(0)[0]).entry(), top, runnersUp);
    }

    private static String related(List<Entry> others) {
        if (others.isEmpty()) {
            return "";
        }
        return "\n\nRelated topics you can ask about: " + String.join(", ", others.stream().map(e -> "**" + e.title() + "**").toList()) + ".";
    }

    private String smallTalk(String question, Set<String> tokens) {
        boolean greeting = tokens.stream().anyMatch(GREETINGS::contains) && tokens.size() <= 4;
        boolean thanks = tokens.stream().anyMatch(THANKS::contains) && tokens.size() <= 4;
        if (thanks && !greeting) {
            return "You're welcome! Ask me anything else about CampusHire or placement preparation.";
        }
        String intro = greeting ? "Hello! I'm the CampusHire Assistant." : "I could not find a good answer to that in my built-in guide.";
        return intro + " " + capabilities();
    }

    /** What the basic guide can help with, grouped. */
    String capabilities() {
        List<String> portal = new ArrayList<>();
        List<String> prep = new ArrayList<>();
        boolean inPrep = false;
        for (Compiled c : compiled) {
            if (c.entry().id().equals("aptitude-shortcuts")) {
                inPrep = true;
            }
            (inPrep ? prep : portal).add(c.entry().title());
        }
        return "Here is what I can help with right now:\n\n"
                + "**Using CampusHire**\n" + bullets(portal) + "\n\n"
                + "**Placement preparation**\n" + bullets(prep) + "\n\n"
                + "Try asking one of these topics in a short question, for example \"How does the match score work?\".";
    }

    private static String bullets(List<String> items) {
        return String.join("\n", items.stream().map(s -> "- " + s).toList());
    }

    // ------------------------------------------------------------------ text helpers

    /** Lower-cased, stop-words removed, lightly stemmed. */
    static Set<String> tokens(String text) {
        Set<String> out = new LinkedHashSet<>();
        if (text == null) {
            return out;
        }
        Matcher m = TOKEN.matcher(text.toLowerCase(Locale.ROOT));
        while (m.find()) {
            String w = m.group();
            if (!STOP.contains(w)) {
                out.add(stem(w));
            }
        }
        return out;
    }

    /** Very small stemmer: plural and -ing/-ed endings. Used identically on questions and keywords, so only consistency matters. */
    static String stem(String w) {
        int n = w.length();
        if (n > 4 && w.endsWith("ies")) {
            return w.substring(0, n - 3) + "y";
        }
        if (n > 4 && w.endsWith("ied")) {
            return w.substring(0, n - 3) + "y";
        }
        if (n > 6 && w.endsWith("ing")) {
            return w.substring(0, n - 3);
        }
        if (n > 5 && w.endsWith("ed")) {
            return w.substring(0, n - 2);
        }
        if (n > 4 && w.endsWith("es") && "sxz".indexOf(w.charAt(n - 3)) >= 0) {
            return w.substring(0, n - 2);
        }
        if (n > 3 && w.endsWith("s") && !w.endsWith("ss")) {
            return w.substring(0, n - 1);
        }
        return w;
    }

    private static Compiled compile(Entry e) {
        List<Phrase> phrases = new ArrayList<>();
        for (String raw : e.keywords().split(",")) {
            String p = raw.strip();
            if (p.isEmpty()) {
                continue;
            }
            Integer explicit = null;
            Matcher wm = PHRASE_WEIGHT.matcher(p);
            if (wm.matches()) {
                p = wm.group(1).strip();
                explicit = Integer.parseInt(wm.group(2));
            }
            Set<String> toks = tokens(p);
            if (toks.isEmpty()) {
                continue;
            }
            phrases.add(new Phrase(toks, explicit != null ? explicit : toks.size()));
        }
        return new Compiled(e, phrases);
    }

    // ------------------------------------------------------------------ streaming support

    /** Splits text into pieces of roughly {@code target} characters, always on whitespace, so joining them gives the text back exactly. */
    public static List<String> chunks(String text, int target) {
        List<String> out = new ArrayList<>();
        int i = 0;
        int n = text.length();
        while (i < n) {
            int end = Math.min(n, i + Math.max(1, target));
            while (end < n && !Character.isWhitespace(text.charAt(end - 1))) {
                end++;
            }
            out.add(text.substring(i, end));
            i = end;
        }
        return out;
    }
}
