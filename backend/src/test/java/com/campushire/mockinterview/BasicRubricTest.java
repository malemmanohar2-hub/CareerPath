package com.campushire.mockinterview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.mockinterview.BasicRubric.Evaluation;
import com.campushire.mockinterview.BasicRubric.NonAnswer;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The BASIC rubric: scores must follow real quality (good > average > bad) and the feedback must be specific and never quote the answer. */
class BasicRubricTest {

    private static final MockInterviewBank BANK = new MockInterviewBank(new ObjectMapper());

    private static InterviewQuestion q(String id) {
        return BANK.all().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    private static int score(String id, String answer) {
        return BasicRubric.evaluate(q(id), answer).score();
    }

    private static String joined(Evaluation e) {
        return String.join(" | ", e.strengths()) + " || " + String.join(" | ", e.improvements());
    }

    // ---------------------------------------------------------------- sample answers

    static final String HR_GOOD = "I am a final-year Information Technology student at Test College with a strong interest in backend "
            + "development. Over the last two years I built three projects in Java and Spring Boot, including a placement tracker that "
            + "about 200 students used, and I completed a summer internship where I fixed bugs in a billing module. I enjoy solving "
            + "problems and learning quickly, because that is how I picked up SQL and Git. I want to start my career in a role where I "
            + "can contribute to real products and keep growing as an engineer, which is why this position at your company excites me.";
    static final String HR_AVERAGE = "I am a final year student studying IT. I know Java and SQL and I have done a few projects. "
            + "I want a job in a good company where I can learn.";
    static final String HR_WEAK = "I am a student. I like computers and I want a job.";

    static final String BEH_GOOD = "During my third-year project at college, our team of four had to build a placement tracker in six "
            + "weeks, and one teammate left halfway. My task was to take over the backend. I split the remaining work into weekly goals, "
            + "learned Spring Boot over a weekend and asked a senior for a code review. As a result we delivered on time, the app was used "
            + "by 200 students, and I learned to break big problems into small steps.";
    static final String BEH_AVERAGE = "In my college project we had a problem with the database. We discussed it as a team and fixed "
            + "it. The project was completed and the teacher liked it.";
    static final String BEH_WEAK = "We worked together and it was good. Teamwork is important in life.";

    static final String TECH_GOOD = "A HashMap stores entries in an array of buckets. When you call put, Java computes the hashCode of the "
            + "key, maps it to a bucket index and stores the entry there. If two keys land in the same bucket that is a collision, and the "
            + "entries are kept in a linked list that turns into a tree when it gets long, and equals() is used to find the exact key. "
            + "When the load factor of 0.75 is crossed the table is resized to double its size and the entries are redistributed. "
            + "Because of this, get and put are O(1) on average, for example when looking up a student by roll number.";
    static final String TECH_AVERAGE = "HashMap stores key value pairs. It uses the hash of the key to find the value quickly, and it "
            + "is faster than searching a list.";
    static final String TECH_WEAK = "It is a class in Java that is used to store things. I think it is like an array maybe.";

    // ---------------------------------------------------------------- monotone with quality

    @Test
    void hrScoresFollowQuality() {
        int good = score("HR-01", HR_GOOD);
        int average = score("HR-01", HR_AVERAGE);
        int weak = score("HR-01", HR_WEAK);
        assertTrue(good >= 7, "good " + good);
        assertTrue(average >= 3 && average <= 6, "average " + average);
        assertTrue(weak <= 3, "weak " + weak);
        assertTrue(good > average && average > weak, good + " " + average + " " + weak);
    }

    @Test
    void behaviouralScoresFollowQuality() {
        int good = score("BEH-01", BEH_GOOD);
        int average = score("BEH-01", BEH_AVERAGE);
        int weak = score("BEH-01", BEH_WEAK);
        assertTrue(good >= 7, "good " + good);
        assertTrue(average >= 3 && average <= 6, "average " + average);
        assertTrue(weak <= 3, "weak " + weak);
        assertTrue(good > average && average > weak, good + " " + average + " " + weak);
    }

    @Test
    void technicalScoresFollowQuality() {
        int good = score("TECH-JAVA-01", TECH_GOOD);
        int average = score("TECH-JAVA-01", TECH_AVERAGE);
        int weak = score("TECH-JAVA-01", TECH_WEAK);
        assertTrue(good >= 7, "good " + good);
        assertTrue(average >= 3 && average <= 6, "average " + average);
        assertTrue(weak <= 3, "weak " + weak);
        assertTrue(good > average && average > weak, good + " " + average + " " + weak);
    }

    @Test
    void improvingTheSameBehaviouralAnswerStepByStepNeverLowersTheScore() {
        String[] steps = {
                "We worked together and it was good.",
                "In my college project we had a problem. We worked together and fixed it.",
                "In my college project we had a problem with the database. I asked a senior, we fixed it and the project was completed.",
                "In my college project our team had to build a tracker in six weeks. My task was the database. I asked a senior for help, "
                        + "I wrote the queries and I tested them. As a result the project was completed on time.",
                BEH_GOOD};
        int previous = -1;
        for (String step : steps) {
            int s = score("BEH-01", step);
            assertTrue(s >= previous, "score dropped from " + previous + " to " + s + " at: " + step.length() + " chars");
            previous = s;
        }
        assertTrue(previous >= 7);
    }

    @Test
    void addingTechnicalVocabularyNeverLowersTheScore() {
        String[] steps = {
                "It stores things.",
                "A HashMap stores key value pairs and uses hashing to find them.",
                "A HashMap stores key value pairs in buckets. It uses the hashCode of the key to choose the bucket, for example for a roll number.",
                "A HashMap stores key value pairs in buckets. It uses the hashCode of the key to choose the bucket, and equals() to find the "
                        + "exact key. If two keys share a bucket that is a collision, kept in a linked list. When the load factor is crossed "
                        + "the table is resized, so get and put are O(1) on average, for example when looking up a student by roll number.",
                TECH_GOOD};
        int previous = -1;
        for (String step : steps) {
            int s = score("TECH-JAVA-01", step);
            assertTrue(s >= previous, "score dropped from " + previous + " to " + s);
            previous = s;
        }
    }

    // ---------------------------------------------------------------- length band

    @Test
    void lengthRatioRewardsTheGoodBandAndPenalisesRambling() {
        assertEquals(0.0, BasicRubric.lengthRatio(2), 1e-9);
        assertTrue(BasicRubric.lengthRatio(20) < BasicRubric.lengthRatio(35));
        assertEquals(1.0, BasicRubric.lengthRatio(40), 1e-9);
        assertEquals(1.0, BasicRubric.lengthRatio(180), 1e-9);
        assertTrue(BasicRubric.lengthRatio(240) < 1.0);
        assertTrue(BasicRubric.lengthRatio(240) > BasicRubric.lengthRatio(400) - 1e-9);
        assertEquals(0.5, BasicRubric.lengthRatio(500), 1e-9);
    }

    @Test
    void veryShortAnswersAreCappedWhateverTheyContain() {
        assertTrue(score("TECH-JAVA-01", "HashMap uses hashCode buckets collision equals load factor resize.") <= 4);
        assertTrue(score("HR-01", "I am a student who built projects in Java because I want to learn.") <= 4);
    }

    @Test
    void anOverlongAnswerLosesPointsAndIsToldToTrim() {
        StringBuilder sb = new StringBuilder(BEH_GOOD);
        String[] more = {
                " Earlier that semester I had also joined the coding club, where Priya and Karthik taught me how to review pull requests properly.",
                " Later I presented the tracker at the department fest, answered questions from two professors and wrote a short report for the placement cell.",
                " In the holidays I rewrote the login module with better validation, added unit tests with JUnit and documented the setup steps in the readme.",
                " The next semester I mentored three juniors who joined the same project and showed them how we split tasks, track bugs and deploy builds.",
                " During the final review our guide asked about security, so I studied password hashing, added rate limiting and explained the design in detail.",
                " Looking back I would also have started the documentation earlier, kept a weekly log of decisions and asked for feedback from users sooner.",
                " Meanwhile I kept practising data structures every evening on a coding platform and solved about ninety problems before the campus drive.",
                " On weekends I volunteered at a school near the campus, where I taught basic computer skills to children and prepared simple worksheets for every class.",
                " I also took an online course on databases, finished all the assignments in four weeks and applied what I learned to redesign the tables of the tracker.",
                " Finally I wrote a long reflection for my mentor about each decision we made, the alternatives we rejected and the lessons that we want to carry into future projects."};
        for (String s : more) {
            sb.append(s);
        }
        Evaluation longOne = BasicRubric.evaluate(q("BEH-01"), sb.toString());
        Evaluation good = BasicRubric.evaluate(q("BEH-01"), BEH_GOOD);
        assertTrue(longOne.score() < good.score(), longOne.score() + " vs " + good.score());
        assertTrue(joined(longOne).contains("is long"), joined(longOne));
        assertTrue(joined(good).contains("Good length"), joined(good));
    }

    // ---------------------------------------------------------------- STAR, specifics, ownership, filler

    @Test
    void behaviouralAnswerWithoutAResultIsToldToAddOneWithANumber() {
        Evaluation e = BasicRubric.evaluate(q("BEH-01"), "During my college project, our team had to build a tracker. My task was the backend. "
                + "I split the work into weekly goals, learned Spring Boot and asked a senior to review my code.");
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("Result")), joined(e));
    }

    @Test
    void completeStarAnswerIsPraisedForTheStructure() {
        Evaluation e = BasicRubric.evaluate(q("BEH-01"), BEH_GOOD);
        assertTrue(e.strengths().stream().anyMatch(s -> s.contains("STAR")), joined(e));
    }

    @Test
    void onlyWeWithoutIIsToldToOwnTheActions() {
        String weOnly = "During our college project we had to build a tracker in six weeks. Our task was the backend. We split the work, "
                + "we learned Spring Boot and we asked our seniors to review it. As a result we delivered it on time to 200 students "
                + "and our team learned a lot about planning together.";
        Evaluation e = BasicRubric.evaluate(q("BEH-01"), weOnly);
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("\"I\"")), joined(e));
        assertTrue(BasicRubric.evaluate(q("BEH-01"), BEH_GOOD).strengths().stream().anyMatch(s -> s.contains("personally")));
    }

    @Test
    void hedgingAndFillerWordsCostPointsAndAreNamed() {
        String hedgy = "Basically, I think maybe in my college project we kind of had a problem, you know, and actually I just sort of "
                + "tried stuff and I guess probably it worked, honestly, so yeah, whatever, and I think maybe it was fine, basically, "
                + "I mean, literally just stuff and so on, I guess, and it was kind of done, you know, in the project at college.";
        Evaluation e = BasicRubric.evaluate(q("BEH-01"), hedgy);
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("hedging")), joined(e));
        assertTrue(e.score() <= 5, "score " + e.score());
        // the same story told without the filler scores clearly higher
        Evaluation clean = BasicRubric.evaluate(q("BEH-01"), "In my college project our team had a problem with the database. I asked a senior, "
                + "I fixed the queries and I tested them. As a result the project was completed on time for the final review.");
        assertTrue(clean.score() > e.score(), clean.score() + " vs " + e.score());
    }

    @Test
    void anAnswerWithNoNumbersIsToldToAddOne() {
        Evaluation e = BasicRubric.evaluate(q("HR-01"), HR_AVERAGE);
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("number")), joined(e));
        assertTrue(BasicRubric.evaluate(q("HR-01"), HR_GOOD).strengths().stream().anyMatch(s -> s.contains("numbers")));
    }

    // ---------------------------------------------------------------- technical domain vocabulary

    @Test
    void aTechnicalAnswerWithoutTheTopicsVocabularyIsCappedLow() {
        String longButOffTopic = "Programming is a very important skill for every student today and I practise it daily. "
                + "I always write clean code, test it carefully, and keep learning new things so that I can build good software for "
                + "many users. For example, in my project I wrote a login page and a dashboard because teams need working products. "
                + "However, I believe that practice and patience are the most useful habits for any developer who wants to grow.";
        Evaluation e = BasicRubric.evaluate(q("TECH-JAVA-01"), longButOffTopic);
        assertTrue(e.score() <= 2, "score " + e.score());
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("core terms")), joined(e));
    }

    @Test
    void technicalFeedbackNamesMissingTermsAndGivesAModelAnswerOutline() {
        Evaluation e = BasicRubric.evaluate(q("TECH-JAVA-01"), TECH_AVERAGE);
        assertTrue(e.improvements().stream().anyMatch(s -> s.contains("key ideas") || s.contains("core terms")), joined(e));
        assertNotNull(e.sampleAnswer());
        assertTrue(e.sampleAnswer().startsWith("A strong answer covers: 1)"), e.sampleAnswer());
        assertTrue(e.sampleAnswer().contains("hashCode"));
    }

    @Test
    void nonTechnicalQuestionsHaveNoSampleAnswerInBasicMode() {
        assertNull(BasicRubric.evaluate(q("HR-01"), HR_GOOD).sampleAnswer());
        assertNull(BasicRubric.evaluate(q("BEH-01"), BEH_GOOD).sampleAnswer());
    }

    // ---------------------------------------------------------------- non-answers

    @Test
    void iDontKnowScoresLowButHonestyIsAcknowledged() {
        for (String a : new String[] {"I don't know", "idk", "no idea", "I do not know this one", "Not sure", "pass"}) {
            Evaluation e = BasicRubric.evaluate(q("TECH-JAVA-01"), a);
            assertEquals(NonAnswer.DONT_KNOW, BasicRubric.nonAnswer(q("TECH-JAVA-01"), a), a);
            assertEquals(1, e.score(), a);
            assertFalse(e.strengths().isEmpty());
            assertNotNull(e.sampleAnswer());
        }
    }

    @Test
    void repeatedCharactersAndKeyMashingScoreZero() {
        for (String a : new String[] {"aaaaaaaaaaaaaaaa", "asdf asdf asdf", "hhhhhhhh jjjjjjjj kkkkkk", "qwerty zxcvbn", "!!!!!!!! ?????",
                "blah blah blah blah blah blah blah blah", "xkcd bcdf ghjk lmnp", "........", "12345 67890 11111"}) {
            assertEquals(NonAnswer.GIBBERISH, BasicRubric.nonAnswer(q("HR-01"), a), a);
            assertEquals(0, BasicRubric.evaluate(q("HR-01"), a).score(), a);
        }
    }

    @Test
    void copyingTheQuestionScoresZero() {
        InterviewQuestion question = q("BEH-01");
        assertEquals(NonAnswer.COPY, BasicRubric.nonAnswer(question, question.text()));
        assertEquals(0, BasicRubric.evaluate(question, question.text()).score());
        assertEquals(0, BasicRubric.evaluate(question, "Tell me about a time you worked in a team to solve a difficult problem?").score());
    }

    @Test
    void aShortButRealAnswerIsNotMistakenForANonAnswer() {
        assertEquals(NonAnswer.NONE, BasicRubric.nonAnswer(q("TECH-OS-01"), "A thread shares the memory of its process, a process has its own."));
        assertEquals(NonAnswer.NONE, BasicRubric.nonAnswer(q("TECH-DSA-02"), "Pass over the sorted array, halving the range, O(log n)."));
        assertEquals(NonAnswer.NONE, BasicRubric.nonAnswer(q("HR-01"), BEH_GOOD));
        assertEquals(NonAnswer.NONE, BasicRubric.nonAnswer(q("TECH-JAVA-01"), TECH_GOOD));
    }

    // ---------------------------------------------------------------- feedback hygiene

    @Test
    void feedbackNeverQuotesTheAnswerAndIsBounded() {
        String secret = "ZEBRAQUOKKA-12345-ROLLNO";
        for (String id : new String[] {"HR-01", "BEH-01", "TECH-JAVA-01"}) {
            for (String a : new String[] {secret, "I built " + secret + " in Java.", "idk " + secret, HR_GOOD + " " + secret}) {
                Evaluation e = BasicRubric.evaluate(q(id), a);
                assertFalse(joined(e).toLowerCase().contains("zebraquokka"), joined(e));
                assertTrue(e.score() >= 0 && e.score() <= 10);
                assertTrue(e.strengths().size() <= 4 && e.improvements().size() <= 3);
                assertFalse(e.improvements().isEmpty());
            }
        }
    }

    @Test
    void theRubricIsDeterministic() {
        Evaluation a = BasicRubric.evaluate(q("TECH-JAVA-01"), TECH_AVERAGE);
        Evaluation b = BasicRubric.evaluate(q("TECH-JAVA-01"), TECH_AVERAGE);
        assertEquals(a, b);
    }

    @Test
    void wordsAreCountedAcrossPunctuationAndLineBreaks() {
        assertEquals(List.of("one", "two", "three", "o"), BasicRubric.words("one, two\nthree. o"));
    }

    @Test
    void unicodeAndEmojiDoNotBreakTheRubric() {
        Evaluation e = BasicRubric.evaluate(q("HR-01"), "मैं एक छात्र हूँ और मुझे सीखना पसंद है 😀😀 because I want to learn Java and contribute to the team in this role.");
        assertTrue(e.score() >= 0 && e.score() <= 10);
    }
}
