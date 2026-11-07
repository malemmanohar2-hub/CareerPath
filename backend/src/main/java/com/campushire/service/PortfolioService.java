package com.campushire.service;

import static com.campushire.service.ProfileService.blankToNull;

import com.campushire.dto.StudentDtos.CertificationRequest;
import com.campushire.dto.StudentDtos.CertificationResponse;
import com.campushire.dto.StudentDtos.InternshipRequest;
import com.campushire.dto.StudentDtos.InternshipResponse;
import com.campushire.dto.StudentDtos.ProjectRequest;
import com.campushire.dto.StudentDtos.ProjectResponse;
import com.campushire.dto.StudentDtos.SkillItem;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Certification;
import com.campushire.entity.Internship;
import com.campushire.entity.Project;
import com.campushire.entity.Skill;
import com.campushire.entity.StudentSkill;
import com.campushire.exception.ApiException;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.SkillRepository;
import com.campushire.repository.StudentSkillRepository;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Projects, certifications, internships and skills. Ownership rule: every row is looked up by (id, studentId)
 * where studentId comes from the logged-in user, so guessing another student's id just returns "not found".
 */
@Service
@RequiredArgsConstructor
public class PortfolioService {

    private static final int MAX_PROJECTS = 20;
    private static final int MAX_CERTIFICATIONS = 30;
    private static final int MAX_INTERNSHIPS = 20;
    private static final java.util.regex.Pattern SKILL_NAME = java.util.regex.Pattern.compile("^[A-Za-z0-9 .+#/&()-]{1,80}$");

    private final ProfileService profileService;
    private final ProjectRepository projects;
    private final CertificationRepository certifications;
    private final InternshipRepository internships;
    private final SkillRepository skills;
    private final StudentSkillRepository studentSkills;

    private Long studentId(Long userId) {
        return profileService.requireStudent(userId).getId();
    }

    private void refreshCompletion(Long userId) {
        profileService.recomputeCompletion(profileService.requireStudent(userId));
    }

    // ------------------------------------------------------------------ projects

    @Transactional(readOnly = true)
    public List<ProjectResponse> listProjects(Long userId) {
        return projects.findByStudentIdOrderByCreatedAtDesc(studentId(userId)).stream().map(PortfolioService::toResponse).toList();
    }

    @Transactional
    public ProjectResponse addProject(Long userId, ProjectRequest r) {
        Long sid = studentId(userId);
        if (projects.countByStudentId(sid) >= MAX_PROJECTS) {
            throw ApiException.badRequest("You can add at most " + MAX_PROJECTS + " projects.", null);
        }
        Project p = new Project();
        p.setStudentId(sid);
        apply(p, r);
        Project saved = projects.save(p);
        refreshCompletion(userId);
        return toResponse(saved);
    }

    @Transactional
    public ProjectResponse updateProject(Long userId, Long id, ProjectRequest r) {
        Project p = projects.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Project not found."));
        apply(p, r);
        return toResponse(p);
    }

    @Transactional
    public void deleteProject(Long userId, Long id) {
        Project p = projects.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Project not found."));
        projects.delete(p);
        projects.flush();
        refreshCompletion(userId);
    }

    private static void apply(Project p, ProjectRequest r) {
        requireOrder(r.startDate(), r.endDate());
        p.setTitle(r.title().trim());
        p.setDescription(r.description().trim());
        p.setTechStack(normalizeList(r.techStack()));
        p.setContribution(blankToNull(r.contribution()));
        p.setGithubUrl(blankToNull(r.githubUrl()));
        p.setLiveUrl(blankToNull(r.liveUrl()));
        p.setStartDate(r.startDate());
        p.setEndDate(r.endDate());
    }

    // ------------------------------------------------------------------ certifications

    @Transactional(readOnly = true)
    public List<CertificationResponse> listCertifications(Long userId) {
        return certifications.findByStudentIdOrderByIssueDateDescIdDesc(studentId(userId)).stream()
                .map(PortfolioService::toResponse).toList();
    }

    @Transactional
    public CertificationResponse addCertification(Long userId, CertificationRequest r) {
        Long sid = studentId(userId);
        if (certifications.countByStudentId(sid) >= MAX_CERTIFICATIONS) {
            throw ApiException.badRequest("You can add at most " + MAX_CERTIFICATIONS + " certifications.", null);
        }
        Certification c = new Certification();
        c.setStudentId(sid);
        apply(c, r);
        Certification saved = certifications.save(c);
        refreshCompletion(userId);
        return toResponse(saved);
    }

    @Transactional
    public CertificationResponse updateCertification(Long userId, Long id, CertificationRequest r) {
        Certification c = certifications.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Certification not found."));
        apply(c, r);
        return toResponse(c);
    }

    @Transactional
    public void deleteCertification(Long userId, Long id) {
        Certification c = certifications.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Certification not found."));
        certifications.delete(c);
        certifications.flush();
        refreshCompletion(userId);
    }

    private static void apply(Certification c, CertificationRequest r) {
        requireOrder(r.issueDate(), r.expiryDate(), "expiryDate", "Expiry date cannot be before the issue date.");
        c.setName(r.name().trim());
        c.setIssuer(r.issuer().trim());
        c.setIssueDate(r.issueDate());
        c.setExpiryDate(r.expiryDate());
        c.setCredentialUrl(blankToNull(r.credentialUrl()));
    }

    // ------------------------------------------------------------------ internships / experience

    @Transactional(readOnly = true)
    public List<InternshipResponse> listInternships(Long userId) {
        return internships.findByStudentIdOrderByStartDateDescIdDesc(studentId(userId)).stream()
                .map(PortfolioService::toResponse).toList();
    }

    @Transactional
    public InternshipResponse addInternship(Long userId, InternshipRequest r) {
        Long sid = studentId(userId);
        if (internships.countByStudentId(sid) >= MAX_INTERNSHIPS) {
            throw ApiException.badRequest("You can add at most " + MAX_INTERNSHIPS + " entries.", null);
        }
        Internship i = new Internship();
        i.setStudentId(sid);
        apply(i, r);
        Internship saved = internships.save(i);
        refreshCompletion(userId);
        return toResponse(saved);
    }

    @Transactional
    public InternshipResponse updateInternship(Long userId, Long id, InternshipRequest r) {
        Internship i = internships.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Entry not found."));
        apply(i, r);
        return toResponse(i);
    }

    @Transactional
    public void deleteInternship(Long userId, Long id) {
        Internship i = internships.findByIdAndStudentId(id, studentId(userId))
                .orElseThrow(() -> ApiException.notFound("Entry not found."));
        internships.delete(i);
        internships.flush();
        refreshCompletion(userId);
    }

    private static void apply(Internship i, InternshipRequest r) {
        requireOrder(r.startDate(), r.endDate());
        i.setCompanyName(r.companyName().trim());
        i.setRoleTitle(r.roleTitle().trim());
        i.setDescription(blankToNull(r.description()));
        i.setStartDate(r.startDate());
        i.setEndDate(r.endDate());
        i.setWorkExperience(r.workExperience());
    }

    // ------------------------------------------------------------------ skills

    @Transactional(readOnly = true)
    public List<SkillResponse> listSkills(Long userId) {
        return studentSkills.findViews(studentId(userId));
    }

    /** Replaces the student's whole skill list. Unknown names are added to the shared catalogue. */
    @Transactional
    public List<SkillResponse> replaceSkills(Long userId, List<SkillItem> items) {
        Long sid = studentId(userId);
        Map<String, String> wanted = new LinkedHashMap<>(); // lower-case name -> proficiency (first wins)
        Map<String, String> display = new LinkedHashMap<>();
        for (SkillItem item : items) {
            String name = item.name().trim().replaceAll("\\s+", " ");
            if (!SKILL_NAME.matcher(name).matches()) {
                throw ApiException.badRequest("Skill \"" + name + "\" contains unsupported characters.", "skills");
            }
            String key = name.toLowerCase(Locale.ROOT);
            wanted.putIfAbsent(key, item.proficiency());
            display.putIfAbsent(key, name);
        }
        studentSkills.deleteAllForStudent(sid);
        for (var e : wanted.entrySet()) {
            Skill skill = skills.findByNameIgnoreCase(display.get(e.getKey())).orElseGet(() -> {
                Skill s = new Skill();
                s.setName(display.get(e.getKey()));
                return skills.save(s);
            });
            studentSkills.save(new StudentSkill(sid, skill.getId(), e.getValue()));
        }
        studentSkills.flush();
        refreshCompletion(userId);
        return studentSkills.findViews(sid);
    }

    @Transactional(readOnly = true)
    public List<SkillResponse> searchCatalogue(String q) {
        String fragment = q == null ? "" : q.trim();
        return skills.findTop20ByNameContainingIgnoreCaseOrderByNameAsc(fragment).stream()
                .map(s -> new SkillResponse(s.getId(), s.getName(), s.getCategory(), null)).toList();
    }

    // ------------------------------------------------------------------ helpers + mappers

    private static void requireOrder(LocalDate start, LocalDate end) {
        requireOrder(start, end, "endDate", "End date cannot be before the start date.");
    }

    private static void requireOrder(LocalDate start, LocalDate end, String field, String message) {
        if (start != null && end != null && end.isBefore(start)) {
            throw ApiException.badRequest(message, field);
        }
    }

    /** "java ,  Spring Boot,,mysql" -> "java, Spring Boot, mysql" */
    static String normalizeList(String csv) {
        return java.util.Arrays.stream(csv.split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).distinct()
                .collect(java.util.stream.Collectors.joining(", "));
    }

    private static ProjectResponse toResponse(Project p) {
        return new ProjectResponse(p.getId(), p.getTitle(), p.getDescription(), p.getTechStack(), p.getContribution(),
                p.getGithubUrl(), p.getLiveUrl(), p.getStartDate(), p.getEndDate());
    }

    private static CertificationResponse toResponse(Certification c) {
        return new CertificationResponse(c.getId(), c.getName(), c.getIssuer(), c.getIssueDate(), c.getExpiryDate(),
                c.getCredentialUrl());
    }

    private static InternshipResponse toResponse(Internship i) {
        return new InternshipResponse(i.getId(), i.getCompanyName(), i.getRoleTitle(), i.getDescription(),
                i.getStartDate(), i.getEndDate(), i.isWorkExperience());
    }
}
