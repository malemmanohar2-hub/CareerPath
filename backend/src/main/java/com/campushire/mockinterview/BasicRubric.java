package com.campushire.mockinterview;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The BASIC mode coach: a deterministic, explainable rubric that scores an answer 0 to 10 with no network and no model.
 *
 * <p>Every answer is scored on a few components whose weights add up to 10 and differ by kind of question:
 * <pre>
 *                 length  relevance  structure  specifics  ownership  clarity  domain terms
 *   HR             2.0      1.5        3.0        2.0        0.5       1.0       -
 *   BEHAVIORAL     1.5      1.0        3.5 (STAR) 1.5        1.5       1.0       -
 *   TECHNICAL      1.5      0.5        2.0        0.5        -         1.0      4.5
 * </pre>
 * Length rewards 40 to 180 words; relevance is the overlap with the words of the question; structure looks for STAR cues
 * (behavioural), an example / a reason / a forward look (HR) or a definition / an example / a trade-off (technical); specifics are
 * numbers and named things; ownership is "I" versus only "we"; clarity penalises hedging and filler words; domain terms are the
 * vocabulary the bank lists for a technical question. Very short answers and technical answers without the topic's vocabulary are
 * capped, and non-answers ("I don't know", repeated characters, a copy of the question) score 0 or 1.
 *
 * <p>The feedback never quotes the student's text: it only names the question's own key terms and counts.
 */
public final class BasicRubric {

    private BasicRubric() {}

    /** What the coach says about one answer. {@code sampleAnswer} is a model-answer outline for technical questions, else null. */
    public record Evaluation(int score, List<String> strengths, List<String> improvements, String sampleAnswer) {}

    public enum NonAnswer { NONE, DONT_KNOW, GIBBERISH, COPY }

    static final int GOOD_MIN_WORDS = 40;
    static final int GOOD_MAX_WORDS = 180;
    private static final int MAX_FEEDBACK_ITEMS = 3;
    private static final int MAX_STRENGTHS = 4;

    // ------------------------------------------------------------------ vocabulary

    private static final Set<String> STOP = Set.copyOf(List.of("a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "about", "is", "are",
            "was", "were", "be", "been", "do", "does", "did", "you", "your", "yours", "me", "my", "we", "our", "us", "it", "its", "this", "that",
            "these", "those", "what", "which", "who", "how", "why", "when", "where", "would", "could", "should", "can", "will", "have", "has",
            "had", "from", "at", "by", "as", "if", "than", "then", "so", "not", "any", "some", "tell", "describe", "explain", "give", "example",
            "examples", "time", "us", "them", "they", "their", "there", "one", "other", "between", "difference", "differences", "work", "role",
            "thing", "things", "way", "like", "also", "very", "much", "more", "most", "into", "out", "up", "down", "over", "under", "need",
            "something", "someone", "whether", "ever", "had", "make", "made"));

    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}][\\p{L}\\p{N}'+#./%-]*");
    private static final Pattern DONT_KNOW = Pattern.compile(
            "\\b(i\\s*(do\\s*not|don't|dont|didn't|did not|cannot|can't|cant)\\s*(really\\s*)?(know|remember|recall|answer|have)|idk|no\\s*idea|no\\s*clue|"
                    + "not\\s*sure|dunno|i\\s*forgot|forgot|no\\s*comment|cant\\s*say|can't\\s*say)\\b");
    /** Single words that are a non-answer only when they are (nearly) the whole answer. */
    private static final Pattern DONT_KNOW_WORD = Pattern.compile("\\b(pass|skip|nothing|n/?a|nil|none|no)\\b");
    private static final Pattern REPEATED_CHAR = Pattern.compile("(\\p{L})\\1{3,}");
    private static final Pattern KEYBOARD_MASH = Pattern.compile("asdf|qwer|zxcv|hjkl|sdfg|dfgh|jkl;|uiop|wert|xcvb|lorem|ipsum");
    private static final Pattern VOWEL = Pattern.compile("[aeiouy]");

    private static final Pattern FILLER = Pattern.compile(
            "\\b(um+|uh+|uhm|er|erm|basically|actually|you know|kind of|sort of|maybe|i think|i guess|i feel like|probably|just|stuff|"
                    + "whatever|literally|honestly|so yeah|or something|and all|and so on|etc)\\b");

    // STAR cues (behavioural)
    private static final Pattern SITUATION = Pattern.compile(
            "\\b(when|during|while|last (year|semester|month|summer)|once|one day|there was|i was|we were|in my|in our|at (college|university|my)|"
                    + "internship|project|semester|hackathon|final year|third year|second year|first year|back then|at that time|club|fest)\\b");
    private static final Pattern TASK = Pattern.compile(
            "\\b(my (task|role|goal|responsibility|job|part)|i (was|were) (responsible|asked|assigned|tasked|supposed|expected)|needed to|had to|"
                    + "have to|objective|the goal|goal was|challenge|aim was|target|deadline|responsible for|assigned|was asked)\\b");
    private static final Set<String> ACTION_VERBS = Set.copyOf(List.of("built", "created", "made", "wrote", "developed", "implemented", "organised",
            "organized", "led", "planned", "talked", "spoke", "asked", "suggested", "proposed", "divided", "split", "designed", "fixed", "tested",
            "learned", "learnt", "researched", "took", "coordinated", "analysed", "analyzed", "reviewed", "called", "met", "prepared",
            "presented", "volunteered", "offered", "shared", "explained", "taught", "helped", "checked", "tried", "chose", "prioritised",
            "prioritized", "scheduled", "practised", "practiced", "focused", "decided", "started", "handled", "managed", "arranged",
            "contacted", "discussed", "debugged", "refactored", "automated", "documented", "reached", "negotiated", "convinced", "listened",
            "apologised", "apologized", "stayed", "worked", "collaborated", "delegated", "simplified", "tracked", "created", "set", "joined",
            "improved", "wrote", "drafted", "mentored", "resolved", "identified", "compared", "broke", "booked", "reorganised", "reorganized"));
    private static final Pattern RESULT = Pattern.compile(
            "\\b(result|resulted|as a result|outcome|achieved|improved|reduced|increased|saved|delivered|completed|finished|succeeded|"
                    + "success|successful|won|received|selected|ranked|finally|in the end|ended up|learned that|learnt that|which led|led to|"
                    + "because of this|feedback|appreciated|appreciation|cut down|on time|got)\\b|\\d+\\s*%");

    // HR cues
    private static final Pattern HR_EXAMPLE = Pattern.compile(
            "\\b(for example|for instance|such as|e\\.g|when i|during my|in my (project|internship|college|final|third|second|first)|"
                    + "i (built|made|created|led|worked|developed|learned|completed|won|organised|organized|volunteered))\\b");
    private static final Pattern HR_REASON = Pattern.compile(
            "\\b(because|since|so that|therefore|that is why|that's why|which is why|this helped|this is why|due to)\\b");
    private static final Pattern HR_FUTURE = Pattern.compile(
            "\\b(want to|would like to|goal|plan to|aim to|looking forward|excited|interested in|eager|hope to|grow|contribute)\\b");
    private static final Pattern HR_FIT = Pattern.compile("\\b(skills?|strengths?|experience|team|role|company|position|opportunit\\w*|organi[sz]ation)\\b");

    // technical cues
    private static final Pattern TECH_DEFINITION = Pattern.compile(
            "\\b(is a|is an|are a|are the|means|refers to|is used|are used|used to|defined as|is the|stands for|is when|is called|consists of)\\b");
    private static final Pattern TECH_EXAMPLE = Pattern.compile(
            "\\b(for example|for instance|e\\.g|such as|example|consider|suppose|imagine|say you)\\b|[{}();=<>\\[\\]]|\\bo\\(");
    private static final Pattern TECH_CONTRAST = Pattern.compile(
            "\\b(whereas|while|however|but|unlike|difference|compared|advantage|disadvantage|trade-?off|because|so that|therefore|"
                    + "time complexity|space complexity|worst case|use when|better|faster|slower|instead|only|cannot|must)\\b");

    private static final Pattern NUMBER_WORD = Pattern.compile(
            "\\b(two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|hundreds|thousand|thousands|lakh|lakhs|double|doubled|triple|tripled|half|twice)\\b");
    private static final Pattern FIRST_PERSON = Pattern.compile("\\b(i|i'm|i've|i'd|i'll|my|me|myself)\\b");
    private static final Pattern GROUP_PERSON = Pattern.compile("\\b(we|we're|we've|we'd|we'll|our|us|ourselves)\\b");

    // ------------------------------------------------------------------ entry points

    public static Evaluation evaluate(InterviewQuestion q, String answer) {
        String text = normalise(answer);
        NonAnswer na = nonAnswer(q, text);
        if (na != NonAnswer.NONE) {
            return nonAnswerEvaluation(q, na);
        }
        return new Analysis(q, answer, text).run();
    }

    /** True when the text is a non-answer: "I don't know", repeated characters or key mashing, or a copy of the question. */
    public static NonAnswer nonAnswer(InterviewQuestion q, String answer) {
        String text = normalise(answer);
        List<String> words = words(text);
        int wc = words.size();
        if (wc == 0) {
            return NonAnswer.GIBBERISH;
        }
        String plain = text.replaceAll("[^a-z0-9'/ ]", " ");
        if (wc <= 10 && DONT_KNOW.matcher(plain).find() && !hasDomainContent(q, text)) {
            return NonAnswer.DONT_KNOW;
        }
        if (wc <= 3 && DONT_KNOW_WORD.matcher(plain).find() && !hasDomainContent(q, text)) {
            return NonAnswer.DONT_KNOW;
        }
        int letters = 0;
        int visible = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (!Character.isWhitespace(c)) {
                visible++;
                if (Character.isLetter(c)) {
                    letters++;
                }
            }
        }
        if (visible > 0 && letters < 0.35 * visible && wc < 40) {
            return NonAnswer.GIBBERISH;
        }
        int repeated = 0;
        int vowelless = 0;
        int longWords = 0;
        for (String w : words) {
            String letterOnly = w.replaceAll("[^\\p{L}]", "");
            if (REPEATED_CHAR.matcher(letterOnly).find()) {
                repeated++;
            }
            if (letterOnly.length() >= 4) {
                longWords++;
                if (!VOWEL.matcher(letterOnly).find()) {
                    vowelless++;
                }
            }
        }
        if (repeated > 0 && repeated >= 0.3 * wc) {
            return NonAnswer.GIBBERISH;
        }
        if (longWords >= 2 && vowelless >= 0.5 * longWords) {
            return NonAnswer.GIBBERISH;
        }
        if (KEYBOARD_MASH.matcher(text).find() && wc <= 8) {
            return NonAnswer.GIBBERISH;
        }
        if (wc >= 6 && new HashSet<>(words).size() <= 0.3 * wc) {
            return NonAnswer.GIBBERISH;
        }
        // a copy of the question: nearly every word of the answer is a word of the question
        if (wc >= 3) {
            Set<String> questionWords = new HashSet<>(words(normalise(q.text())));
            long inQuestion = words.stream().filter(questionWords::contains).count();
            if (inQuestion >= 0.85 * wc && wc <= questionWords.size() + 6) {
                return NonAnswer.COPY;
            }
        }
        return NonAnswer.NONE;
    }

    private static boolean hasDomainContent(InterviewQuestion q, String text) {
        return q.isTechnical() && matchedKeywords(q, text).size() >= 2;
    }

    // ------------------------------------------------------------------ non-answers

    private static Evaluation nonAnswerEvaluation(InterviewQuestion q, NonAnswer na) {
        List<String> strengths = new ArrayList<>();
        List<String> improvements = new ArrayList<>();
        int score;
        switch (na) {
            case DONT_KNOW -> {
                score = 1;
                strengths.add("Being honest about what you do not know is better than guessing.");
                improvements.add("Do not stop at \"I don't know\": say what you do know about the topic, or how you would find out.");
                improvements.add(q.isTechnical()
                        ? "Study the model answer below, then try this question again in your own words."
                        : "Think of one real situation from college, a project or an internship and describe it in three or four sentences.");
            }
            case COPY -> {
                score = 0;
                improvements.add("Your answer repeats the question instead of answering it. Start with your own point of view.");
                improvements.add(q.isTechnical()
                        ? "Define the idea in one sentence, add a small example and mention one trade-off."
                        : "Give a real example in three or four sentences: what happened, what you did, what came of it.");
            }
            default -> {
                score = 0;
                improvements.add("This does not read as an answer yet. Write in full sentences.");
                improvements.add(q.isTechnical()
                        ? "Define the idea in one sentence, add a small example and mention one trade-off."
                        : "Give a real example in three or four sentences: what happened, what you did, what came of it.");
            }
        }
        return new Evaluation(score, strengths, improvements, q.isTechnical() ? outline(q) : null);
    }

    private static String outline(InterviewQuestion q) {
        if (q.keyPoints().isEmpty()) {
            return null;
        }
        StringBuilder sb = new StringBuilder("A strong answer covers: ");
        for (int i = 0; i < q.keyPoints().size(); i++) {
            String p = q.keyPoints().get(i).trim();
            sb.append(i + 1).append(") ").append(p);
            if (!p.endsWith(".")) {
                sb.append('.');
            }
            if (i < q.keyPoints().size() - 1) {
                sb.append(' ');
            }
        }
        return sb.toString();
    }

    // ------------------------------------------------------------------ text helpers

    static String normalise(String s) {
        if (s == null) {
            return "";
        }
        return s.replace('’', '\'').replace('‘', '\'').toLowerCase(Locale.ROOT).strip();
    }

    static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        Matcher m = WORD.matcher(text);
        while (m.find()) {
            String w = m.group();
            while (w.length() > 1 && ".'/-".indexOf(w.charAt(w.length() - 1)) >= 0) {
                w = w.substring(0, w.length() - 1);
            }
            out.add(w);
        }
        return out;
    }

    private static String stem(String w) {
        String s = w.replaceAll("[^\\p{L}\\p{N}]", "");
        for (String suffix : new String[] {"ing", "ed", "es", "s"}) {
            if (s.length() > 5 && s.endsWith(suffix)) {
                s = s.substring(0, s.length() - suffix.length());
                break;
            }
        }
        return s.length() > 6 ? s.substring(0, 6) : s;
    }

    /** Stem to the first original question word with that stem, for the "use the question's words" tip. */
    private static Map<String, String> questionStems(InterviewQuestion q) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String w : words(normalise(q.text()))) {
            String clean = w.replaceAll("[^\\p{L}\\p{N}]", "");
            if (clean.length() >= 3 && !STOP.contains(clean)) {
                out.putIfAbsent(stem(clean), clean);
            }
        }
        return out;
    }

    /** Keywords of a technical question found in the text. A longer keyword may be a prefix ("hash" finds "hashing"). */
    static List<String> matchedKeywords(InterviewQuestion q, String text) {
        List<String> found = new ArrayList<>();
        for (String k : q.keywords()) {
            if (containsTerm(text, k)) {
                found.add(k);
            }
        }
        return found;
    }

    private static boolean containsTerm(String text, String term) {
        String t = term.toLowerCase(Locale.ROOT);
        String regex = "(?<![\\p{L}\\p{N}])" + Pattern.quote(t) + (t.length() >= 5 && Character.isLetter(t.charAt(t.length() - 1))
                ? "" : "(?![\\p{L}\\p{N}])");
        return Pattern.compile(regex).matcher(text).find();
    }

    private static boolean find(Pattern p, String text) {
        return p.matcher(text).find();
    }

    private static int count(Pattern p, String text) {
        Matcher m = p.matcher(text);
        int n = 0;
        while (m.find()) {
            n++;
        }
        return n;
    }

    // ------------------------------------------------------------------ the analysis of one answer

    private static final class Analysis {
        final InterviewQuestion q;
        final String original;
        final String text;
        final List<String> words;
        final int wc;
        final List<Component> components = new ArrayList<>();

        Analysis(InterviewQuestion q, String original, String text) {
            this.q = q;
            this.original = original == null ? "" : original;
            this.text = text;
            this.words = words(text);
            this.wc = words.size();
        }

        /** One scored part of the answer: its weight, how much of it was earned (0..1) and what to say about it. */
        record Component(String id, double weight, double ratio, String strength, String improvement) {
            double earned() {
                return weight * ratio;
            }

            double lost() {
                return weight * (1 - ratio);
            }
        }

        Evaluation run() {
            double lengthRatio = lengthRatio(wc);
            double clarityPenalty = clarityPenalty();
            if (q.isTechnical()) {
                technical(lengthRatio, clarityPenalty);
            } else if (q.isBehavioral()) {
                behavioral(lengthRatio, clarityPenalty);
            } else {
                hr(lengthRatio, clarityPenalty);
            }
            double total = components.stream().mapToDouble(Component::earned).sum();
            total = Math.min(total, wordCap(wc));
            if (q.isTechnical()) {
                total = Math.min(total, domainCap(matchedKeywords(q, text).size()));
            }
            int score = (int) Math.max(0, Math.min(10, Math.round(total)));
            return feedback(score);
        }

        // --- kinds

        void hr(double lengthRatio, double clarityPenalty) {
            components.add(lengthComponent(2.0, lengthRatio));
            components.add(relevanceComponent(1.5));
            boolean example = find(HR_EXAMPLE, text);
            boolean reason = find(HR_REASON, text);
            boolean future = find(HR_FUTURE, text);
            boolean fit = find(HR_FIT, text);
            // an example, a reason and a look ahead are worth a point each; naming the role or company only half a point
            double cues = (example ? 1 : 0) + (reason ? 1 : 0) + (future ? 1 : 0) + (fit ? 0.5 : 0);
            double ratio = Math.min(1.0, cues / 3.0);
            List<String> missing = new ArrayList<>();
            if (!example) {
                missing.add("Back your claim with a short real example, such as a project, an internship or a college event.");
            }
            if (!reason) {
                missing.add("Explain why: add a \"because\" that links your point to the job.");
            }
            if (!future) {
                missing.add("Connect it to the future: say what you want to learn or contribute in this role.");
            }
            if (!fit) {
                missing.add("Mention the role or the company so the answer sounds tailored to this job.");
            }
            components.add(new Component("structure", 3.0, ratio,
                    cues >= 2.0 ? "You supported your points with " + (example ? "an example" : reason ? "a reason" : "relevant detail")
                            + (cues >= 3.0 ? " and a clear direction." : ".") : null,
                    missing.isEmpty() ? null : missing.get(0)));
            addExtraMissing(missing);
            components.add(specificsComponent(2.0));
            components.add(ownershipComponent(0.5));
            components.add(clarityComponent(1.0, lengthRatio, clarityPenalty));
        }

        void behavioral(double lengthRatio, double clarityPenalty) {
            components.add(lengthComponent(1.5, lengthRatio));
            components.add(relevanceComponent(1.0));
            boolean s = find(SITUATION, text);
            boolean t = find(TASK, text);
            int actions = distinctActionVerbs();
            boolean r = find(RESULT, text);
            double a = actions >= 3 ? 1.0 : actions == 2 ? 0.8 : actions == 1 ? 0.45 : 0.0;
            double ratio = ((s ? 0.6 : 0) + (t ? 0.5 : 0) + 1.2 * a + (r ? 1.2 : 0)) / 3.5;
            List<String> covered = new ArrayList<>();
            List<String> missing = new ArrayList<>();
            if (s) {
                covered.add("Situation");
            } else {
                missing.add("Set the scene in one sentence: where and when did this happen?");
            }
            if (t) {
                covered.add("Task");
            } else {
                missing.add("Say what your own task or goal was in that situation.");
            }
            if (actions >= 2) {
                covered.add("Action");
            } else {
                missing.add("Describe the specific steps you took, with verbs such as built, organised, asked or tested.");
            }
            if (r) {
                covered.add("Result");
            } else {
                missing.add("Finish with the Result: what changed because of what you did? Add one number that shows it.");
            }
            // the result and action gaps matter most, so they are reported first
            missing.sort(Comparator.comparingInt(m -> m.startsWith("Finish") ? 0 : m.startsWith("Describe") ? 1 : 2));
            components.add(new Component("structure", 3.5, ratio,
                    covered.size() >= 2 ? "You covered " + join(covered) + " of the STAR structure." : null,
                    missing.isEmpty() ? null : missing.get(0)));
            addExtraMissing(missing);
            components.add(specificsComponent(1.5));
            components.add(ownershipComponent(1.5));
            components.add(clarityComponent(1.0, lengthRatio, clarityPenalty));
        }

        void technical(double lengthRatio, double clarityPenalty) {
            components.add(lengthComponent(1.5, lengthRatio));
            components.add(relevanceComponent(0.5));
            List<String> hits = matchedKeywords(q, text);
            int needed = Math.min(4, q.keywords().size());
            double domainRatio = needed == 0 ? 1.0 : Math.min(1.0, hits.size() / (double) needed);
            List<String> unused = new ArrayList<>(q.keywords());
            unused.removeAll(hits);
            String strength = hits.size() >= 2 ? "You used the right vocabulary: " + quoteList(hits, 4) + "." : null;
            String improvement = null;
            if (domainRatio < 1.0) {
                improvement = hits.isEmpty()
                        ? "Your answer does not use the core terms of this topic yet. Review it, then answer again in your own words. Key terms: "
                                + quoteList(unused, 4) + "."
                        : "Cover more of the key ideas. Terms an interviewer listens for include " + quoteList(unused, 3) + ".";
            }
            components.add(new Component("domain", 4.5, domainRatio, strength, improvement));

            boolean definition = find(TECH_DEFINITION, text);
            boolean example = find(TECH_EXAMPLE, text);
            boolean contrast = find(TECH_CONTRAST, text);
            double sRatio = ((definition ? 0.7 : 0) + (example ? 0.7 : 0) + (contrast ? 0.6 : 0)) / 2.0;
            List<String> missing = new ArrayList<>();
            if (!definition) {
                missing.add("Start with a one-sentence definition in your own words.");
            }
            if (!example) {
                missing.add("Add a small example or a short snippet to show you can apply the idea.");
            }
            if (!contrast) {
                missing.add("Mention a trade-off, a difference or when you would use it (words such as \"whereas\" or \"because\" help).");
            }
            List<String> present = new ArrayList<>();
            if (definition) {
                present.add("a definition");
            }
            if (example) {
                present.add("an example");
            }
            if (contrast) {
                present.add("a trade-off");
            }
            components.add(new Component("structure", 2.0, sRatio,
                    present.size() >= 2 ? "Your explanation is well structured: it has " + join(present) + "." : null,
                    missing.isEmpty() ? null : missing.get(0)));
            addExtraMissing(missing);

            double depth = hits.size() > 3 ? Math.min(1.0, (hits.size() - 3) / 4.0) : 0.0;
            boolean concrete = find(TECH_EXAMPLE, text) || hasNumber();
            double specRatio = 0.5 * (concrete ? 1 : 0) + 0.5 * depth;
            components.add(new Component("specifics", 0.5, specRatio,
                    specRatio >= 0.75 ? "You went beyond the basics with concrete detail." : null,
                    specRatio < 0.5 ? "Add a concrete example or a number (a size, a speed, a version) to show you have used it." : null));
            components.add(clarityComponent(1.0, lengthRatio, clarityPenalty));
        }

        /** The three-per-answer limit keeps the card short; the rest of the gaps are still in the score. */
        void addExtraMissing(List<String> missing) {
            for (int i = 1; i < missing.size(); i++) {
                components.add(new Component("extra" + i, 0, 1, null, missing.get(i)));
            }
        }

        // --- components shared by all kinds

        Component lengthComponent(double weight, double ratio) {
            String strength = null;
            String improvement = null;
            if (wc >= GOOD_MIN_WORDS && wc <= GOOD_MAX_WORDS) {
                strength = "Good length: about " + wc + " words, enough detail without rambling.";
            } else if (wc < 15) {
                improvement = "Your answer is very short (" + wc + " words). Aim for " + GOOD_MIN_WORDS + " to " + GOOD_MAX_WORDS
                        + " words, about 30 to 90 seconds when spoken.";
            } else if (wc < GOOD_MIN_WORDS) {
                improvement = "A little short (" + wc + " words). Add one more detail or example to reach " + GOOD_MIN_WORDS + " words or more.";
            } else {
                improvement = "Your answer is long (" + wc + " words). Trim it to your two or three strongest points, ideally under "
                        + GOOD_MAX_WORDS + " words.";
            }
            return new Component("length", weight, ratio, strength, improvement);
        }

        Component relevanceComponent(double weight) {
            Map<String, String> stems = questionStems(q);
            Set<String> answerStems = new HashSet<>();
            for (String w : words) {
                answerStems.add(stem(w));
            }
            List<String> missing = new ArrayList<>();
            int found = 0;
            for (Map.Entry<String, String> e : stems.entrySet()) {
                if (answerStems.contains(e.getKey())) {
                    found++;
                } else {
                    missing.add(e.getValue());
                }
            }
            double overlap = stems.isEmpty() ? 0.3 : found / (double) stems.size(); // nothing to compare with: neutral
            double ratio = Math.min(1.0, overlap / 0.5);
            if (!q.isTechnical() && wc >= 25) {
                ratio = Math.max(ratio, 0.4); // a relevant answer may paraphrase the question, so longer answers keep part of this
            }
            String strength = ratio >= 0.8 ? "You stayed on the question that was asked." : null;
            String improvement = ratio < 0.6 && !missing.isEmpty() && stems.size() >= 3 // too few key words to ask for any
                    ? "Make it clear you are answering this question: use its own key words, such as " + quoteList(missing, 2) + "."
                    : null;
            return new Component("relevance", weight, ratio, strength, improvement);
        }

        Component specificsComponent(double weight) {
            int numbers = numberCount();
            int named = namedThings();
            double numberPart = numbers == 0 ? 0 : (numbers >= 2 || text.contains("%")) ? 0.65 : 0.45;
            double namedPart = named == 0 ? 0 : named == 1 ? 0.15 : 0.35;
            double ratio = Math.min(1.0, numberPart + namedPart);
            String strength = ratio >= 0.7 ? "You made it concrete with numbers and names." : null;
            String improvement = null;
            if (numbers == 0) {
                improvement = "Add one number that shows the result or scale, for example 200 users, 30% faster or 2 weeks.";
            } else if (named == 0) {
                improvement = "Name the tools, courses, places or people involved so the story sounds real.";
            }
            return new Component("specifics", weight, ratio, strength, improvement);
        }

        Component ownershipComponent(double weight) {
            int i = count(FIRST_PERSON, text);
            int we = count(GROUP_PERSON, text);
            double ratio = i >= 3 ? 1.0 : i == 2 ? 0.8 : i == 1 ? 0.5 : 0.0;
            if (we > 2 * Math.max(1, i)) {
                ratio *= 0.6;
            }
            String strength = ratio >= 0.8 && wc >= 20 ? "You said what you personally did, which is exactly what interviewers listen for." : null;
            String improvement = null;
            if (ratio < 0.6) {
                improvement = i == 0
                        ? "Say \"I\" when you describe your own actions: the interviewer is hiring you, not the team."
                        : "You used \"we\" a lot. Keep \"we\" for the team and use \"I\" for what you personally did.";
            }
            return new Component("ownership", weight, ratio, strength, improvement);
        }

        Component clarityComponent(double weight, double lengthRatio, double penalty) {
            double ratio = (1 - penalty) * Math.min(1.0, lengthRatio * 2);
            int fillers = count(FILLER, text);
            String strength = penalty == 0 && wc >= 25 ? "Your wording is confident and direct." : null;
            String improvement = penalty >= 0.25
                    ? "Cut hedging and filler words such as \"maybe\", \"I think\" and \"basically\" (found " + fillers + "). State things directly."
                    : null;
            return new Component("clarity", weight, ratio, strength, improvement);
        }

        // --- measurements

        double clarityPenalty() {
            int fillers = count(FILLER, text);
            if (fillers < 2 || wc == 0) {
                return 0;
            }
            double ratio = fillers / (double) wc;
            return Math.max(0, Math.min(1, (ratio - 0.02) / 0.06));
        }

        int distinctActionVerbs() {
            Set<String> seen = new LinkedHashSet<>();
            for (String w : words) {
                if (ACTION_VERBS.contains(w)) {
                    seen.add(w);
                }
            }
            return seen.size();
        }

        boolean hasNumber() {
            return numberCount() > 0;
        }

        int numberCount() {
            int n = 0;
            for (String w : words) {
                if (w.chars().anyMatch(Character::isDigit)) {
                    n++;
                }
            }
            return n + count(NUMBER_WORD, text);
        }

        /** Capitalised words that do not start a sentence (names of tools, places, courses), counted in the original text. */
        int namedThings() {
            Set<String> names = new LinkedHashSet<>();
            Matcher m = Pattern.compile("[A-Z][A-Za-z0-9+#.]*[a-z0-9+#]|[A-Z]{2,}").matcher(original);
            while (m.find()) {
                String token = m.group();
                if (token.equals("I") || token.startsWith("I'") ) {
                    continue;
                }
                int start = m.start();
                int k = start - 1;
                while (k >= 0 && Character.isWhitespace(original.charAt(k))) {
                    k--;
                }
                boolean sentenceStart = k < 0 || ".!?\n:".indexOf(original.charAt(k)) >= 0 || original.charAt(k) == '\n';
                if (!sentenceStart) {
                    names.add(token.toLowerCase(Locale.ROOT));
                }
            }
            return names.size();
        }

        // --- feedback

        Evaluation feedback(int score) {
            List<Component> byGain = new ArrayList<>(components);
            byGain.sort(Comparator.comparingDouble(Component::earned).reversed());
            List<String> strengths = new ArrayList<>();
            for (Component c : byGain) {
                if (c.strength() != null && strengths.size() < MAX_STRENGTHS) {
                    strengths.add(c.strength());
                }
            }
            List<Component> byLoss = new ArrayList<>(components);
            byLoss.sort(Comparator.comparingDouble(Component::lost).reversed());
            List<String> improvements = new ArrayList<>();
            for (Component c : byLoss) {
                if (c.improvement() != null && improvements.size() < MAX_FEEDBACK_ITEMS) {
                    improvements.add(c.improvement());
                }
            }
            if (strengths.isEmpty()) {
                strengths.add(score >= 3 ? "You made a real attempt at the question." : "You gave it a go: that is how practice starts.");
            }
            if (improvements.isEmpty()) {
                improvements.add(score >= 9
                        ? "Strong answer. To polish it, practise saying it aloud so it stays under two minutes."
                        : "Practise saying this answer aloud and trim anything that does not support your main point.");
            }
            return new Evaluation(score, strengths, improvements, q.isTechnical() ? outline(q) : null);
        }
    }

    // ------------------------------------------------------------------ scoring curves

    /** 0 below 5 words, rising to about 0.95 at 39, full from 40 to 180 words, falling slowly for longer answers. */
    static double lengthRatio(int wc) {
        if (wc < 5) {
            return 0;
        }
        if (wc < GOOD_MIN_WORDS) {
            return (wc - 5) / 35.0 * 0.95;
        }
        if (wc <= GOOD_MAX_WORDS) {
            return 1.0;
        }
        if (wc <= 300) {
            return 1.0 - 0.4 * (wc - GOOD_MAX_WORDS) / 120.0;
        }
        return 0.5;
    }

    /** A very short answer cannot score high, whatever buzzwords it contains; a rambling one cannot be perfect either. */
    static double wordCap(int wc) {
        if (wc > 350) {
            return 7.0;
        }
        if (wc > 250) {
            return 8.0;
        }
        if (wc < 8) {
            return 2.0;
        }
        if (wc < 15) {
            return 4.0;
        }
        if (wc < 25) {
            return 6.0;
        }
        return 10.0;
    }

    /** A technical answer needs the vocabulary of the topic: none caps the score at 2, one at 4, two at 6. */
    static double domainCap(int hits) {
        return hits == 0 ? 2.0 : hits == 1 ? 4.0 : hits == 2 ? 6.0 : 10.0;
    }

    // ------------------------------------------------------------------ small formatting helpers

    private static String join(List<String> parts) {
        if (parts.size() == 1) {
            return parts.get(0);
        }
        return String.join(", ", parts.subList(0, parts.size() - 1)) + " and " + parts.get(parts.size() - 1);
    }

    private static String quoteList(List<String> items, int max) {
        List<String> shown = items.stream().limit(max).map(s -> "\"" + s + "\"").toList();
        return join(new ArrayList<>(shown));
    }
}
