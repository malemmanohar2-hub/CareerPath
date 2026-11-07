package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.JobDtos.JobRequest;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.JobStatusChange;
import com.campushire.dto.JobDtos.JobSummary;
import com.campushire.entity.enums.JobStatus;
import com.campushire.security.AuthUser;
import com.campushire.service.JobService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule). Creating/changing jobs additionally requires an APPROVED company (checked in the service). */
@RestController
@RequestMapping("/api/recruiters/jobs")
@RequiredArgsConstructor
public class RecruiterJobController {

    private final JobService jobs;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public JobResponse create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody JobRequest body) {
        return jobs.create(u.id(), body);
    }

    @GetMapping
    public PageResponse<JobSummary> list(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String status,
                                         @RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "20") int size) {
        return jobs.list(u.id(), status, q, page, size);
    }

    @GetMapping("/summary")
    public com.campushire.dto.JobDtos.RecruiterSummary summary(@AuthenticationPrincipal AuthUser u) {
        return jobs.summary(u.id());
    }

    @GetMapping("/{id}")
    public JobResponse get(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return jobs.get(u.id(), id);
    }

    @PutMapping("/{id}")
    public JobResponse update(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody JobRequest body) {
        return jobs.update(u.id(), id, body);
    }

    @PostMapping("/{id}/duplicate")
    @ResponseStatus(HttpStatus.CREATED)
    public JobResponse duplicate(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return jobs.duplicate(u.id(), id);
    }

    @PatchMapping("/{id}/status")
    public JobResponse status(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody JobStatusChange body) {
        return jobs.changeStatus(u.id(), id, JobStatus.valueOf(body.status()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        jobs.delete(u.id(), id);
        return ResponseEntity.noContent().build();
    }
}
