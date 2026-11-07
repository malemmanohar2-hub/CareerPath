package com.campushire.resumebuilder;

import com.campushire.dto.ResumeBuilderDtos.CertificationEntry;
import com.campushire.dto.ResumeBuilderDtos.Education;
import com.campushire.dto.ResumeBuilderDtos.ExperienceEntry;
import com.campushire.dto.ResumeBuilderDtos.Link;
import com.campushire.dto.ResumeBuilderDtos.Personal;
import com.campushire.dto.ResumeBuilderDtos.ProjectEntry;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.SkillGroup;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.AcademicRecord;
import com.campushire.entity.Certification;
import com.campushire.entity.Internship;
import com.campushire.entity.Project;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.repository.AcademicRecordRepository;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.StudentSkillRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.ProfileService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Builds a draft from the student's own profile data. Only reads; never touches a saved draft. */
@Component
@RequiredArgsConstructor
public class ResumeDraftPrefiller {

    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);
    private static final Map<String, String> CATEGORY_LABELS = Map.of(
            "LANGUAGE", "Languages", "FRAMEWORK", "Frameworks", "DATABASE", "Databases", "TOOL", "Tools",
            "CLOUD", "Cloud", "SOFT", "Soft skills", "OTHER", "Other");
    private static final List<String> CATEGORY_ORDER = List.of("LANGUAGE", "FRAMEWORK", "DATABASE", "TOOL", "CLOUD", "SOFT", "OTHER");

    private final ProfileService profileService;
    private final UserRepository users;
    private final StudentSkillRepository studentSkills;
    private final ProjectRepository projects;
    private final CertificationRepository certifications;
    private final InternshipRepository internships;
    private final AcademicRecordRepository academics;

    @Transactional(readOnly = true)
    public ResumeDraft prefill(Long userId) {
        StudentProfile p = profileService.requireStudent(userId);
        User u = users.findById(userId).orElseThrow();

        List<Link> links = new ArrayList<>();
        if (p.getGithubUrl() != null) {
            links.add(new Link("GitHub", p.getGithubUrl()));
        }
        if (p.getLinkedinUrl() != null) {
            links.add(new Link("LinkedIn", p.getLinkedinUrl()));
        }
        Personal personal = new Personal(u.getFullName(), "", u.getEmail(), u.getPhone() == null ? "" : u.getPhone(),
                p.getAddress() == null ? "" : p.getAddress(), links);

        ResumeDraft draft = new ResumeDraft("classic", personal, p.getSummary() == null ? "" : p.getSummary(),
                education(p), skills(p), projects(p), experience(p), certifications(p), lines(p.getAchievements()));
        return ResumeDraftSanitizer.lenient(draft);
    }

    private List<Education> education(StudentProfile p) {
        List<Education> out = new ArrayList<>();
        String grade = p.getCgpa() == null ? "" : p.getCgpa().stripTrailingZeros().toPlainString() + " CGPA";
        String institution = p.getCollegeName() == null ? "" : p.getCollegeName();
        if (p.getUniversity() != null && !p.getUniversity().isBlank()) {
            institution = institution.isEmpty() ? p.getUniversity() : institution + ", " + p.getUniversity();
        }
        out.add(new Education(institution, "", p.getDepartment() == null ? "" : p.getDepartment(), "",
                p.getGraduationYear() == null ? "" : String.valueOf(p.getGraduationYear()), grade));
        for (AcademicRecord a : academics.findByStudentIdOrderByYearOfPassDescIdDesc(p.getId())) {
            String degree = switch (a.getLevel()) {
                case "TENTH" -> "Class X";
                case "TWELFTH" -> "Class XII";
                case "DIPLOMA" -> "Diploma";
                default -> null; // the current degree is already the first entry
            };
            if (degree != null) {
                out.add(new Education(a.getInstitution(), degree, a.getBoard() == null ? "" : a.getBoard(), "",
                        a.getYearOfPass() == null ? "" : String.valueOf(a.getYearOfPass()), score(a.getScore(), a.getScoreScale())));
            }
        }
        return out;
    }

    private static String score(BigDecimal score, String scale) {
        String v = score.stripTrailingZeros().toPlainString();
        return switch (scale) {
            case "PERCENTAGE" -> v + "%";
            case "CGPA4" -> v + "/4 CGPA";
            default -> v + " CGPA";
        };
    }

    private List<SkillGroup> skills(StudentProfile p) {
        Map<String, List<String>> byCategory = new LinkedHashMap<>();
        for (SkillResponse s : studentSkills.findViews(p.getId())) {
            byCategory.computeIfAbsent(s.category() == null ? "OTHER" : s.category(), k -> new ArrayList<>()).add(s.name());
        }
        List<SkillGroup> out = new ArrayList<>();
        for (String cat : CATEGORY_ORDER) {
            List<String> items = byCategory.remove(cat);
            if (items != null) {
                out.add(new SkillGroup(CATEGORY_LABELS.get(cat), items));
            }
        }
        byCategory.values().forEach(items -> out.add(new SkillGroup("Skills", items)));
        return out;
    }

    private List<ProjectEntry> projects(StudentProfile p) {
        List<ProjectEntry> out = new ArrayList<>();
        for (Project pr : projects.findByStudentIdOrderByCreatedAtDesc(p.getId())) {
            List<String> bullets = new ArrayList<>(bullets(pr.getDescription()));
            bullets.addAll(bullets(pr.getContribution()));
            String link = pr.getGithubUrl() != null ? pr.getGithubUrl() : pr.getLiveUrl() == null ? "" : pr.getLiveUrl();
            out.add(new ProjectEntry(pr.getTitle(), pr.getTechStack(), link, bullets));
        }
        return out;
    }

    private List<ExperienceEntry> experience(StudentProfile p) {
        List<ExperienceEntry> out = new ArrayList<>();
        for (Internship i : internships.findByStudentIdOrderByStartDateDescIdDesc(p.getId())) {
            out.add(new ExperienceEntry(i.getCompanyName(), i.getRoleTitle(), month(i.getStartDate()),
                    i.getEndDate() == null ? "Present" : month(i.getEndDate()), bullets(i.getDescription())));
        }
        return out;
    }

    private List<CertificationEntry> certifications(StudentProfile p) {
        List<CertificationEntry> out = new ArrayList<>();
        for (Certification c : certifications.findByStudentIdOrderByIssueDateDescIdDesc(p.getId())) {
            out.add(new CertificationEntry(c.getName(), c.getIssuer(), c.getIssueDate() == null ? "" : String.valueOf(c.getIssueDate().getYear())));
        }
        return out;
    }

    private static String month(LocalDate d) {
        return d == null ? "" : MONTH.format(d);
    }

    /** Lines of free text (leading bullet marks removed). */
    static List<String> lines(String text) {
        List<String> out = new ArrayList<>();
        if (text == null) {
            return out;
        }
        for (String line : text.split("[\\r\\n]+")) {
            String s = line.replaceFirst("^\\s*[-*\\u2022\\u25CF\\u00B7]+\\s*", "").trim();
            if (!s.isEmpty()) {
                out.add(s);
            }
        }
        return out;
    }

    /** Free text to bullet-sized pieces: by line, and each line by sentence. */
    static List<String> bullets(String text) {
        List<String> out = new ArrayList<>();
        for (String line : lines(text)) {
            for (String sentence : line.split("(?<=[.!?])\\s+")) {
                String s = sentence.trim();
                if (!s.isEmpty()) {
                    out.add(s);
                }
            }
        }
        return out.size() > 4 ? new ArrayList<>(out.subList(0, 4)) : out;
    }
}
