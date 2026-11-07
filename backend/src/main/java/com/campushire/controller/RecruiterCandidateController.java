package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.Phase9Dtos.CandidateDetail;
import com.campushire.dto.Phase9Dtos.CandidateRow;
import com.campushire.dto.Phase9Dtos.InviteRequest;
import com.campushire.dto.Phase9Dtos.RecruiterAnalytics;
import com.campushire.security.AuthUser;
import com.campushire.service.AnalyticsService;
import com.campushire.service.CandidateService;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule): candidate search, invitations and the company's hiring analytics. */
@RestController
@RequestMapping("/api/recruiters")
@RequiredArgsConstructor
public class RecruiterCandidateController {

    private final CandidateService candidates;
    private final AnalyticsService analytics;

    /** ?skills=Java,SQL (the student must have all of them), plus optional q, department, minCgpa, graduationYear, maxBacklogs. */
    @GetMapping("/candidates")
    public PageResponse<CandidateRow> search(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String q,
                                             @RequestParam(required = false) String skills, @RequestParam(required = false) String department,
                                             @RequestParam(required = false) BigDecimal minCgpa, @RequestParam(required = false) Integer graduationYear,
                                             @RequestParam(required = false) Integer maxBacklogs, @RequestParam(defaultValue = "0") int page,
                                             @RequestParam(defaultValue = "20") int size) {
        List<String> skillList = skills == null || skills.isBlank() ? List.of() : Arrays.stream(skills.split(",")).limit(10).toList();
        return candidates.search(u.id(), q, skillList, department, minCgpa, graduationYear, maxBacklogs, page, size);
    }

    @GetMapping("/candidates/{profileId}")
    public CandidateDetail detail(@AuthenticationPrincipal AuthUser u, @PathVariable Long profileId) {
        return candidates.detail(u.id(), profileId);
    }

    @PostMapping("/candidates/{profileId}/invite")
    public ResponseEntity<Void> invite(@AuthenticationPrincipal AuthUser u, @PathVariable Long profileId, @Valid @RequestBody InviteRequest body) {
        candidates.invite(u.id(), profileId, body.jobId(), body.message());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/analytics")
    public RecruiterAnalytics analytics(@AuthenticationPrincipal AuthUser u) {
        return analytics.recruiter(u.id());
    }
}
