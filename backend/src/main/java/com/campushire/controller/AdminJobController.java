package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.JobDtos.JobResponse;
import com.campushire.dto.JobDtos.JobStatusChange;
import com.campushire.entity.enums.JobStatus;
import com.campushire.security.AuthUser;
import com.campushire.service.JobService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Placement-office monitoring of every job posting. */
@RestController
@RequestMapping("/api/admin/jobs")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminJobController {

    private final JobService jobs;

    @GetMapping
    public PageResponse<JobResponse> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                          @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return jobs.adminList(status, q, page, size);
    }

    @PatchMapping("/{id}/status")
    public JobResponse status(@AuthenticationPrincipal AuthUser me, @PathVariable Long id,
                              @Valid @RequestBody JobStatusChange body, HttpServletRequest req) {
        return jobs.adminChangeStatus(me.id(), id, JobStatus.valueOf(body.status()), req.getRemoteAddr());
    }
}
