package com.campushire.controller;

import com.campushire.dto.ApplicationDtos.ApplicationResponse;
import com.campushire.dto.ApplicationDtos.ApplyRequest;
import com.campushire.dto.ApplicationDtos.StatusChangeRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.ApplicationService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/applications")
@RequiredArgsConstructor
public class ApplicationController {

    private final ApplicationService applications;

    @PostMapping
    @PreAuthorize("hasRole('STUDENT')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApplicationResponse apply(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ApplyRequest body) {
        return applications.apply(u.id(), body.jobId());
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('STUDENT')")
    public List<ApplicationResponse> mine(@AuthenticationPrincipal AuthUser u) {
        return applications.mine(u.id());
    }

    /** Student (own), recruiter (their company's jobs) or admin. Everyone else gets 404. */
    @GetMapping("/{id}")
    public ApplicationResponse get(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return applications.get(u.id(), u.role(), id);
    }

    /** Recruiter: forward moves. Student: withdraw, accept or decline an offer. Admin: read-only (403). */
    @PatchMapping("/{id}/status")
    public ApplicationResponse status(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                      @Valid @RequestBody StatusChangeRequest body) {
        return applications.changeStatus(u.id(), u.role(), id, body.status(), body.remarks());
    }
}
