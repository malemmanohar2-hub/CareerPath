package com.campushire.controller;

import com.campushire.dto.ReviewDtos.BulkResult;
import com.campushire.dto.ReviewDtos.BulkStatusRequest;
import com.campushire.dto.ReviewDtos.CandidateReview;
import com.campushire.dto.ReviewDtos.CompareView;
import com.campushire.dto.ReviewDtos.CriteriaRequest;
import com.campushire.dto.ReviewDtos.CriteriaView;
import com.campushire.dto.ReviewDtos.NotesRequest;
import com.campushire.dto.ReviewDtos.ScoreOverrideRequest;
import com.campushire.dto.ReviewDtos.Scorecard;
import com.campushire.security.AuthUser;
import com.campushire.service.ResumeService;
import com.campushire.service.ReviewService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule). Every record is looked up through the recruiter's own company, so other ids are 404. */
@RestController
@RequestMapping("/api/recruiters")
@RequiredArgsConstructor
public class RecruiterReviewController {

    private final ReviewService review;

    @GetMapping("/applications/{id}")
    public CandidateReview get(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return review.review(u.id(), id);
    }

    /** The resume version the student applied with. ?inline=true previews in the page, otherwise it downloads. */
    @GetMapping("/applications/{id}/resume")
    public ResponseEntity<byte[]> resume(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                         @RequestParam(value = "inline", defaultValue = "false") boolean inline) {
        ResumeService.Download d = review.resume(u.id(), id);
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(d.resume().getOriginalFilename()).build();
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore())
                .body(d.data());
    }

    @PutMapping("/applications/{id}/notes")
    public ResponseEntity<Void> notes(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody NotesRequest body) {
        review.setNotes(u.id(), id, body.notes());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/applications/{id}/scores/{code}")
    public Scorecard setScore(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @PathVariable String code,
                              @Valid @RequestBody ScoreOverrideRequest body) {
        return review.setScore(u.id(), id, code, body.score(), body.reason());
    }

    @DeleteMapping("/applications/{id}/scores/{code}")
    public Scorecard clearScore(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @PathVariable String code) {
        return review.clearScore(u.id(), id, code);
    }

    /** ?ids=1,2,3 : two to four applicants of the same job. */
    @GetMapping("/applications/compare")
    public CompareView compare(@AuthenticationPrincipal AuthUser u, @RequestParam("ids") List<Long> ids) {
        return review.compare(u.id(), ids);
    }

    @PostMapping("/applications/bulk-status")
    public BulkResult bulkStatus(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody BulkStatusRequest body) {
        return review.bulkStatus(u.id(), body.applicationIds(), body.status(), body.remarks());
    }

    @GetMapping("/jobs/{id}/criteria")
    public CriteriaView criteria(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return review.criteria(u.id(), id);
    }

    @PutMapping("/jobs/{id}/criteria")
    public CriteriaView saveCriteria(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody CriteriaRequest body) {
        return review.saveCriteria(u.id(), id, body.weights());
    }
}
