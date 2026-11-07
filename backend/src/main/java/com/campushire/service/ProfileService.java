package com.campushire.service;

import com.campushire.dto.StudentDtos.AcademicRecordRequest;
import com.campushire.dto.StudentDtos.AcademicRecordResponse;
import com.campushire.dto.StudentDtos.DashboardResponse;
import com.campushire.dto.StudentDtos.ProfileResponse;
import com.campushire.dto.StudentDtos.UpdateProfileRequest;
import com.campushire.entity.AcademicRecord;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.exception.ApiException;
import com.campushire.repository.AcademicRecordRepository;
import com.campushire.repository.CertificationRepository;
import com.campushire.repository.InternshipRepository;
import com.campushire.repository.ProjectRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.StudentSkillRepository;
import com.campushire.repository.UserRepository;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class ProfileService {

    private static final long MAX_PHOTO_BYTES = 2L * 1024 * 1024;
    private static final int MAX_ACADEMIC_RECORDS = 20;

    private final StudentProfileRepository profiles;
    private final UserRepository users;
    private final AcademicRecordRepository academics;
    private final StudentSkillRepository studentSkills;
    private final ProjectRepository projects;
    private final CertificationRepository certifications;
    private final InternshipRepository internships;
    private final ResumeRepository resumes;
    private final FileStorageService storage;
    private final AuditService audit;

    /** Every student endpoint starts here: the student is derived from the logged-in user, never from a request id. */
    public StudentProfile requireStudent(Long userId) {
        return profiles.findByUserId(userId).orElseThrow(() -> ApiException.notFound("Student profile not found."));
    }

    /** For server-side flows that already hold a validated student id (e.g. notifying the applicant). */
    public StudentProfile findById(Long studentProfileId) {
        return profiles.findById(studentProfileId).orElseThrow(() -> ApiException.notFound("Student profile not found."));
    }

    // ------------------------------------------------------------------ profile

    @Transactional
    public ProfileResponse get(Long userId) {
        StudentProfile p = requireStudent(userId);
        recomputeCompletion(p); // keeps the stored percentage honest even if data changed elsewhere
        return toResponse(p, users.findById(userId).orElseThrow());
    }

    @Transactional
    public ProfileResponse update(Long userId, UpdateProfileRequest r) {
        StudentProfile p = requireStudent(userId);
        User u = users.findById(userId).orElseThrow();

        u.setFullName(r.fullName().trim());
        u.setPhone(blankToNull(r.phone()));
        p.setAddress(blankToNull(r.address()));
        p.setUniversity(blankToNull(r.university()));
        p.setDepartment(r.department().trim());
        p.setAcademicYear(r.academicYear());
        p.setGraduationYear(r.graduationYear());
        p.setCgpa(r.cgpa());
        p.setActiveBacklogs(r.activeBacklogs());
        p.setBacklogHistory(r.backlogHistory());
        p.setGithubUrl(blankToNull(r.githubUrl()));
        p.setLinkedinUrl(blankToNull(r.linkedinUrl()));
        p.setSummary(blankToNull(r.summary()));
        p.setAchievements(blankToNull(r.achievements()));
        if (p.getActiveBacklogs() > p.getBacklogHistory()) {
            p.setBacklogHistory(p.getActiveBacklogs()); // active backlogs are part of the total history
        }
        recomputeCompletion(p);
        audit.log(userId, "PROFILE_UPDATED", "STUDENT_PROFILE", p.getId(), null);
        return toResponse(p, u);
    }

    // ------------------------------------------------------------------ photo

    @Transactional
    public void uploadPhoto(Long userId, MultipartFile file) {
        StudentProfile p = requireStudent(userId);
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Please choose an image.", "file");
        }
        if (file.getSize() > MAX_PHOTO_BYTES) {
            throw ApiException.badRequest("Photo must be 2 MB or smaller.", "file");
        }
        byte[] data;
        try {
            data = file.getBytes();
        } catch (java.io.IOException e) {
            throw ApiException.badRequest("Could not read the uploaded file.", "file");
        }
        String ext = detectImageExtension(data);
        if (ext == null) {
            throw ApiException.badRequest("Only PNG, JPEG or WebP images are allowed.", "file");
        }
        String oldKey = p.getPhotoPath();
        p.setPhotoPath(storage.store("photos/" + p.getId(), data, ext));
        storage.deleteQuietly(oldKey);
        recomputeCompletion(p);
    }

    public record Photo(byte[] data, String contentType) {}

    @Transactional(readOnly = true)
    public Photo photo(Long userId) {
        StudentProfile p = requireStudent(userId);
        if (p.getPhotoPath() == null) {
            throw ApiException.notFound("No profile photo.");
        }
        String key = p.getPhotoPath();
        String type = key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
        return new Photo(storage.read(key), type);
    }

    /** Trust the bytes, not the filename or the client-supplied content type. */
    static String detectImageExtension(byte[] d) {
        if (d.length >= 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return "png";
        if (d.length >= 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) return "jpg";
        if (d.length >= 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F'
                && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') return "webp";
        return null;
    }

    // ------------------------------------------------------------------ academic history

    @Transactional(readOnly = true)
    public List<AcademicRecordResponse> listAcademics(Long userId) {
        return academics.findByStudentIdOrderByYearOfPassDescIdDesc(requireStudent(userId).getId())
                .stream().map(ProfileService::toResponse).toList();
    }

    @Transactional
    public AcademicRecordResponse addAcademic(Long userId, AcademicRecordRequest r) {
        StudentProfile p = requireStudent(userId);
        if (academics.findByStudentIdOrderByYearOfPassDescIdDesc(p.getId()).size() >= MAX_ACADEMIC_RECORDS) {
            throw ApiException.badRequest("You can store at most " + MAX_ACADEMIC_RECORDS + " academic records.", null);
        }
        AcademicRecord rec = new AcademicRecord();
        rec.setStudentId(p.getId());
        apply(rec, r);
        return toResponse(academics.save(rec));
    }

    @Transactional
    public AcademicRecordResponse updateAcademic(Long userId, Long id, AcademicRecordRequest r) {
        AcademicRecord rec = academics.findByIdAndStudentId(id, requireStudent(userId).getId())
                .orElseThrow(() -> ApiException.notFound("Record not found."));
        apply(rec, r);
        return toResponse(rec);
    }

    @Transactional
    public void deleteAcademic(Long userId, Long id) {
        AcademicRecord rec = academics.findByIdAndStudentId(id, requireStudent(userId).getId())
                .orElseThrow(() -> ApiException.notFound("Record not found."));
        academics.delete(rec);
    }

    private static void apply(AcademicRecord rec, AcademicRecordRequest r) {
        if ("CGPA10".equals(r.scoreScale()) && r.score().doubleValue() > 10) {
            throw ApiException.badRequest("A CGPA out of 10 cannot exceed 10.", "score");
        }
        if ("CGPA4".equals(r.scoreScale()) && r.score().doubleValue() > 4) {
            throw ApiException.badRequest("A CGPA out of 4 cannot exceed 4.", "score");
        }
        rec.setLevel(r.level());
        rec.setInstitution(r.institution().trim());
        rec.setBoard(blankToNull(r.board()));
        rec.setSemester(r.semester());
        rec.setScore(r.score());
        rec.setScoreScale(r.scoreScale());
        rec.setYearOfPass(r.yearOfPass());
    }

    // ------------------------------------------------------------------ completion + dashboard

    /**
     * Server-side profile completion (0-100). Weights: personal 20, academic 20, skills 15, projects 15,
     * resume 20, certifications/internships 10. Returns the human-readable list of what is still missing.
     */
    @Transactional
    public List<String> recomputeCompletion(StudentProfile p) {
        List<String> missing = new ArrayList<>();
        int score = 0;
        User u = users.findById(p.getUser().getId()).orElseThrow();

        score += check(u.getPhone() != null, 5, "Add your phone number", missing);
        score += check(p.getAddress() != null, 5, "Add your address", missing);
        score += check(p.getPhotoPath() != null, 5, "Upload a profile photo", missing);
        score += check(p.getSummary() != null, 5, "Write a short professional summary", missing);
        score += check(p.getUniversity() != null, 5, "Add your university", missing);
        score += check(p.getGraduationYear() != null, 5, "Add your graduation year", missing);
        score += check(p.getCgpa() != null, 10, "Add your CGPA", missing);
        score += check(studentSkills.countByStudent(p.getId()) >= 3, 15, "Add at least 3 skills", missing);
        score += check(projects.countByStudentId(p.getId()) >= 1, 15, "Add at least one project", missing);
        score += check(resumes.countByStudentId(p.getId()) >= 1, 20, "Upload your resume (PDF)", missing);
        long extras = certifications.countByStudentId(p.getId()) + internships.countByStudentId(p.getId());
        score += check(extras >= 1, 10, "Add a certification or internship", missing);

        p.setProfileCompletion(score);
        return missing;
    }

    @Transactional
    public DashboardResponse dashboard(Long userId) {
        StudentProfile p = requireStudent(userId);
        User u = users.findById(userId).orElseThrow();
        List<String> missing = recomputeCompletion(p);
        return new DashboardResponse(u.getFullName(), p.getDepartment(), p.getCollegeName(), p.getEnrollmentStatus(),
                p.getEnrollmentRemarks(), p.getPlacementStatus(), p.getProfileCompletion(), missing,
                studentSkills.countByStudent(p.getId()),
                projects.countByStudentId(p.getId()), resumes.countByStudentId(p.getId()),
                certifications.countByStudentId(p.getId()), internships.countByStudentId(p.getId()));
    }

    private static int check(boolean ok, int points, String hint, List<String> missing) {
        if (ok) {
            return points;
        }
        missing.add(hint);
        return 0;
    }

    private ProfileResponse toResponse(StudentProfile p, User u) {
        List<String> missing = recomputeCompletion(p);
        return new ProfileResponse(p.getId(), u.getFullName(), u.getEmail(), u.getPhone(), p.getAddress(),
                p.getSummary(), p.getAchievements(), p.getGithubUrl(), p.getLinkedinUrl(), p.getPhotoPath() != null,
                p.getCollegeName(), p.getUniversity(), p.getDepartment(), p.getRollNumber(), p.getAcademicYear(),
                p.getGraduationYear(), p.getCgpa(), p.getActiveBacklogs(), p.getBacklogHistory(),
                p.getEnrollmentStatus(), p.getEnrollmentRemarks(), p.getPlacementStatus(), p.getProfileCompletion(), missing);
    }

    private static AcademicRecordResponse toResponse(AcademicRecord a) {
        return new AcademicRecordResponse(a.getId(), a.getLevel(), a.getInstitution(), a.getBoard(), a.getSemester(),
                a.getScore(), a.getScoreScale(), a.getYearOfPass());
    }

    static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
