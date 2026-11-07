package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.ApplicationDtos.RecruiterApplicationRow;
import com.campushire.exception.ApiException;
import com.campushire.security.AuthUser;
import com.campushire.service.ApplicationService;
import com.campushire.service.ReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule): applicants of the recruiter's own company. */
@RestController
@RequestMapping("/api/recruiters/applications")
@RequiredArgsConstructor
public class RecruiterApplicationController {

    private final ApplicationService applications;
    private final ReviewService review;

    /** sort=match needs a job and orders its applicants by their advisory match score (best first). */
    @GetMapping
    public PageResponse<RecruiterApplicationRow> list(@AuthenticationPrincipal AuthUser u,
                                                      @RequestParam(required = false) Long jobId,
                                                      @RequestParam(required = false) String status,
                                                      @RequestParam(required = false) String q,
                                                      @RequestParam(required = false) String sort,
                                                      @RequestParam(defaultValue = "0") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        if (sort == null || sort.isBlank() || "recent".equalsIgnoreCase(sort)) {
            return applications.recruiterList(u.id(), jobId, status, q, page, size);
        }
        if ("match".equalsIgnoreCase(sort)) {
            return review.ranked(u.id(), jobId, status, q, page, size);
        }
        throw ApiException.badRequest("Unknown sort: " + sort, "sort");
    }
}
