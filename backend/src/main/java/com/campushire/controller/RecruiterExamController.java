package com.campushire.controller;

import com.campushire.dto.ExamDtos.DecideRequest;
import com.campushire.dto.ExamDtos.DecideResult;
import com.campushire.dto.ExamDtos.ExamRequest;
import com.campushire.dto.ExamDtos.ExamResults;
import com.campushire.dto.ExamDtos.ExamSummary;
import com.campushire.dto.ExamDtos.ExamView;
import com.campushire.dto.ExamDtos.ResultRow;
import com.campushire.dto.ExamDtos.WindowRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.ExamService;
import jakarta.validation.Valid;
import java.util.List;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule). Exams of the recruiter's own company only; anything else is a 404. */
@RestController
@RequestMapping("/api/recruiters/exams")
@RequiredArgsConstructor
public class RecruiterExamController {

    private final ExamService exams;

    @GetMapping
    public List<ExamSummary> list(@AuthenticationPrincipal AuthUser u) {
        return exams.list(u.id());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ExamView create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody ExamRequest body) {
        return exams.create(u.id(), body);
    }

    @GetMapping("/{id}")
    public ExamView get(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return exams.get(u.id(), id);
    }

    @PutMapping("/{id}")
    public ExamView update(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody ExamRequest body) {
        return exams.update(u.id(), id, body);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        exams.delete(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/publish")
    public ExamView publish(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return exams.publish(u.id(), id);
    }

    @PostMapping("/{id}/close")
    public ExamView close(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return exams.close(u.id(), id);
    }

    @PatchMapping("/{id}/window")
    public ExamView window(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody WindowRequest body) {
        return exams.extend(u.id(), id, body.closesAt());
    }

    @GetMapping("/{id}/results")
    public ExamResults results(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return exams.results(u.id(), id);
    }

    @PostMapping("/{id}/attempts/{attemptId}/reset")
    public ResultRow reset(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @PathVariable Long attemptId) {
        return exams.resetAttempt(u.id(), id, attemptId);
    }

    @PostMapping("/{id}/decide")
    public DecideResult decide(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody DecideRequest body) {
        return exams.decide(u.id(), id, body);
    }
}
