package com.campushire.notification;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Wraps a plain-text email body in the CampusHire HTML layout. The text is escaped FIRST and only then are plain
 * http(s) addresses turned into links, so a body can never inject markup or script.
 */
public final class EmailLayout {

    /** Runs on already-escaped text, so an escaped quote or bracket (&quot; &#39; &lt; &gt;) ends the link. */
    private static final Pattern URL = Pattern.compile("https?://(?:(?!&quot;|&#39;|&lt;|&gt;)[^\\s<>\"'])+");

    private EmailLayout() {}

    public static String html(String subject, String body, String buttonUrl) {
        StringBuilder paragraphs = new StringBuilder();
        for (String block : (body == null ? "" : body).trim().split("\\n{2,}")) {
            if (block.isBlank()) {
                continue;
            }
            paragraphs.append("<p style=\"margin:0 0 16px;line-height:1.6;\">")
                    .append(linkify(escape(block.trim())).replace("\n", "<br>")).append("</p>");
        }
        String button = buttonUrl == null ? "" : "<p style=\"margin:24px 0 8px;\"><a href=\"" + escape(buttonUrl)
                + "\" style=\"background:#1b75c4;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;"
                + "font-weight:600;display:inline-block;\">Open CampusHire</a></p>";
        return "<!doctype html><html><body style=\"margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1e293b;\">"
                + "<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\"><tr><td align=\"center\" style=\"padding:24px 12px;\">"
                + "<table role=\"presentation\" width=\"600\" cellspacing=\"0\" cellpadding=\"0\" style=\"max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;\">"
                + "<tr><td style=\"background:#14223d;color:#ffffff;padding:18px 28px;font-size:20px;font-weight:700;\">Campus<span style=\"color:#5cb3f5;\">Hire</span></td></tr>"
                + "<tr><td style=\"padding:28px;\"><h1 style=\"margin:0 0 18px;font-size:20px;color:#14223d;\">" + escape(subject) + "</h1>"
                + paragraphs + button + "</td></tr>"
                + "<tr><td style=\"padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px;\">You received this email because of activity on your CampusHire account.</td></tr>"
                + "</table></td></tr></table></body></html>";
    }

    static String escape(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    private static String linkify(String escaped) {
        Matcher m = URL.matcher(escaped);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String url = m.group();
            // trailing punctuation belongs to the sentence, not the link
            String trail = "";
            while (!url.isEmpty() && ".,;:!?)".indexOf(url.charAt(url.length() - 1)) >= 0) {
                trail = url.charAt(url.length() - 1) + trail;
                url = url.substring(0, url.length() - 1);
            }
            m.appendReplacement(out, Matcher.quoteReplacement("<a href=\"" + url + "\" style=\"color:#1b75c4;\">" + url + "</a>" + trail));
        }
        m.appendTail(out);
        return out.toString();
    }
}
