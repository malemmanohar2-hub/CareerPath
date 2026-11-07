package com.campushire.resumebuilder;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * BASIC-mode "improve": rule-based tips plus an automatically fixed version of the text where that is safe (capitalisation,
 * trailing punctuation, first-person and filler removal). It never adds facts or numbers. Pure functions, no network.
 */
public final class ResumeImprover {

    private ResumeImprover() {}

    static final int MAX_SUGGESTIONS = 3;
    static final String TIP = "Tip: ";

    private static final Pattern LEADING_FIRST_PERSON = Pattern.compile("^(?i:i)(?:'m|'ve|\\s+am|\\s+have|\\s+had|\\s+was|\\s+also)?\\s+");
    private static final Pattern MY = Pattern.compile("\\b(?i:my)\\b");
    private static final Pattern FILLER_WORDS = Pattern.compile("\\b(?i:very|really|basically|actually|quite|just)\\s+");
    private static final Pattern IN_ORDER_TO = Pattern.compile("\\b(?i:in order to)\\b");
    private static final Pattern A_LOT_OF = Pattern.compile("\\b(?i:a lot of)\\b");
    private static final Pattern NUMBER_OR_PLACEHOLDER = Pattern.compile("\\d|\\[X]");

    /**
     * @param kind summary, bullet, project or experience
     * @param missingJobSkills skills the chosen job asks for that the text does not mention (may be empty)
     * @return 1 to 3 strings: the fixed version first (when it differs), then "Tip: ..." lines
     */
    public static List<String> suggest(String kind, String text, List<String> missingJobSkills) {
        String original = ResumeDraftSanitizer.clean(text);
        boolean summary = "summary".equals(kind);
        String fixed = autoFix(original, summary);
        List<String> out = new ArrayList<>();
        if (!fixed.isEmpty() && !fixed.equals(original)) {
            out.add(fixed);
        }
        for (String tip : tips(summary, original, fixed, missingJobSkills)) {
            if (out.size() >= MAX_SUGGESTIONS) {
                break;
            }
            out.add(TIP + tip);
        }
        if (out.isEmpty()) {
            out.add(TIP + "This already follows the basics. Check that it is specific, true, and shows a result.");
        }
        return out;
    }

    /** The safe, mechanical clean-up. Idempotent. */
    public static String autoFix(String text, boolean summary) {
        String s = text.trim();
        s = s.replaceFirst("^[\\-*\\u2022\\u25CF\\u00B7]+\\s*", "");
        s = LEADING_FIRST_PERSON.matcher(s).replaceFirst("");
        s = MY.matcher(s).replaceAll("the");
        s = IN_ORDER_TO.matcher(s).replaceAll("to");
        s = A_LOT_OF.matcher(s).replaceAll("many");
        s = FILLER_WORDS.matcher(s).replaceAll("");
        s = s.replaceAll("\\s+", " ").replaceAll("\\s+([,.;])", "$1").replaceAll("\\.{2,}", ".").trim();
        if (!s.isEmpty()) {
            s = Character.toUpperCase(s.charAt(0)) + s.substring(1);
            if (summary) {
                if (Character.isLetterOrDigit(s.charAt(s.length() - 1))) {
                    s = s + ".";
                }
            } else {
                s = s.replaceAll("[.;,]+$", "");
            }
        }
        return s;
    }

    private static List<String> tips(boolean summary, String original, String fixed, List<String> missingJobSkills) {
        List<String> tips = new ArrayList<>();
        if (summary) {
            int words = ResumeReviewer.words(fixed);
            if (words < ResumeReviewer.MIN_SUMMARY_WORDS) {
                tips.add("Aim for 25-80 words: who you are, your strongest skills, and the role you want. Yours has " + words + ".");
            } else if (words > ResumeReviewer.MAX_SUMMARY_WORDS) {
                tips.add("Trim the summary to 80 words or fewer (it has " + words + "). Keep the strongest points.");
            }
        } else {
            String verb = ResumeReviewer.firstWord(fixed);
            if (!ResumeReviewer.ACTION_VERBS.contains(verb)) {
                tips.add("Start with a strong action verb such as Built, Designed, Automated, Reduced or Led"
                        + (verb.isEmpty() ? "." : " instead of \"" + verb + "\"."));
            }
            if (!NUMBER_OR_PLACEHOLDER.matcher(fixed).find()) {
                tips.add("Show the result with a number, for example \"reducing load time by [X]%\" or \"used by [X] students\". "
                        + "Replace [X] with a real figure, and only if it is true.");
            }
            if (fixed.length() > 220) {
                tips.add("Keep a bullet to one or two lines (about 200 characters). Split it or cut detail.");
            }
        }
        if (ResumeReviewer.hasPronoun(original)) {
            tips.add("Avoid first-person words (I, my, we). Start with the action instead; the fixed version does this for you.");
        }
        if (FILLER_WORDS.matcher(original).find() || IN_ORDER_TO.matcher(original).find() || A_LOT_OF.matcher(original).find()) {
            tips.add("Cut filler words (very, really, basically, in order to): shorter lines read stronger.");
        }
        if (missingJobSkills != null && !missingJobSkills.isEmpty()) {
            tips.add("This job asks for " + String.join(", ", missingJobSkills.stream().limit(4).toList())
                    + ". Mention the ones you have really used, ideally with the project where you used them.");
        }
        return tips;
    }
}
