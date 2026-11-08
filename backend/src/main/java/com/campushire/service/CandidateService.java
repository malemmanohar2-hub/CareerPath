package com.campushire.service;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.CandidateDetail;
import com.campushire.dto.Phase9Dtos.CandidateInternship;
import com.campushire.dto.Phase9Dtos.CandidateProject;
import com.campushire.dto.Phase9Dtos.CandidateRow;
import com.campushire.dto.Phase9Dtos.VisibilityView;
import com.campushire.dto.ReviewDtos.StudentSkillName;
import com.campushire.entity.Job;
import com.campushire.entity.Project;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.JobStatus;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.EmailLogRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.StudentSkillRepository;
import com.campushire.util.TimeFormat;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lets an approved company look for students (candidate search) and invite them to apply. Privacy comes first: only verified,
 * active students who have not switched search off and are not already placed can be found; no email, phone or resume is ever shown;
 * every profile view and invitation is audited.
 */
@Service
@RequiredArgsConstructor
public class CandidateService {

    /** Search looks at this many matching students at most; narrow the filters if a campus is bigger. */
    static final int SCAN_LIMIT = 2000;

    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone;

    private final EntityManager em;
    private final RecruiterService recruiterService;
    private final ProfileService profileService;
    private final StudentProfileRepository students;
    private final StudentSkillRepository studentSkills;
    private final ProjectRepository projects;
    private final InternshipRepository internships;
    private final CertificationRepository certifications;
    private final JobRepository jobs;
    private final ApplicationRepository applications;
    private final EmailLogRepository emailLogs;
    private final EmailService email;
    private final AuditService audit;

    // ------------------------------------------------------------------ search

    @Transactional(readOnly = true)
    public PageResponse<CandidateRow> search(Long userId, String q, List<String> skills, String department, BigDecimal minCgpa,
                                             Integer graduationYear, Integer maxBacklogs, int page, int size) {
        recruiterService.requireApprovedRecruiter(userId);
        StringBuilder jpql = new StringBuilder("select sp from StudentProfile sp, User u where sp.user = u and " + visible());
        if (q != null && !q.isBlank()) jpql.append(" and lower(u.fullName) like :q");
        if (department != null && !department.isBlank()) jpql.append(" and sp.department = :dept");
        if (minCgpa != null) jpql.append(" and sp.cgpa >= :cgpa");
        if (graduationYear != null) jpql.append(" and sp.graduationYear = :year");
        if (maxBacklogs != null) jpql.append(" and sp.activeBacklogs <= :backlogs");
        jpql.append(" order by sp.cgpa desc, u.fullName");
        TypedQuery<StudentProfile> query = em.createQuery(jpql.toString(), StudentProfile.class);
        if (q != null && !q.isBlank()) query.setParameter("q", "%" + q.trim().toLowerCase(Locale.ROOT).replace("%", "").replace("_", "") + "%");
        if (department != null && !department.isBlank()) query.setParameter("dept", department.trim());
        if (minCgpa != null) query.setParameter("cgpa", minCgpa);
        if (graduationYear != null) query.setParameter("year", graduationYear);
        if (maxBacklogs != null) query.setParameter("backlogs", maxBacklogs);
        List<StudentProfile> found = query.setMaxResults(SCAN_LIMIT).getResultList();

        List<Long> ids = found.stream().map(StudentProfile::getId).toList();
        Map<Long, List<String>> skillsBy = ids.isEmpty() ? Map.of() : studentSkills.findNames(ids).stream()
                .collect(Collectors.groupingBy(StudentSkillName::studentId, Collectors.mapping(StudentSkillName::name, Collectors.toList())));
        Map<Long, Long> projectCounts = ids.isEmpty() ? Map.of() : projects.findByStudentIdIn(ids).stream()
                .collect(Collectors.groupingBy(Project::getStudentId, Collectors.counting()));

        Set<String> wanted = skills == null ? Set.of() : skills.stream().filter(s -> s != null && !s.isBlank())
                .map(s -> s.trim().toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        List<CandidateRow> rows = new ArrayList<>();
        for (StudentProfile sp : found) {
            List<String> have = skillsBy.getOrDefault(sp.getId(), List.of()).stream().sorted(String.CASE_INSENSITIVE_ORDER).toList();
            Set<String> haveLower = have.stream().map(s -> s.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
            if (!haveLower.containsAll(wanted)) {
                continue; // must have every skill that was asked for
            }
            rows.add(new CandidateRow(sp.getId(), sp.getUser().getFullName(), sp.getDepartment(), sp.getGraduationYear(), sp.getCgpa(),
                    sp.getActiveBacklogs(), have, projectCounts.getOrDefault(sp.getId(), 0L).intValue(), snippet(sp.getSummary())));
        }
        int pageNo = Math.max(page, 0);
        int pageSize = Math.min(Math.max(size, 1), 50);
        int from = Math.min(pageNo * pageSize, rows.size());
        return new PageResponse<>(rows.subList(from, Math.min(from + pageSize, rows.size())), pageNo, pageSize, rows.size(), (int) Math.ceil(rows.size() / (double) pageSize));
    }

    @Transactional
    public CandidateDetail detail(Long userId, Long profileId) {
        recruiterService.requireApprovedRecruiter(userId);
        StudentProfile sp = findVisible(profileId);
        audit.log(userId, "CANDIDATE_VIEWED", "STUDENT", profileId, null);
        return new CandidateDetail(sp.getId(), sp.getUser().getFullName(), sp.getCollegeName(), sp.getDepartment(), sp.getGraduationYear(), sp.getCgpa(),
                sp.getActiveBacklogs(), sp.getSummary(), sp.getGithubUrl(), sp.getLinkedinUrl(),
                studentSkills.findViews(sp.getId()).stream().map(s -> s.name()).toList(),
                projects.findByStudentIdOrderByCreatedAtDesc(sp.getId()).stream().map(p -> new CandidateProject(p.getTitle(), p.getTechStack(), p.getDescription())).toList(),
                internships.findByStudentIdOrderByStartDateDescIdDesc(sp.getId()).stream().map(i -> new CandidateInternship(i.getCompanyName(), i.getRoleTitle(), i.getStartDate(), i.getEndDate())).toList(),
                certifications.findByStudentIdOrderByIssueDateDescIdDesc(sp.getId()).stream().map(c -> c.getName() + " (" + c.getIssuer() + ")").toList());
    }

    // ------------------------------------------------------------------ invite

    /** Tells a student, by notification and email, that a company would like them to apply to one of its published jobs. One invitation per student per job. */
    @Transactional
    public void invite(Long userId, Long profileId, Long jobId, String message) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        StudentProfile sp = findVisible(profileId);
        Job job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("Job not found."));
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Job not found.");
        }
        if (job.getStatus() != JobStatus.PUBLISHED || !job.getApplicationDeadline().isAfter(Instant.now())) {
            throw ApiException.conflict("You can only invite students to a job that is open for applications.", "jobId");
        }
        if (applications.existsByStudentIdAndJobId(sp.getId(), jobId)) {
            throw ApiException.conflict("This student has already applied for that job.", "jobId");
        }
        User student = sp.getUser();
        String key = inviteKey(jobId, sp.getId());
        if (emailLogs.existsByToAddressAndDedupeKey(student.getEmail(), key)) {
            throw ApiException.conflict("You have already invited this student to that job.", "jobId");
        }
        String note = ProfileService.blankToNull(message);
        email.queue(student, "JOB_INVITATION", rp.getCompany().getName() + " invited you to apply: " + job.getTitle(),
                "Dear " + student.getFullName() + ",\n\n" + rp.getCompany().getName() + " came across your profile and would like you to apply for the "
                        + job.getTitle() + " position.\n\n" + (note == null ? "" : "Their message: " + note + "\n\n")
                        + "Open Browse Jobs to see the details and apply before " + TimeFormat.when(job.getApplicationDeadline(), displayZone)
                        + ". Applying is entirely up to you.\n\nRegards,\nCampusHire Placement Team", key);
        audit.log(userId, "CANDIDATE_INVITED", "STUDENT", profileId, null);
    }

    // ------------------------------------------------------------------ the student's own switch

    @Transactional(readOnly = true)
    public VisibilityView visibility(Long studentUserId) {
        return new VisibilityView(profileService.requireStudent(studentUserId).isSearchable());
    }

    @Transactional
    public VisibilityView setVisibility(Long studentUserId, boolean searchable) {
        StudentProfile sp = profileService.requireStudent(studentUserId);
        sp.setSearchable(searchable);
        audit.log(studentUserId, searchable ? "SEARCH_VISIBILITY_ON" : "SEARCH_VISIBILITY_OFF", "STUDENT", sp.getId(), null);
        return new VisibilityView(searchable);
    }

    // ------------------------------------------------------------------ internals

    /** The one rule for who can be found (also used by {@link BestFitService}). Refers to the aliases sp (StudentProfile) and u (User). */
    static String visible() {
        return "sp.enrollmentStatus = 'VERIFIED' and sp.searchable = true and sp.placementStatus <> 'PLACED' and u.status = com.campushire.entity.enums.UserStatus.ACTIVE";
    }

    /** The dedupe key that makes an invitation unique per student and job; best-fit reads the same key to show "invited". */
    static String inviteKey(Long jobId, Long profileId) {
        return "invite:" + jobId + ":" + profileId;
    }

    /** Everyone candidate search could show, best CGPA first, user already loaded, at most {@link #SCAN_LIMIT}. Used by best-fit. */
    List<StudentProfile> visibleProfiles() {
        return em.createQuery("select sp from StudentProfile sp join fetch sp.user u where " + visible() + " order by sp.cgpa desc, u.fullName", StudentProfile.class)
                .setMaxResults(SCAN_LIMIT).getResultList();
    }

    private StudentProfile findVisible(Long profileId) {
        List<StudentProfile> list = em.createQuery("select sp from StudentProfile sp, User u where sp.user = u and sp.id = :id and " + visible(), StudentProfile.class)
                .setParameter("id", profileId).getResultList();
        if (list.isEmpty()) {
            throw ApiException.notFound("Candidate not found."); // not found, not forbidden: do not reveal who has opted out
        }
        return list.get(0);
    }

    private static String snippet(String s) {
        if (s == null || s.isBlank()) return null;
        return s.length() > 160 ? s.substring(0, 157) + "..." : s;
    }

    static Comparator<CandidateRow> byCgpa() {
        return Comparator.comparing(CandidateRow::cgpa, Comparator.nullsLast(Comparator.reverseOrder()));
    }
}
