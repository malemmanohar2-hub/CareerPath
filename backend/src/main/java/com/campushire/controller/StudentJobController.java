package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.JobDtos.CompanyCard;
import com.campushire.dto.JobDtos.CompanyProfileView;
import com.campushire.dto.JobDtos.StudentJobSummary;
import com.campushire.dto.JobDtos.StudentJobView;
import com.campushire.security.AuthUser;
import com.campushire.service.StudentJobService;
import java.math.BigDecimal;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** STUDENT only (URL rule). Eligibility in every response is computed on the server for the logged-in student. */
@RestController
@RequestMapping("/api/students")
@RequiredArgsConstructor
public class StudentJobController {

    private final StudentJobService studentJobs;

    @GetMapping("/jobs")
    public PageResponse<StudentJobView> browse(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String q,
                                               @RequestParam(required = false) String type, @RequestParam(required = false) String mode,
                                               @RequestParam(required = false) String sort, @RequestParam(required = false) BigDecimal minSalary,
                                               @RequestParam(required = false) Integer postedWithinDays,
                                               @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "12") int size) {
        return studentJobs.browse(u.id(), q, type, mode, sort, minSalary, postedWithinDays, page, size);
    }

    @GetMapping("/saved-jobs")
    public List<StudentJobView> saved(@AuthenticationPrincipal AuthUser u) {
        return studentJobs.saved(u.id());
    }

    @PutMapping("/jobs/{id}/save")
    public ResponseEntity<Void> save(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        studentJobs.save(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/jobs/{id}/save")
    public ResponseEntity<Void> unsave(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        studentJobs.unsave(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/jobs/{id}/similar")
    public List<StudentJobView> similar(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return studentJobs.similar(u.id(), id);
    }

    @GetMapping("/companies")
    public PageResponse<CompanyCard> companies(@RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page,
                                               @RequestParam(defaultValue = "12") int size) {
        return studentJobs.companies(q, page, size);
    }

    @GetMapping("/companies/{id}")
    public CompanyProfileView company(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return studentJobs.company(u.id(), id);
    }

    @GetMapping("/jobs/summary")
    public StudentJobSummary summary(@AuthenticationPrincipal AuthUser u) {
        return studentJobs.summary(u.id());
    }

    @GetMapping("/jobs/{id}")
    public StudentJobView detail(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return studentJobs.detail(u.id(), id);
    }

    @GetMapping("/eligible-jobs")
    public List<StudentJobView> eligible(@AuthenticationPrincipal AuthUser u) {
        return studentJobs.eligible(u.id());
    }
}
