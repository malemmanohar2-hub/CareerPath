package com.campushire.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/**
 * The marking rules, kept free of any database or Spring code so they are easy to test.
 * Full marks only when the chosen options are exactly the correct ones; a wrong answer costs
 * {@code marks * negativeMarking}; a question left blank costs nothing; the total is never below zero.
 */
public final class ExamGrader {

    private ExamGrader() {}

    public record Question(long id, int marks, Set<Long> correct) {}

    public record Graded(BigDecimal score, BigDecimal max, BigDecimal percent, Map<Long, BigDecimal> perQuestion) {}

    public static BigDecimal marksFor(Question q, Set<Long> selected, BigDecimal negativeMarking) {
        if (selected == null || selected.isEmpty()) {
            return BigDecimal.ZERO.setScale(2);
        }
        if (selected.equals(q.correct())) {
            return BigDecimal.valueOf(q.marks()).setScale(2);
        }
        return BigDecimal.valueOf(q.marks()).multiply(negativeMarking).negate().setScale(2, RoundingMode.HALF_UP);
    }

    public static Graded grade(List<Question> questions, Map<Long, Set<Long>> selected, BigDecimal negativeMarking) {
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal max = BigDecimal.ZERO;
        Map<Long, BigDecimal> per = new LinkedHashMap<>();
        for (Question q : questions) {
            BigDecimal got = marksFor(q, selected.get(q.id()), negativeMarking);
            per.put(q.id(), got);
            total = total.add(got);
            max = max.add(BigDecimal.valueOf(q.marks()));
        }
        if (total.signum() < 0) {
            total = BigDecimal.ZERO;
        }
        BigDecimal percent = max.signum() == 0 ? BigDecimal.ZERO.setScale(2)
                : total.multiply(BigDecimal.valueOf(100)).divide(max, 2, RoundingMode.HALF_UP);
        return new Graded(total.setScale(2, RoundingMode.HALF_UP), max.setScale(2), percent, per);
    }

    /** The same student always gets the same order for the same seed, so a refresh shows the same paper. */
    public static <T> List<T> shuffled(List<T> items, long seed) {
        List<T> copy = new ArrayList<>(items);
        Collections.shuffle(copy, new Random(seed));
        return copy;
    }

    /** "12,7" -> {7, 12}. Blank or garbage entries are dropped. */
    public static Set<Long> parse(String csv) {
        Set<Long> out = new java.util.TreeSet<>();
        if (csv == null || csv.isBlank()) {
            return out;
        }
        for (String part : csv.split(",")) {
            try {
                out.add(Long.parseLong(part.trim()));
            } catch (NumberFormatException ignored) {
                // a corrupt value must not break grading
            }
        }
        return out;
    }

    public static String join(Set<Long> ids) {
        return new java.util.TreeSet<>(ids).stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(","));
    }
}
