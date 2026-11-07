package com.campushire.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.entity.User;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.io.ByteArrayOutputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class StudentApiIntegrationTest {

    private static final String PW = "Str0ng!Passw0rd";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;

    private String lastStudentEmail;

    // ---------------------------------------------------------------- helpers

    /** Registers + activates a student through the real API and returns the access cookie. */
    private Cookie newStudent() throws Exception {
        String email = "s" + UUID.randomUUID().toString().substring(0, 8) + "@college.edu";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Test Student");
        reg.put("email", email);
        reg.put("rollNumber", "R" + UUID.randomUUID().toString().substring(0, 8));
        reg.put("collegeName", "Test College");
        reg.put("department", "Information Technology");
        reg.put("academicYear", 3);
        reg.put("phone", "9876543210");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/student"), reg).andExpect(status().isCreated());
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
        lastStudentEmail = email;
        return json(post("/api/auth/login"), Map.of("email", email, "password", PW))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
    }

    private Cookie newRecruiter() throws Exception {
        String email = "hr" + UUID.randomUUID().toString().substring(0, 6) + "@corp-" + UUID.randomUUID().toString().substring(0, 5) + ".com";
        Map<String, Object> reg = new LinkedHashMap<>();
        reg.put("fullName", "Rec Ruiter");
        reg.put("companyName", "Corp " + UUID.randomUUID().toString().substring(0, 6));
        reg.put("designation", "HR");
        reg.put("email", email);
        reg.put("companyWebsite", "https://corp.example.com");
        reg.put("phone", "9123456780");
        reg.put("password", PW);
        reg.put("confirmPassword", PW);
        json(post("/api/auth/register/recruiter"), reg).andExpect(status().isCreated());
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(u);
        return json(post("/api/auth/login"), Map.of("email", email, "password", PW))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie("ch_access");
    }

    private ResultActions json(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, Object body) throws Exception {
        return mvc.perform(b.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, Cookie c, Object body) throws Exception {
        return mvc.perform(b.cookie(c).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private Map<String, Object> profileBody() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("fullName", "Asha Rao");
        m.put("phone", "9876543210");
        m.put("address", "12 Main Road, Hyderabad");
        m.put("university", "JNTU");
        m.put("department", "Information Technology");
        m.put("academicYear", 4);
        m.put("graduationYear", 2027);
        m.put("cgpa", 8.4);
        m.put("activeBacklogs", 0);
        m.put("backlogHistory", 1);
        m.put("githubUrl", "https://github.com/asha");
        m.put("linkedinUrl", "https://linkedin.com/in/asha");
        m.put("summary", "Final-year IT student interested in backend development.");
        m.put("achievements", "Smart India Hackathon finalist");
        return m;
    }

    private Map<String, Object> projectBody(String title) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("description", "A web app that does useful things.");
        m.put("techStack", "Java,  Spring Boot ,, MySQL, Java");
        m.put("contribution", "Built the REST API");
        m.put("githubUrl", "https://github.com/asha/app");
        m.put("liveUrl", "https://app.example.com");
        return m;
    }

    private static byte[] pdf(String... lines) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(40, 750);
                for (String l : lines) {
                    cs.showText(l);
                    cs.newLineAtOffset(0, -14);
                }
                cs.endText();
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private ResultActions upload(Cookie c, byte[] data, String filename, String type) throws Exception {
        return mvc.perform(multipart("/api/students/resume")
                .file(new MockMultipartFile("file", filename, type, data)).cookie(c).with(csrf()));
    }

    // ---------------------------------------------------------------- access control

    @Test
    void anonymousAndRecruiterCannotUseStudentApi() throws Exception {
        mvc.perform(get("/api/students/me")).andExpect(status().isUnauthorized());
        Cookie recruiter = newRecruiter();
        mvc.perform(get("/api/students/me").cookie(recruiter)).andExpect(status().isForbidden());
        mvc.perform(get("/api/students/projects").cookie(recruiter)).andExpect(status().isForbidden());
        mvc.perform(get("/api/students/resumes").cookie(recruiter)).andExpect(status().isForbidden());
    }

    @Test
    void mutatingRequestWithoutCsrfTokenIsRejected() throws Exception {
        Cookie student = newStudent();
        mvc.perform(post("/api/students/projects").cookie(student).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(projectBody("No CSRF")))).andExpect(status().isForbidden());
    }

    // ---------------------------------------------------------------- profile

    @Test
    void profileStartsWithRegistrationDataAndLowCompletion() throws Exception {
        Cookie student = newStudent();
        mvc.perform(get("/api/students/me").cookie(student))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.department").value("Information Technology"))
                .andExpect(jsonPath("$.enrollmentStatus").value("UNVERIFIED"))
                .andExpect(jsonPath("$.profileCompletion").value(5)) // phone from registration
                .andExpect(jsonPath("$.completionMissing", hasItem("Upload your resume (PDF)")))
                .andExpect(content().string(not(containsString("passwordHash"))));
    }

    @Test
    void updatingProfileRaisesCompletionAndPersists() throws Exception {
        Cookie student = newStudent();
        send(put("/api/students/me"), student, profileBody())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Asha Rao"))
                .andExpect(jsonPath("$.cgpa").value(8.4))
                // phone 5 + address 5 + summary 5 + university 5 + graduation year 5 + CGPA 10
                .andExpect(jsonPath("$.profileCompletion").value(35));
        mvc.perform(get("/api/students/me").cookie(student)).andExpect(jsonPath("$.university").value("JNTU"));
    }

    @Test
    void profileValidationRejectsBadInput() throws Exception {
        Cookie student = newStudent();
        Map<String, Object> b = profileBody();
        b.put("cgpa", 11);
        send(put("/api/students/me"), student, b).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[?(@.field=='cgpa')]").exists());

        b = profileBody();
        b.put("summary", "<script>alert(1)</script>");
        send(put("/api/students/me"), student, b).andExpect(status().isBadRequest());

        b = profileBody();
        b.put("githubUrl", "javascript:alert(1)");
        send(put("/api/students/me"), student, b).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[?(@.field=='githubUrl')]").exists());

        b = profileBody();
        b.put("activeBacklogs", -1);
        send(put("/api/students/me"), student, b).andExpect(status().isBadRequest());
    }

    @Test
    void profileUpdateCannotChangeIdentityFieldsLikeRollNumberOrCollege() throws Exception {
        Cookie student = newStudent();
        String before = mvc.perform(get("/api/students/me").cookie(student)).andReturn().getResponse().getContentAsString();
        Map<String, Object> b = profileBody();
        b.put("rollNumber", "HACKED");
        b.put("collegeName", "Other College");
        b.put("enrollmentStatus", "VERIFIED");
        b.put("placementStatus", "PLACED");
        send(put("/api/students/me"), student, b).andExpect(status().isOk())
                .andExpect(jsonPath("$.enrollmentStatus").value("UNVERIFIED"))
                .andExpect(jsonPath("$.placementStatus").value("NOT_PLACED"))
                .andExpect(jsonPath("$.collegeName").value("Test College"));
        JsonNode b4 = mapper.readTree(before);
        mvc.perform(get("/api/students/me").cookie(student))
                .andExpect(jsonPath("$.rollNumber").value(b4.get("rollNumber").asText()));
    }

    // ---------------------------------------------------------------- projects (+ ownership)

    @Test
    void projectCrudAndNormalizedTechStack() throws Exception {
        Cookie student = newStudent();
        String created = send(post("/api/students/projects"), student, projectBody("Campus App"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.techStack").value("Java, Spring Boot, MySQL"))
                .andReturn().getResponse().getContentAsString();
        long id = mapper.readTree(created).get("id").asLong();

        mvc.perform(get("/api/students/projects").cookie(student)).andExpect(jsonPath("$", hasSize(1)));

        Map<String, Object> upd = projectBody("Campus App v2");
        send(put("/api/students/projects/" + id), student, upd).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Campus App v2"));

        mvc.perform(delete("/api/students/projects/" + id).cookie(student).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/students/projects").cookie(student)).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void studentCannotReadEditOrDeleteAnotherStudentsProject() throws Exception {
        Cookie owner = newStudent();
        Cookie intruder = newStudent();
        long id = mapper.readTree(send(post("/api/students/projects"), owner, projectBody("Private"))
                .andReturn().getResponse().getContentAsString()).get("id").asLong();

        mvc.perform(get("/api/students/projects").cookie(intruder)).andExpect(jsonPath("$", hasSize(0)));
        send(put("/api/students/projects/" + id), intruder, projectBody("Hijack")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/students/projects/" + id).cookie(intruder).with(csrf())).andExpect(status().isNotFound());
        // still intact for the owner
        mvc.perform(get("/api/students/projects").cookie(owner)).andExpect(jsonPath("$[0].title").value("Private"));
    }

    @Test
    void projectValidation() throws Exception {
        Cookie student = newStudent();
        Map<String, Object> b = projectBody("Dates");
        b.put("startDate", "2025-06-01");
        b.put("endDate", "2025-01-01");
        send(post("/api/students/projects"), student, b).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("endDate"));

        b = projectBody("Bad link");
        b.put("liveUrl", "ftp://evil");
        send(post("/api/students/projects"), student, b).andExpect(status().isBadRequest());

        b = projectBody("");
        send(post("/api/students/projects"), student, b).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- skills

    @Test
    void replacingSkillsDedupesCreatesCatalogueEntriesAndRaisesCompletion() throws Exception {
        Cookie student = newStudent();
        Map<String, Object> body = Map.of("skills", List.of(
                Map.of("name", "java", "proficiency", "ADVANCED"),
                Map.of("name", "JAVA", "proficiency", "BEGINNER"),
                Map.of("name", "Spring Boot", "proficiency", "INTERMEDIATE"),
                Map.of("name", "Quantum Basket Weaving", "proficiency", "BEGINNER")));
        send(put("/api/students/skills"), student, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[?(@.name=='Java')].proficiency").value(hasItem("ADVANCED"))); // matched catalogue casing

        mvc.perform(get("/api/skills").param("q", "quantum").cookie(student))
                .andExpect(jsonPath("$[0].name").value("Quantum Basket Weaving"));
        mvc.perform(get("/api/students/me/dashboard").cookie(student)).andExpect(jsonPath("$.skills").value(3));
    }

    @Test
    void skillValidation() throws Exception {
        Cookie student = newStudent();
        send(put("/api/students/skills"), student, Map.of("skills", List.of(Map.of("name", "<b>x</b>", "proficiency", "BEGINNER"))))
                .andExpect(status().isBadRequest());
        send(put("/api/students/skills"), student, Map.of("skills", List.of(Map.of("name", "ok", "proficiency", "GURU"))))
                .andExpect(status().isBadRequest());
        List<Map<String, String>> many = new java.util.ArrayList<>();
        for (int i = 0; i < 31; i++) many.add(Map.of("name", "Skill" + i, "proficiency", "BEGINNER"));
        send(put("/api/students/skills"), student, Map.of("skills", many)).andExpect(status().isBadRequest());
    }

    @Test
    void catalogueSearchFindsSeededSkills() throws Exception {
        Cookie student = newStudent();
        mvc.perform(get("/api/skills").param("q", "spring").cookie(student))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem("Spring Boot")));
    }

    // ---------------------------------------------------------------- certifications / internships / academics

    @Test
    void certificationAndInternshipCrudWithOwnership() throws Exception {
        Cookie a = newStudent();
        Cookie b = newStudent();
        long certId = mapper.readTree(send(post("/api/students/certifications"), a,
                Map.of("name", "AWS Cloud Practitioner", "issuer", "Amazon", "issueDate", "2025-01-10"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asLong();
        long internId = mapper.readTree(send(post("/api/students/internships"), a,
                Map.of("companyName", "Acme", "roleTitle", "SDE Intern", "workExperience", false, "startDate", "2025-05-01", "endDate", "2025-07-01"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asLong();

        mvc.perform(get("/api/students/certifications").cookie(a)).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/students/internships").cookie(a)).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(delete("/api/students/certifications/" + certId).cookie(b).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(delete("/api/students/internships/" + internId).cookie(b).with(csrf())).andExpect(status().isNotFound());

        send(post("/api/students/internships"), a, Map.of("companyName", "X", "roleTitle", "Y", "workExperience", false,
                "startDate", "2025-07-01", "endDate", "2025-05-01")).andExpect(status().isBadRequest());
        send(post("/api/students/certifications"), a, Map.of("name", "N", "issuer", "I", "issueDate", "2025-07-01",
                "expiryDate", "2025-01-01")).andExpect(status().isBadRequest());

        mvc.perform(delete("/api/students/certifications/" + certId).cookie(a).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/students/certifications").cookie(a)).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void academicRecordsCrudAndScaleValidation() throws Exception {
        Cookie a = newStudent();
        Map<String, Object> rec = new LinkedHashMap<>();
        rec.put("level", "TWELFTH");
        rec.put("institution", "Sri Chaitanya Junior College");
        rec.put("board", "BIE");
        rec.put("score", 94.5);
        rec.put("scoreScale", "PERCENTAGE");
        rec.put("yearOfPass", 2022);
        send(post("/api/students/academics"), a, rec).andExpect(status().isCreated());
        mvc.perform(get("/api/students/academics").cookie(a)).andExpect(jsonPath("$", hasSize(1)));

        rec.put("level", "UNDERGRADUATE");
        rec.put("scoreScale", "CGPA10");
        rec.put("score", 11);
        send(post("/api/students/academics"), a, rec).andExpect(status().isBadRequest());

        rec.put("level", "MASTERS");
        rec.put("score", 8);
        send(post("/api/students/academics"), a, rec).andExpect(status().isBadRequest());
    }

    // ---------------------------------------------------------------- resume upload

    @Test
    void validPdfUploadCreatesActiveVersionAndNewerVersionsDeactivateOlderOnes() throws Exception {
        Cookie student = newStudent();
        upload(student, pdf("Asha Rao", "Education", "Skills Java"), "My Resume.pdf", "application/pdf")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versionNo").value(1))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.textExtracted").value(true))
                .andExpect(content().string(not(containsString("storage"))));

        upload(student, pdf("Asha Rao v2", "Projects"), "resume-v2.pdf", "application/pdf")
                .andExpect(status().isCreated()).andExpect(jsonPath("$.versionNo").value(2));

        mvc.perform(get("/api/students/resumes").cookie(student))
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].versionNo").value(2))
                .andExpect(jsonPath("$[0].active").value(true))
                .andExpect(jsonPath("$[1].active").value(false));
        mvc.perform(get("/api/students/me/dashboard").cookie(student)).andExpect(jsonPath("$.resumes").value(2))
                .andExpect(jsonPath("$.profileCompletion", greaterThan(5)));
    }

    @Test
    void uploadingTheSameFileTwiceIsRejected() throws Exception {
        Cookie student = newStudent();
        byte[] data = pdf("Same content");
        upload(student, data, "a.pdf", "application/pdf").andExpect(status().isCreated());
        upload(student, data, "b.pdf", "application/pdf").andExpect(status().isConflict());
    }

    @Test
    void nonPdfFilesAreRejectedByContentNotByNameOrDeclaredType() throws Exception {
        Cookie student = newStudent();
        // text pretending to be a PDF
        upload(student, "just some text".getBytes(), "resume.pdf", "application/pdf").andExpect(status().isBadRequest());
        // executable pretending to be a PDF
        upload(student, new byte[] {'M', 'Z', (byte) 0x90, 0, 3, 0, 0, 0}, "resume.pdf", "application/pdf").andExpect(status().isBadRequest());
        // PDF magic bytes but garbage body
        upload(student, "%PDF-1.7 this is not really a pdf".getBytes(), "resume.pdf", "application/pdf").andExpect(status().isBadRequest());
        // real PDF with a lying extension/type is still accepted: the bytes decide
        upload(student, pdf("Genuine PDF text"), "resume.txt", "text/plain").andExpect(status().isCreated());
        // empty
        upload(student, new byte[0], "empty.pdf", "application/pdf").andExpect(status().isBadRequest());
    }

    @Test
    void oversizedResumeIsRejected() throws Exception {
        Cookie student = newStudent();
        byte[] big = new byte[5 * 1024 * 1024 + 10];
        System.arraycopy("%PDF-1.4".getBytes(), 0, big, 0, 8);
        upload(student, big, "big.pdf", "application/pdf").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("5 MB")));
    }

    @Test
    void resumeFilenameIsSanitisedAndNeverUsedAsAPath() throws Exception {
        Cookie student = newStudent();
        upload(student, pdf("Path test"), "../../etc/passwd<script>.pdf", "application/pdf")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.originalFilename", not(containsString(".."))))
                .andExpect(jsonPath("$.originalFilename", not(containsString("/"))))
                .andExpect(jsonPath("$.originalFilename", not(containsString("<"))));
    }

    @Test
    void ownerCanDownloadAndPreviewButAnotherStudentGetsNotFound() throws Exception {
        Cookie owner = newStudent();
        Cookie intruder = newStudent();
        byte[] data = pdf("Confidential resume");
        long id = mapper.readTree(upload(owner, data, "cv.pdf", "application/pdf").andReturn().getResponse().getContentAsString())
                .get("id").asLong();

        byte[] downloaded = mvc.perform(get("/api/students/resume/" + id + "/file").cookie(owner))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("Content-Disposition", containsString("attachment")))
                .andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(data, downloaded);

        mvc.perform(get("/api/students/resume/" + id + "/file").param("inline", "true").cookie(owner))
                .andExpect(header().string("Content-Disposition", containsString("inline")));

        mvc.perform(get("/api/students/resume/" + id + "/file").cookie(intruder)).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/resume/" + id + "/analysis").cookie(intruder)).andExpect(status().isNotFound());
        mvc.perform(put("/api/students/resume/" + id + "/activate").cookie(intruder).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/resume/" + id + "/file")).andExpect(status().isUnauthorized());
    }

    @Test
    void activatingAnOlderVersionSwitchesTheActiveResume() throws Exception {
        Cookie student = newStudent();
        long v1 = mapper.readTree(upload(student, pdf("one"), "1.pdf", "application/pdf").andReturn().getResponse().getContentAsString()).get("id").asLong();
        upload(student, pdf("two"), "2.pdf", "application/pdf").andExpect(status().isCreated());

        mvc.perform(put("/api/students/resume/" + v1 + "/activate").cookie(student).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));
        mvc.perform(get("/api/students/resumes").cookie(student))
                .andExpect(jsonPath("$[?(@.versionNo==1)].active").value(hasItem(true)))
                .andExpect(jsonPath("$[?(@.versionNo==2)].active").value(hasItem(false)));
    }

    @Test
    void resumeAnalysisGivesExplainableSuggestionsAndSkillMatching() throws Exception {
        Cookie student = newStudent();
        send(put("/api/students/skills"), student, Map.of("skills", List.of(
                Map.of("name", "Java", "proficiency", "ADVANCED"),
                Map.of("name", "Docker", "proficiency", "BEGINNER")))).andExpect(status().isOk());
        long id = mapper.readTree(upload(student,
                pdf("Asha Rao", "asha@example.com", "Skills", "Java Python Spring Boot", "Projects", "Campus app"),
                "cv.pdf", "application/pdf").andReturn().getResponse().getContentAsString()).get("id").asLong();

        mvc.perform(get("/api/students/resume/" + id + "/analysis").cookie(student))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sectionsFound", hasItem("Skills")))
                .andExpect(jsonPath("$.sectionsFound", hasItem("Projects")))
                .andExpect(jsonPath("$.matchedSkills", hasItem("Java")))
                .andExpect(jsonPath("$.missingSkills", hasItem("Docker")))
                .andExpect(jsonPath("$.suggestions[?(@.code=='MISSING_EDUCATION')]").exists())
                .andExpect(jsonPath("$.suggestions[?(@.code=='SKILLS_NOT_ON_PROFILE')].message", hasItem(containsString("Python"))))
                .andExpect(jsonPath("$.suggestions[?(@.code=='TOO_SHORT')]").exists());
    }

    // ---------------------------------------------------------------- photo

    @Test
    void photoUploadAcceptsRealImagesOnlyAndIsServedBack() throws Exception {
        Cookie student = newStudent();
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        mvc.perform(multipart("/api/students/me/photo").file(new MockMultipartFile("file", "me.png", "image/png", png))
                .cookie(student).with(csrf())).andExpect(status().isNoContent());
        byte[] back = mvc.perform(get("/api/students/me/photo").cookie(student))
                .andExpect(status().isOk()).andExpect(header().string("Content-Type", "image/png"))
                .andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(png, back);
        mvc.perform(get("/api/students/me").cookie(student)).andExpect(jsonPath("$.hasPhoto").value(true));

        mvc.perform(multipart("/api/students/me/photo").file(new MockMultipartFile("file", "me.png", "image/png", "<svg onload=alert(1)>".getBytes()))
                .cookie(student).with(csrf())).andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/students/me/photo").file(new MockMultipartFile("file", "me.jpg", "image/jpeg", new byte[3 * 1024 * 1024]))
                .cookie(student).with(csrf())).andExpect(status().isBadRequest());
    }

    @Test
    void photoIsPrivateToTheOwner() throws Exception {
        Cookie other = newStudent();
        mvc.perform(get("/api/students/me/photo").cookie(other)).andExpect(status().isNotFound());
        mvc.perform(get("/api/students/me/photo")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- change password

    @Test
    void changePasswordRequiresCurrentPasswordAndKeepsThisDeviceSignedIn() throws Exception {
        Cookie student = newStudent();
        String email = lastStudentEmail;
        String newPw = "N3w!Secure#Passw0rd";

        send(post("/api/auth/change-password"), student,
                Map.of("currentPassword", "Wr0ng!Passw0rd", "newPassword", newPw, "confirmPassword", newPw))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[0].field").value("currentPassword"));

        send(post("/api/auth/change-password"), student,
                Map.of("currentPassword", PW, "newPassword", PW, "confirmPassword", PW))
                .andExpect(status().isBadRequest());

        send(post("/api/auth/change-password"), student,
                Map.of("currentPassword", PW, "newPassword", "weak", "confirmPassword", "weak"))
                .andExpect(status().isBadRequest());

        var res = send(post("/api/auth/change-password"), student,
                Map.of("currentPassword", PW, "newPassword", newPw, "confirmPassword", newPw))
                .andExpect(status().isOk()).andReturn();
        assertTrue(res.getResponse().getHeaders("Set-Cookie").stream().anyMatch(c -> c.startsWith("ch_refresh")));
        json(post("/api/auth/login"), Map.of("email", email, "password", PW)).andExpect(status().isUnauthorized());
        json(post("/api/auth/login"), Map.of("email", email, "password", newPw)).andExpect(status().isOk());
    }

    @Test
    void changePasswordNeedsLoginAndCsrf() throws Exception {
        json(post("/api/auth/change-password"), Map.of("currentPassword", "a", "newPassword", "b", "confirmPassword", "b"))
                .andExpect(status().isForbidden()); // anonymous and no CSRF
        Cookie student = newStudent();
        mvc.perform(post("/api/auth/change-password").cookie(student).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isForbidden()); // logged in but no CSRF
    }
}
