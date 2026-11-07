package com.campushire.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class EmailLayoutTest {

    @Test
    void wrapsTheMessageInTheBrandedLayoutWithTheSubjectAsHeading() {
        String html = EmailLayout.html("You have a job offer", "Dear Asha,\n\nCongratulations!", null);
        assertTrue(html.contains("<h1"));
        assertTrue(html.contains("You have a job offer"));
        assertTrue(html.contains("Campus<span"));
        assertTrue(html.contains("<p style=\"margin:0 0 16px;line-height:1.6;\">Dear Asha,</p>"));
        assertTrue(html.contains(">Congratulations!</p>"));
    }

    @Test
    void escapesMarkupSoABodyCanNeverInjectHtmlOrScript() {
        String html = EmailLayout.html("<script>alert(1)</script>", "Hi <img src=x onerror=alert(1)> & \"friends\" <script>steal()</script>", null);
        assertFalse(html.contains("<script>"));
        assertFalse(html.contains("<img"));
        assertTrue(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
        assertTrue(html.contains("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;friends&quot;"));
    }

    @Test
    void turnsPlainWebAddressesIntoLinks() {
        String html = EmailLayout.html("S", "Open https://campus.example/student/offers now", null);
        assertTrue(html.contains("<a href=\"https://campus.example/student/offers\""));
    }

    @Test
    void leavesTrailingPunctuationOutsideTheLink() {
        String html = EmailLayout.html("S", "Visit https://campus.example/x. Or (https://campus.example/y), thanks!", null);
        assertTrue(html.contains("<a href=\"https://campus.example/x\" style=\"color:#1b75c4;\">https://campus.example/x</a>."));
        assertTrue(html.contains("href=\"https://campus.example/y\""));
        assertTrue(html.contains("</a>),"));
    }

    @Test
    void aQuoteRightAfterAnAddressDoesNotBecomePartOfTheLink() {
        String html = EmailLayout.html("S", "Go to \"https://campus.example/a\" please", null);
        assertTrue(html.contains("href=\"https://campus.example/a\""));
        assertFalse(html.contains("href=\"https://campus.example/a&quot;"));
    }

    @Test
    void neverLinksNonWebSchemes() {
        String html = EmailLayout.html("S", "javascript:alert(1) and data:text/html,x and ftp://x.example", null);
        assertFalse(html.contains("<a href=\"javascript"));
        assertFalse(html.contains("<a href=\"data"));
        assertFalse(html.contains("<a href=\"ftp"));
    }

    @Test
    void ampersandsInAddressesStayValidHtml() {
        String html = EmailLayout.html("S", "See https://campus.example/p?a=1&b=2 today", null);
        assertTrue(html.contains("href=\"https://campus.example/p?a=1&amp;b=2\""));
    }

    @Test
    void addsAnOpenButtonOnlyWhenThereIsAPage() {
        assertTrue(EmailLayout.html("S", "Hi", "https://campus.example/student/offers").contains(">Open CampusHire</a>"));
        assertFalse(EmailLayout.html("S", "Hi", null).contains("Open CampusHire"));
    }

    @Test
    void theButtonAddressIsEscapedToo() {
        String html = EmailLayout.html("S", "Hi", "https://campus.example/\"onmouseover=\"x");
        assertFalse(html.contains("\"onmouseover=\""));
    }

    @Test
    void keepsLineBreaksWithinAParagraph() {
        String html = EmailLayout.html("S", "Package: 8 LPA\nLocation: Pune", null);
        assertTrue(html.contains("Package: 8 LPA<br>Location: Pune"));
    }

    @Test
    void copesWithAnEmptyOrMissingBody() {
        assertTrue(EmailLayout.html("S", "", null).contains("<h1"));
        assertTrue(EmailLayout.html("S", null, null).contains("<h1"));
    }

    // ---------------------------------------------------------------- retry policy

    @Test
    void waitsLongerAfterEveryFailure() {
        assertEquals(Duration.ofMinutes(5), EmailSender.backoff(1));
        assertEquals(Duration.ofMinutes(15), EmailSender.backoff(2));
        assertEquals(Duration.ofHours(1), EmailSender.backoff(3));
        assertEquals(Duration.ofHours(4), EmailSender.backoff(4));
        assertTrue(EmailSender.backoff(4).compareTo(EmailSender.backoff(1)) > 0);
    }

    @Test
    void givesUpAfterTheMaximumNumberOfAttempts() {
        for (int attempts = 1; attempts < EmailSender.MAX_ATTEMPTS; attempts++) {
            assertEquals(com.campushire.entity.enums.EmailStatus.FAILED, EmailSender.failureStatus(attempts, true));
        }
        assertEquals(com.campushire.entity.enums.EmailStatus.DEAD, EmailSender.failureStatus(EmailSender.MAX_ATTEMPTS, true));
        assertEquals(com.campushire.entity.enums.EmailStatus.DEAD, EmailSender.failureStatus(EmailSender.MAX_ATTEMPTS + 3, true));
    }

    @Test
    void anEmailWhoseTextIsNotStoredIsNeverRetried() {
        assertEquals(com.campushire.entity.enums.EmailStatus.DEAD, EmailSender.failureStatus(1, false));
    }
}
