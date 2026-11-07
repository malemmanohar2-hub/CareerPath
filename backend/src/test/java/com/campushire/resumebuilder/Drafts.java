package com.campushire.resumebuilder;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import java.util.List;

/** Ready-made drafts for tests. */
public final class Drafts {

    private Drafts() {}

    public static final String SUMMARY = "Final-year Information Technology student who enjoys building reliable backend services in Java and Spring Boot. "
            + "Comfortable with SQL, REST design and automated testing, and keen to grow as a software engineer on real production systems.";

    /** A draft that should review as STRONG. */
    public static ResumeDraft strong(String template, String name) {
        return new ResumeDraft(template,
                new Personal(name, "Backend developer", "asha@college.edu", "9876543210", "Hyderabad",
                        List.of(new Link("GitHub", "https://github.com/asha"))),
                SUMMARY,
                List.of(new Education("Test College of Engineering", "B.Tech", "Information Technology", "2022", "2026", "8.4 CGPA")),
                List.of(new SkillGroup("Languages", List.of("Java", "Python", "SQL")),
                        new SkillGroup("Frameworks", List.of("Spring Boot", "React", "JUnit"))),
                List.of(new ProjectEntry("Placement Tracker", "Java, Spring Boot, MySQL", "https://github.com/asha/tracker",
                                List.of("Built a REST API serving 200 students with role-based access",
                                        "Reduced report generation time by 40% using indexed SQL queries",
                                        "Designed automated tests covering 85% of the service layer",
                                        "Documented the API with examples so new teammates could contribute within a day")),
                        new ProjectEntry("Chat Assistant", "Python, React", "",
                                List.of("Developed a study assistant that answered 500 questions in testing",
                                        "Implemented streaming responses to cut perceived latency"))),
                List.of(new ExperienceEntry("Acme Software", "Software Intern", "Jun 2025", "Aug 2025",
                        List.of("Automated 3 manual deployment steps, saving 2 hours a week",
                                "Fixed 12 production bugs across the billing module",
                                "Collaborated with two senior engineers to review code and improve release quality"))),
                List.of(new CertificationEntry("SQL Fundamentals", "Coursera", "2025")),
                List.of("Winner, college hackathon 2025", "Solved 300+ coding problems"));
    }

    /** Only a name: no content. */
    public static ResumeDraft nameOnly(String name) {
        return new ResumeDraft("classic", new Personal(name, "", "", "", "", List.of()), "", List.of(), List.of(), List.of(), List.of(),
                List.of(), List.of());
    }
}
