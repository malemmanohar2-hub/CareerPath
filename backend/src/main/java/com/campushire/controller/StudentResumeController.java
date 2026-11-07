package com.campushire.controller;

import com.campushire.dto.StudentDtos.ResumeAnalysis;
import com.campushire.dto.StudentDtos.ResumeResponse;
import com.campushire.security.AuthUser;
import com.campushire.service.ResumeService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** A student can only ever reach their own resumes. Recruiter/admin access arrives with applications (Phase 7). */
@RestController
@RequestMapping("/api/students")
@RequiredArgsConstructor
public class StudentResumeController {

    private final ResumeService resumes;

    @PostMapping(value = "/resume", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ResumeResponse upload(@AuthenticationPrincipal AuthUser u, @RequestPart("file") MultipartFile file,
                                 @RequestParam(value = "label", required = false) String label) {
        return resumes.upload(u.id(), file, label);
    }

    @GetMapping("/resumes")
    public List<ResumeResponse> list(@AuthenticationPrincipal AuthUser u) {
        return resumes.list(u.id());
    }

    @PutMapping("/resume/{id}/activate")
    public ResumeResponse activate(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return resumes.activate(u.id(), id);
    }

    @GetMapping("/resume/{id}/analysis")
    public ResumeAnalysis analysis(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                   @RequestParam(value = "jobId", required = false) Long jobId) {
        return resumes.analyze(u.id(), id, jobId);
    }

    /** ?inline=true for in-page preview, otherwise a download. Always served as application/pdf, never sniffed. */
    @GetMapping("/resume/{id}/file")
    public ResponseEntity<byte[]> file(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                       @RequestParam(value = "inline", defaultValue = "false") boolean inline) {
        ResumeService.Download d = resumes.download(u.id(), id);
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(d.resume().getOriginalFilename()).build();
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .cacheControl(CacheControl.noStore())
                .body(d.data());
    }
}
