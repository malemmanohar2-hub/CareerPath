package com.campushire.controller;

import com.campushire.dto.BestFitDtos;
import com.campushire.dto.BestFitDtos.BestFitResponse;
import com.campushire.security.AuthUser;
import com.campushire.service.BestFitService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule), approved companies only: the students who fit one of the company's jobs best. */
@RestController
@RequestMapping("/api/recruiters/jobs")
@RequiredArgsConstructor
public class RecruiterBestFitController {

    private final BestFitService bestFit;

    @GetMapping("/{jobId}/best-fit")
    public BestFitResponse bestFit(@AuthenticationPrincipal AuthUser u, @PathVariable Long jobId,
                                   @RequestParam(defaultValue = "" + BestFitDtos.DEFAULT_LIMIT) int limit,
                                   @RequestParam(defaultValue = "0") int minScore) {
        return bestFit.bestFit(u.id(), jobId, limit, minScore);
    }
}
