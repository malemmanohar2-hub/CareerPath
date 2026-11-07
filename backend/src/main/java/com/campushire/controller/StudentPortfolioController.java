package com.campushire.controller;

import com.campushire.dto.StudentDtos.CertificationRequest;
import com.campushire.dto.StudentDtos.CertificationResponse;
import com.campushire.dto.StudentDtos.InternshipRequest;
import com.campushire.dto.StudentDtos.InternshipResponse;
import com.campushire.dto.StudentDtos.ProjectRequest;
import com.campushire.dto.StudentDtos.ProjectResponse;
import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.dto.StudentDtos.SkillsRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.PortfolioService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/students")
@RequiredArgsConstructor
public class StudentPortfolioController {

    private final PortfolioService portfolio;

    // ---- projects
    @GetMapping("/projects")
    public List<ProjectResponse> projects(@AuthenticationPrincipal AuthUser u) {
        return portfolio.listProjects(u.id());
    }

    @PostMapping("/projects")
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectResponse addProject(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ProjectRequest body) {
        return portfolio.addProject(u.id(), body);
    }

    @PutMapping("/projects/{id}")
    public ProjectResponse updateProject(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                         @Valid @RequestBody ProjectRequest body) {
        return portfolio.updateProject(u.id(), id, body);
    }

    @DeleteMapping("/projects/{id}")
    public ResponseEntity<Void> deleteProject(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        portfolio.deleteProject(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- certifications
    @GetMapping("/certifications")
    public List<CertificationResponse> certifications(@AuthenticationPrincipal AuthUser u) {
        return portfolio.listCertifications(u.id());
    }

    @PostMapping("/certifications")
    @ResponseStatus(HttpStatus.CREATED)
    public CertificationResponse addCertification(@AuthenticationPrincipal AuthUser u,
                                                  @Valid @RequestBody CertificationRequest body) {
        return portfolio.addCertification(u.id(), body);
    }

    @PutMapping("/certifications/{id}")
    public CertificationResponse updateCertification(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                                     @Valid @RequestBody CertificationRequest body) {
        return portfolio.updateCertification(u.id(), id, body);
    }

    @DeleteMapping("/certifications/{id}")
    public ResponseEntity<Void> deleteCertification(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        portfolio.deleteCertification(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- internships / work experience
    @GetMapping("/internships")
    public List<InternshipResponse> internships(@AuthenticationPrincipal AuthUser u) {
        return portfolio.listInternships(u.id());
    }

    @PostMapping("/internships")
    @ResponseStatus(HttpStatus.CREATED)
    public InternshipResponse addInternship(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody InternshipRequest body) {
        return portfolio.addInternship(u.id(), body);
    }

    @PutMapping("/internships/{id}")
    public InternshipResponse updateInternship(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                               @Valid @RequestBody InternshipRequest body) {
        return portfolio.updateInternship(u.id(), id, body);
    }

    @DeleteMapping("/internships/{id}")
    public ResponseEntity<Void> deleteInternship(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        portfolio.deleteInternship(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- skills
    @GetMapping("/skills")
    public List<SkillResponse> skills(@AuthenticationPrincipal AuthUser u) {
        return portfolio.listSkills(u.id());
    }

    @PutMapping("/skills")
    public List<SkillResponse> replaceSkills(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody SkillsRequest body) {
        return portfolio.replaceSkills(u.id(), body.skills());
    }
}
