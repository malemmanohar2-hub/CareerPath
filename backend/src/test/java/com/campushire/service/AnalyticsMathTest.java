package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.campushire.dto.Phase9Dtos.PackageStats;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class AnalyticsMathTest {

    private static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    @Test
    void rateIsAPercentageToOneDecimal() {
        assertEquals(50.0, AnalyticsService.rate(1, 2));
        assertEquals(33.3, AnalyticsService.rate(1, 3));
        assertEquals(66.7, AnalyticsService.rate(2, 3));
        assertEquals(100.0, AnalyticsService.rate(5, 5));
        assertEquals(0.0, AnalyticsService.rate(0, 7));
    }

    @Test
    void rateNeverDividesByZero() {
        assertEquals(0.0, AnalyticsService.rate(3, 0));
        assertEquals(0.0, AnalyticsService.rate(0, 0));
        assertEquals(0.0, AnalyticsService.rate(1, -4));
    }

    @Test
    void packageStatsOfNothingAreAllZero() {
        PackageStats s = AnalyticsService.packages(List.of());
        assertEquals(0, s.count());
        assertEquals(BigDecimal.ZERO, s.average());
        assertEquals(BigDecimal.ZERO, s.median());
        assertEquals(BigDecimal.ZERO, s.highest());
        assertEquals(BigDecimal.ZERO, s.lowest());
    }

    @Test
    void packageStatsOfOneValue() {
        PackageStats s = AnalyticsService.packages(List.of(d("8.5")));
        assertEquals(1, s.count());
        assertEquals(d("8.50"), s.average());
        assertEquals(d("8.50"), s.median());
        assertEquals(d("8.50"), s.highest());
        assertEquals(d("8.50"), s.lowest());
    }

    @Test
    void theMedianOfAnOddNumberOfValuesIsTheMiddleOne() {
        PackageStats s = AnalyticsService.packages(List.of(d("12"), d("4"), d("6")));
        assertEquals(d("6.00"), s.median());
        assertEquals(d("7.33"), s.average());
        assertEquals(d("12.00"), s.highest());
        assertEquals(d("4.00"), s.lowest());
    }

    @Test
    void theMedianOfAnEvenNumberIsTheMeanOfTheTwoMiddleOnes() {
        PackageStats s = AnalyticsService.packages(List.of(d("10"), d("4"), d("6"), d("20")));
        assertEquals(d("8.00"), s.median());
        assertEquals(d("10.00"), s.average());
    }

    @Test
    void anOutlierMovesTheAverageButNotTheMedian() {
        PackageStats s = AnalyticsService.packages(List.of(d("5"), d("5"), d("6"), d("100")));
        assertEquals(d("5.50"), s.median());
        assertEquals(d("29.00"), s.average());
    }

    @Test
    void theInputOrderDoesNotMatter() {
        assertEquals(AnalyticsService.packages(List.of(d("3"), d("9"), d("6"))), AnalyticsService.packages(List.of(d("9"), d("6"), d("3"))));
    }
}
