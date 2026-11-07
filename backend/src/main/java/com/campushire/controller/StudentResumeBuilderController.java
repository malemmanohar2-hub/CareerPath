package com.campushire.controller;

import com.campushire.dto.ResumeBuilderDtos.DraftResponse;
import com.campushire.dto.ResumeBuilderDtos.ImproveRequest;
import com.campushire.dto.ResumeBuilderDtos.ImproveResponse;
import com.campushire.dto.ResumeBuilderDtos.ResumeDraft;
import com.campushire.dto.ResumeBuilderDtos.ReviewRequest;
import com.campushire.dto.ResumeBuilderDtos.ReviewResponse;
import com.campushire.dto.ResumeBuilderDtos.SaveResponse;
import com.campushire.dto.StudentDtos.ResumeResponse;
import com.campushire.resumebuilder.ResumeBuilderService;
import com.campushire.security.AuthUser;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The resume builder. STUDENT role only (via /api/students/**); a student only ever reaches their own draft. */
@RestController
@RequestMapping("/api/students/resume-builder")
@RequiredArgsConstructor
public class StudentResumeBuilderController {

    private final ResumeBuilderService builder;

    @GetMapping
    public DraftResponse get(@AuthenticationPrincipal AuthUser u) {
        return builder.get(u.id());
    }

    @PutMapping
    public SaveResponse save(@AuthenticationPrincipal AuthUser u, @RequestBody ResumeDraft body) {
        return builder.save(u.id(), body);
    }

    /** "Import from my profile": a fresh draft that is not saved. */
    @PostMapping("/prefill")
    public ResumeDraft prefill(@AuthenticationPrincipal AuthUser u) {
        return builder.prefill(u.id());
    }

    @PostMapping("/improve")
    public ImproveResponse improve(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ImproveRequest body) {
        return builder.improve(u.id(), body);
    }

    @PostMapping("/review")
    public ReviewResponse review(@AuthenticationPrincipal AuthUser u, @RequestBody(required = false) ReviewRequest body) {
        return builder.review(u.id(), body == null ? null : body.jobId());
    }

    /** Generates the PDF from the saved draft and stores it like an uploaded resume (it becomes the active one). */
    @PostMapping("/publish")
    @ResponseStatus(HttpStatus.CREATED)
    public ResumeResponse publish(@AuthenticationPrincipal AuthUser u) {
        return builder.publish(u.id());
    }
}
