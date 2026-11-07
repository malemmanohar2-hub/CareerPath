package com.campushire.controller;

import com.campushire.dto.Phase9Dtos.VisibilityRequest;
import com.campushire.dto.Phase9Dtos.VisibilityView;
import com.campushire.security.AuthUser;
import com.campushire.service.CandidateService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** STUDENT only (URL rule): whether companies may find me in candidate search. */
@RestController
@RequestMapping("/api/students/visibility")
@RequiredArgsConstructor
public class StudentVisibilityController {

    private final CandidateService candidates;

    @GetMapping
    public VisibilityView get(@AuthenticationPrincipal AuthUser u) {
        return candidates.visibility(u.id());
    }

    @PutMapping
    public VisibilityView set(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody VisibilityRequest body) {
        return candidates.setVisibility(u.id(), body.searchable());
    }
}
