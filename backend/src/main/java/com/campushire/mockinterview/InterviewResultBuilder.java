package com.campushire.mockinterview;

import com.campushire.dto.MockInterviewDtos.CategoryScore;
import com.campushire.dto.MockInterviewDtos.FinishResult;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Builds the end-of-session report from the question scores. Pure and deterministic (nothing here sees the answer text). */
public final class InterviewResultBuilder {

    private InterviewResultBuilder() {}

    public static final int EXCELLENT_FROM = 80;
    public static final int GOOD_FROM = 55;
    static final int MAX_TIPS = 4;

    /** What the report needs to know about one answered question. */
    public record Scored(int index, int score, List<String> improvements) {}

    public static String grade(int overall) {
        return overall >= EXCELLENT_FROM ? "EXCELLENT" : overall >= GOOD_FROM ? "GOOD" : "NEEDS_WORK";
    }

    public static String categoryLabel(String category) {
        return switch (category) {
            case "HR" -> "HR";
            case "BEHAVIORAL" -> "Behavioural";
            case "TECHNICAL" -> "Technical";
            default -> category;
        };
    }

    public static FinishResult build(Long id, List<InterviewQuestion> questions, List<Scored> answers) {
        int total = questions.size();
        Map<Integer, Scored> byIndex = new LinkedHashMap<>();
        for (Scored s : answers) {
            if (s.index() >= 0 && s.index() < total) {
                byIndex.put(s.index(), s);
            }
        }
        int sum = byIndex.values().stream().mapToInt(Scored::score).sum();
        int overall = total == 0 ? 0 : (int) Math.round(sum * 100.0 / (10.0 * total));

        Map<String, int[]> perCategory = new LinkedHashMap<>(); // category -> {sum of scores, number of questions}
        for (int i = 0; i < total; i++) {
            int[] acc = perCategory.computeIfAbsent(questions.get(i).type(), k -> new int[2]);
            Scored s = byIndex.get(i);
            acc[0] += s == null ? 0 : s.score();
            acc[1]++;
        }
        List<CategoryScore> categories = new ArrayList<>();
        perCategory.forEach((cat, acc) -> categories.add(new CategoryScore(cat, (int) Math.round(acc[0] * 10.0 / acc[1]))));

        String grade = grade(overall);
        return new FinishResult(id, "COMPLETED", overall, grade, summary(overall, grade, total, byIndex.size(), categories),
                categories, topTips(total, byIndex), byIndex.size(), total);
    }

    static String summary(int overall, String grade, int total, int answered, List<CategoryScore> categories) {
        StringBuilder sb = new StringBuilder();
        CategoryScore best = categories.stream().max(java.util.Comparator.comparingInt(CategoryScore::score)).orElse(null);
        CategoryScore weakest = categories.stream().min(java.util.Comparator.comparingInt(CategoryScore::score)).orElse(null);
        boolean several = categories.size() > 1 && best != null && weakest != null && best.score() != weakest.score();
        switch (grade) {
            case "EXCELLENT" -> {
                sb.append("Excellent work: you scored ").append(overall).append("/100 with clear, specific answers.");
                if (several) {
                    sb.append(" Your strongest area was ").append(categoryLabel(best.category())).append('.');
                }
                sb.append(" Keep practising a little each week to stay sharp.");
            }
            case "GOOD" -> {
                sb.append("A solid attempt: you scored ").append(overall).append("/100.");
                if (several) {
                    sb.append(" Your strongest area was ").append(categoryLabel(best.category())).append(", and the biggest gain is in ")
                            .append(categoryLabel(weakest.category())).append('.');
                }
                sb.append(" Work through the tips below and try again.");
            }
            default -> {
                sb.append("A useful first round: you scored ").append(overall).append("/100.");
                if (several) {
                    sb.append(" Start with ").append(categoryLabel(weakest.category())).append('.');
                }
                sb.append(" Short, structured answers with one real example and one number already lift a score a lot.");
            }
        }
        if (answered < total) {
            int left = total - answered;
            sb.append(" You left ").append(left).append(left == 1 ? " question" : " questions").append(" unanswered, which counted as 0.");
        }
        return sb.toString();
    }

    /** The improvements that came up most often, taken from the weakest answers first. */
    static List<String> topTips(int total, Map<Integer, Scored> byIndex) {
        List<Scored> weakestFirst = new ArrayList<>(byIndex.values());
        weakestFirst.sort(java.util.Comparator.comparingInt(Scored::score).thenComparingInt(Scored::index));
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Scored s : weakestFirst) {
            for (String tip : s.improvements()) {
                counts.merge(tip, 1, Integer::sum);
            }
        }
        List<Map.Entry<String, Integer>> entries = new ArrayList<>(counts.entrySet());
        entries.sort((a, b) -> Integer.compare(b.getValue(), a.getValue())); // stable: ties keep the weakest-answer order
        List<String> tips = new ArrayList<>();
        for (Map.Entry<String, Integer> e : entries) {
            if (tips.size() < MAX_TIPS) {
                tips.add(e.getKey());
            }
        }
        if (byIndex.size() < total && tips.size() < MAX_TIPS) {
            tips.add("Try to answer every question: an empty answer always scores 0, and a rough answer is easier to improve.");
        }
        if (tips.isEmpty()) {
            tips.add("Keep each answer under two minutes when spoken and finish with the result.");
        }
        return tips;
    }
}
