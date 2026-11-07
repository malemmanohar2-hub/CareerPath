package com.campushire.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Shapes of the advanced features: job match, skill insights, resume fit and placement certificates. */
public final class AdvancedDtos {

    private AdvancedDtos() {}

    // ------------------------------------------------------------------ job match

    public record MatchSkill(String name, boolean required) {}

    /** verdict: STRONG, GOOD, PARTIAL or LOW. eligibility: ELIGIBLE, NOT_ELIGIBLE or NOT_VERIFIED. */
    public record JobMatch(Long jobId, int score, String verdict, List<MatchSkill> matched, List<MatchSkill> missing,
                           List<MatchSkill> bonus, String eligibility, String headline, List<String> tips,
                           List<String> practiceTopics) {}

    // ------------------------------------------------------------------ skill insights

    public record DemandSkill(String skill, int jobs, boolean have) {}

    public record SkillCount(String skill, int jobs) {}

    public record SkillInsights(int openJobs, int yourSkillCount, List<DemandSkill> inDemand, List<SkillCount> gaps,
                                List<SkillCount> strengths) {}

    // ------------------------------------------------------------------ resume fit

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record JobFit(Long jobId, String jobTitle, String company, int score, List<String> keywordsFound,
                         List<String> keywordsMissing, List<String> advice) {}

    // ------------------------------------------------------------------ certificates

    /** The student's own view; packageLpa is only ever filled here, never on the public verification. */
    public record CertificateView(String code, String studentName, String college, String department, String company,
                                  String role, BigDecimal packageLpa, LocalDate joiningDate, Instant issuedAt, String verifyUrl) {}

    /** What anyone holding a code may see. No package, email, phone or ids. */
    public record PublicVerification(boolean valid, String studentName, String college, String department, String company,
                                     String role, Instant issuedAt) {}
}
