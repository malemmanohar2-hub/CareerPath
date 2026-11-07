package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** The pure parts of job match, resume fit and the credential code, without a database. */
class AdvancedMathTest {

    @Test
    void theScoreIsSeventyTwentyTenWithAllOrNothingEligibility() {
        assertEquals(100, JobMatchService.score(4, 4, 2, 2, true));
        assertEquals(90, JobMatchService.score(4, 4, 2, 2, false));
        assertEquals(70, JobMatchService.score(4, 4, 0, 2, false)); // all required, nothing else
        assertEquals(80, JobMatchService.score(4, 4, 0, 2, true));
        assertEquals(35, JobMatchService.score(2, 4, 0, 2, false));
        assertEquals(45, JobMatchService.score(2, 4, 0, 2, true)); // 35 + 10
        assertEquals(10, JobMatchService.score(0, 4, 0, 2, true));
        assertEquals(0, JobMatchService.score(0, 4, 0, 2, false));
    }

    @Test
    void aComponentTheJobDoesNotListIsLeftOutAndTheRestRescaled() {
        assertEquals(100, JobMatchService.score(2, 2, 0, 0, true));
        assertEquals(88, JobMatchService.score(2, 2, 0, 0, false)); // 70 of 80
        assertEquals(100, JobMatchService.score(0, 0, 1, 1, true));
        assertEquals(67, JobMatchService.score(0, 0, 1, 1, false)); // 20 of 30
        // no listed skills at all: eligibility alone
        assertEquals(100, JobMatchService.score(0, 0, 0, 0, true));
        assertEquals(0, JobMatchService.score(0, 0, 0, 0, false));
    }

    @Test
    void verdictThresholdsAreEightySixtyAndThirtyFive() {
        assertEquals("STRONG", JobMatchService.verdict(100));
        assertEquals("STRONG", JobMatchService.verdict(80));
        assertEquals("GOOD", JobMatchService.verdict(79));
        assertEquals("GOOD", JobMatchService.verdict(60));
        assertEquals("PARTIAL", JobMatchService.verdict(59));
        assertEquals("PARTIAL", JobMatchService.verdict(35));
        assertEquals("LOW", JobMatchService.verdict(34));
        assertEquals("LOW", JobMatchService.verdict(0));
    }

    @Test
    void headlinesCoverRequiredPreferredAndNoSkills() {
        assertEquals("You match 4 of 6 required skills.", JobMatchService.headline(4, 6, 0, 0));
        assertEquals("You match 1 of 1 required skill.", JobMatchService.headline(1, 1, 0, 3));
        assertEquals("This job lists no required skills. You have 1 of 2 preferred skills.", JobMatchService.headline(0, 0, 1, 2));
        assertEquals("This job lists no specific skills, so your match is based on eligibility alone.", JobMatchService.headline(0, 0, 0, 0));
    }

    @Test
    void practiceTopicsFollowSimpleKeywordRules() {
        assertEquals("Coding & Technical", JobMatchService.topicFor("Spring Boot", "FRAMEWORK"));
        assertEquals("Coding & Technical", JobMatchService.topicFor("AWS", "CLOUD"));
        assertEquals("Coding & Technical", JobMatchService.topicFor("Some New Library", null));
        assertEquals("Verbal Ability", JobMatchService.topicFor("Communication", "SOFT"));
        assertEquals("Verbal Ability", JobMatchService.topicFor("Business English", null));
        assertEquals("Logical Reasoning", JobMatchService.topicFor("Problem Solving", "SOFT"));
        assertEquals("Logical Reasoning", JobMatchService.topicFor("Analytical thinking", null));
        assertEquals("Quantitative Aptitude", JobMatchService.topicFor("Statistics", null));
        assertEquals("Quantitative Aptitude", JobMatchService.topicFor("Financial Accounting", null));
        assertEquals("Verbal Ability", JobMatchService.topicFor("Teamwork", "SOFT"));
    }

    @Test
    void distinctiveWordsSkipStopWordsAndSkillNamesAndAreCappedAtTen() {
        List<String> w = ResumeFitService.distinctiveWords("Senior Backend Developer",
                "We are looking for an engineer to build payment services with Java. You will design payment APIs, "
                        + "monitor payment latency and improve observability dashboards across microservices.",
                Set.of("java"));
        assertEquals("senior", w.get(0));
        assertEquals("backend", w.get(1));
        assertEquals("developer", w.get(2));
        assertEquals("payment", w.get(3), "the most frequent description word comes first after the title words");
        assertFalse(w.contains("java"), "a word that is already a skill keyword is not repeated");
        assertFalse(w.contains("the") || w.contains("will") || w.contains("looking") || w.contains("engineer"));
        assertTrue(w.size() <= 10);

        String many = String.join(" ", java.util.stream.IntStream.range(0, 40).mapToObj(i -> "token" + (char) ('a' + i % 26) + i).toList());
        assertEquals(10, ResumeFitService.distinctiveWords("Role", many, Set.of()).size());
        assertTrue(ResumeFitService.distinctiveWords(null, null, Set.of()).isEmpty());
    }

    @Test
    void credentialCodesAreTwentyFourUrlSafeCharactersAndDifferent() {
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (int i = 0; i < 500; i++) {
            String c = CredentialService.randomCode();
            assertEquals(24, c.length());
            assertTrue(CredentialService.CODE_PATTERN.matcher(c).matches(), c);
            seen.add(c);
        }
        assertEquals(500, seen.size(), "random codes do not repeat");
    }

    @Test
    void onlyThePreciseCodeShapeIsAccepted() {
        assertTrue(CredentialService.CODE_PATTERN.matcher("aB3dE6gH9jK2mN5pQ8sT1vW4").matches());
        for (String bad : new String[] {"", "short", "aB3dE6gH9jK2mN5pQ8sT1vW", "aB3dE6gH9jK2mN5pQ8sT1vW45", "aB3dE6gH9jK2mN5pQ8sT1v-4",
                "aB3dE6gH9jK2mN5pQ8sT1v_4", "aB3dE6gH9jK2mN5pQ8sT1v 4", "aB3dE6gH9jK2mN5pQ8sT1v.4", "aB3dE6gH9jK2mN5pQ8sT1v%4",
                "aB3dE6gH9jK2mN5pQ8sT1vW\n", "' OR '1'='1' --aaaaaaaaaaa", "../../etc/passwd/aaaaaaaaa", "éB3dE6gH9jK2mN5pQ8sT1vW4"}) {
            assertFalse(CredentialService.CODE_PATTERN.matcher(bad).matches(), "should be rejected: " + bad);
        }
    }
}
