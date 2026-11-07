package com.campushire.service;

import com.campushire.dto.StudentDtos.ResumeAnalysis;
import com.campushire.dto.StudentDtos.ResumeResponse;
import com.campushire.dto.StudentDtos.ResumeSuggestion;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.exception.ApiException;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.SkillRepository;
import com.campushire.repository.StudentSkillRepository;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
@Slf4j
public class ResumeService {

    static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final int MAX_VERSIONS = 20;
    private static final int MAX_PAGES = 15;
    private static final int MAX_TEXT_CHARS = 200_000;

    private final ProfileService profileService;
    private final ResumeRepository resumes;
    private final FileStorageService storage;
    private final StudentSkillRepository studentSkills;
    private final SkillRepository skillCatalogue;
    private final AuditService audit;
    private final ResumeFitService resumeFit;

    public record Download(Resume resume, byte[] data) {}

    // ------------------------------------------------------------------ upload / list / activate / download

    /** Every upload becomes a new version; the newest becomes the active one used for applications. */
    @Transactional
    public ResumeResponse upload(Long userId, MultipartFile file, String label) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Please choose a PDF file.", "file");
        }
        if (file.getSize() > MAX_BYTES) {
            throw ApiException.badRequest("Resume must be 5 MB or smaller.", "file");
        }
        byte[] data;
        try {
            data = file.getBytes();
        } catch (IOException e) {
            throw ApiException.badRequest("Could not read the uploaded file.", "file");
        }
        return uploadBytes(userId, data, file.getOriginalFilename(), label);
    }

    /**
     * The one storage path for resumes, shared by the upload endpoint and the resume builder's publish: same size limit, version limit,
     * PDF content validation (magic bytes, parse, no encryption, page cap), duplicate check, storage, text extraction and activation.
     */
    @Transactional
    public ResumeResponse uploadBytes(Long userId, byte[] data, String originalFilename, String label) {
        StudentProfile student = profileService.requireStudent(userId);

        if (data == null || data.length == 0) {
            throw ApiException.badRequest("Please choose a PDF file.", "file");
        }
        if (data.length > MAX_BYTES) {
            throw ApiException.badRequest("Resume must be 5 MB or smaller.", "file");
        }
        if (resumes.countByStudentId(student.getId()) >= MAX_VERSIONS) {
            throw ApiException.badRequest("You have reached the limit of " + MAX_VERSIONS + " resume versions.", "file");
        }

        // Validate the CONTENT, not the filename or the browser-supplied content type (both are attacker-controlled).
        if (data.length < 5 || data[0] != '%' || data[1] != 'P' || data[2] != 'D' || data[3] != 'F' || data[4] != '-') {
            throw ApiException.badRequest("Only PDF files are accepted.", "file");
        }
        String text = parsePdf(data);

        String sha = sha256(data);
        boolean duplicate = resumes.findByStudentIdOrderByVersionNoDesc(student.getId()).stream()
                .anyMatch(r -> r.getSha256().equals(sha));
        if (duplicate) {
            throw ApiException.conflict("You have already uploaded this exact file.", "file");
        }

        int nextVersion = resumes.findFirstByStudentIdOrderByVersionNoDesc(student.getId())
                .map(r -> r.getVersionNo() + 1).orElse(1);
        String key = storage.store("resumes/" + student.getId(), data, "pdf");
        try {
            resumes.deactivateAll(student.getId());
            Resume r = new Resume();
            r.setStudentId(student.getId());
            r.setVersionNo(nextVersion);
            r.setLabel(ProfileService.blankToNull(label) == null ? null : truncate(label.trim().replaceAll("[<>]", ""), 80));
            r.setOriginalFilename(safeFilename(originalFilename));
            r.setStorageKey(key);
            r.setSizeBytes(data.length);
            r.setSha256(sha);
            r.setExtractedText(text);
            r.setActive(true);
            Resume saved = resumes.saveAndFlush(r);
            // deactivateAll() clears the persistence context, so reload the student before updating completion
            profileService.recomputeCompletion(profileService.requireStudent(userId));
            audit.log(userId, "RESUME_UPLOADED", "RESUME", saved.getId(), null);
            return toResponse(saved);
        } catch (RuntimeException e) {
            storage.deleteQuietly(key); // do not leave an orphan file behind if the DB write failed
            throw e;
        }
    }

    @Transactional(readOnly = true)
    public List<ResumeResponse> list(Long userId) {
        return resumes.findByStudentIdOrderByVersionNoDesc(profileService.requireStudent(userId).getId())
                .stream().map(ResumeService::toResponse).toList();
    }

    @Transactional
    public ResumeResponse activate(Long userId, Long resumeId) {
        Long sid = profileService.requireStudent(userId).getId();
        Resume target = resumes.findByIdAndStudentId(resumeId, sid)
                .orElseThrow(() -> ApiException.notFound("Resume not found."));
        resumes.deactivateAll(sid);
        Resume fresh = resumes.findByIdAndStudentId(resumeId, sid).orElseThrow();
        fresh.setActive(true);
        audit.log(userId, "RESUME_ACTIVATED", "RESUME", target.getId(), null);
        return toResponse(fresh);
    }

    @Transactional(readOnly = true)
    public Download download(Long userId, Long resumeId) {
        Resume r = resumes.findByIdAndStudentId(resumeId, profileService.requireStudent(userId).getId())
                .orElseThrow(() -> ApiException.notFound("Resume not found."));
        return new Download(r, storage.read(r.getStorageKey()));
    }

    // ------------------------------------------------------------------ analysis / suggestions

    private static final Map<String, Pattern> SECTIONS = new LinkedHashMap<>();

    static {
        SECTIONS.put("Education", Pattern.compile("\\b(education|academic|qualification)", Pattern.CASE_INSENSITIVE));
        SECTIONS.put("Skills", Pattern.compile("\\b(skills|technologies|technical proficiency)", Pattern.CASE_INSENSITIVE));
        SECTIONS.put("Projects", Pattern.compile("\\bprojects?\\b", Pattern.CASE_INSENSITIVE));
        SECTIONS.put("Experience", Pattern.compile("\\b(experience|internships?|employment|work history)", Pattern.CASE_INSENSITIVE));
        SECTIONS.put("Certifications", Pattern.compile("\\b(certifications?|certificates?|courses)", Pattern.CASE_INSENSITIVE));
        SECTIONS.put("Summary", Pattern.compile("\\b(summary|objective|profile)\\b", Pattern.CASE_INSENSITIVE));
    }

    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+\\.[\\w.-]+");
    private static final Pattern PHONE = Pattern.compile("(\\+?\\d[\\d\\s()-]{8,}\\d)");

    /**
     * Rule-based, explainable resume feedback. It is advisory only and never affects an application.
     */
    @Transactional(readOnly = true)
    public ResumeAnalysis analyze(Long userId, Long resumeId) {
        return analyze(userId, resumeId, null);
    }

    /** With a jobId the response also carries how well this resume covers that job (404 for an unknown or invisible job). */
    @Transactional(readOnly = true)
    public ResumeAnalysis analyze(Long userId, Long resumeId, Long jobId) {
        StudentProfile student = profileService.requireStudent(userId);
        Resume r = resumes.findByIdAndStudentId(resumeId, student.getId())
                .orElseThrow(() -> ApiException.notFound("Resume not found."));
        ResumeAnalysis base = analyzeText(student, r);
        return jobId == null ? base : base.withJobFit(resumeFit.fit(userId, jobId, r.getExtractedText()));
    }

    private ResumeAnalysis analyzeText(StudentProfile student, Resume r) {
        String text = r.getExtractedText() == null ? "" : r.getExtractedText();
        List<ResumeSuggestion> tips = new ArrayList<>();

        if (text.isBlank()) {
            tips.add(new ResumeSuggestion("NO_TEXT", "high",
                    "No selectable text was found. Scanned or image-only resumes cannot be read by recruiter tools; "
                            + "export a text-based PDF from your editor."));
            return new ResumeAnalysis(r.getId(), 0, List.of(), List.of(), List.of(), tips);
        }

        int words = text.trim().split("\\s+").length;
        List<String> found = new ArrayList<>();
        SECTIONS.forEach((name, p) -> {
            if (p.matcher(text).find()) {
                found.add(name);
            } else {
                tips.add(new ResumeSuggestion("MISSING_" + name.toUpperCase(Locale.ROOT), "medium",
                        "Add a \"" + name + "\" section so recruiters can find it quickly."));
            }
        });

        if (!EMAIL.matcher(text).find()) {
            tips.add(new ResumeSuggestion("NO_EMAIL", "high", "Include your email address in the resume header."));
        }
        if (!PHONE.matcher(text).find()) {
            tips.add(new ResumeSuggestion("NO_PHONE", "medium", "Include a contact phone number."));
        }
        if (!text.toLowerCase(Locale.ROOT).contains("github.com") && !text.toLowerCase(Locale.ROOT).contains("linkedin.com")) {
            tips.add(new ResumeSuggestion("NO_LINKS", "low", "Add your GitHub or LinkedIn link."));
        }
        if (words < 150) {
            tips.add(new ResumeSuggestion("TOO_SHORT", "medium", "The resume looks very short (" + words + " words). Add detail about projects and achievements."));
        } else if (words > 1000) {
            tips.add(new ResumeSuggestion("TOO_LONG", "low", "The resume is long (" + words + " words). Freshers are usually best served by one page."));
        }

        // Skill matching between the profile and the resume text
        List<String> profileSkills = studentSkills.findViews(student.getId()).stream().map(SkillResponse::name).toList();
        List<String> matched = new ArrayList<>();
        List<String> missingFromResume = new ArrayList<>();
        for (String s : profileSkills) {
            (mentions(text, s) ? matched : missingFromResume).add(s);
        }
        if (!missingFromResume.isEmpty()) {
            tips.add(new ResumeSuggestion("SKILLS_NOT_IN_RESUME", "medium",
                    "These skills are on your profile but not in this resume: " + String.join(", ", missingFromResume) + "."));
        }
        List<String> notOnProfile = skillCatalogue.findAll().stream().map(s -> s.getName())
                .filter(n -> n.length() >= 3 && mentions(text, n) && profileSkills.stream().noneMatch(p -> p.equalsIgnoreCase(n)))
                .limit(10).toList();
        if (!notOnProfile.isEmpty()) {
            tips.add(new ResumeSuggestion("SKILLS_NOT_ON_PROFILE", "low",
                    "Your resume mentions skills missing from your profile: " + String.join(", ", notOnProfile)
                            + ". Add them so your profile matches jobs that need them."));
        }
        if (tips.isEmpty()) {
            tips.add(new ResumeSuggestion("LOOKS_GOOD", "info", "No issues found. Your resume covers the key sections."));
        }
        return new ResumeAnalysis(r.getId(), words, found, matched, missingFromResume, tips);
    }

    // ------------------------------------------------------------------ helpers

    public static boolean mentions(String text, String term) {
        return Pattern.compile("(?<![A-Za-z0-9+#.])" + Pattern.quote(term) + "(?![A-Za-z0-9+#])", Pattern.CASE_INSENSITIVE)
                .matcher(text).find();
    }

    /** Parses the PDF to prove it is well formed, rejects encrypted files, and extracts text (capped). */
    private static String parsePdf(byte[] data) {
        try (PDDocument doc = Loader.loadPDF(data)) {
            if (doc.isEncrypted()) {
                throw ApiException.badRequest("Password-protected PDFs are not supported.", "file");
            }
            if (doc.getNumberOfPages() > MAX_PAGES) {
                throw ApiException.badRequest("Resume must be " + MAX_PAGES + " pages or fewer.", "file");
            }
            String text = new PDFTextStripper().getText(doc).replace("\u0000", "").trim();
            return text.length() > MAX_TEXT_CHARS ? text.substring(0, MAX_TEXT_CHARS) : text;
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            log.info("Rejected unreadable PDF upload: {}", e.getClass().getSimpleName());
            throw ApiException.badRequest("This file is not a valid, readable PDF.", "file");
        }
    }

    private static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Display-only name: no path parts, no odd characters, always ends in .pdf. */
    static String safeFilename(String original) {
        String name = original == null ? "resume.pdf" : original;
        name = name.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[^A-Za-z0-9._ -]", "_").trim();
        if (name.isEmpty()) {
            name = "resume.pdf";
        }
        if (!name.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            name = name + ".pdf";
        }
        return truncate(name, 120);
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static ResumeResponse toResponse(Resume r) {
        return new ResumeResponse(r.getId(), r.getVersionNo(), r.getLabel(), r.getOriginalFilename(), r.getSizeBytes(),
                r.isActive(), r.getUploadedAt(), r.getExtractedText() != null && !r.getExtractedText().isBlank());
    }
}
