package com.campushire.entity.enums;

/** What a recruiter can weigh when reviewing applicants. Scores are advisory and never change a status by themselves. */
public enum ReviewCriterion {
    RELEVANT_SKILLS("Relevant skills", 40, true),
    PROJECT_RELEVANCE("Project relevance", 25, true),
    INTERNSHIP_EXPERIENCE("Internships and experience", 15, true),
    ASSESSMENT_PERFORMANCE("Assessment performance", 0, false),   // only ever entered by the recruiter
    RESUME_COMPLETENESS("Profile and resume completeness", 20, true);

    private final String label;
    private final int defaultWeight;
    private final boolean autoScored;

    ReviewCriterion(String label, int defaultWeight, boolean autoScored) {
        this.label = label;
        this.defaultWeight = defaultWeight;
        this.autoScored = autoScored;
    }

    public String label() { return label; }
    public int defaultWeight() { return defaultWeight; }
    public boolean autoScored() { return autoScored; }
}
