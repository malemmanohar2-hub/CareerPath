package com.campushire.controller;

import com.campushire.dto.ExamDtos.AnswerAck;
import com.campushire.dto.ExamDtos.AnswerRequest;
import com.campushire.dto.ExamDtos.ExamPaper;
import com.campushire.dto.ExamDtos.StudentExamDetail;
import com.campushire.dto.ExamDtos.StudentExamRow;
import com.campushire.dto.ExamDtos.ViolationAck;
import com.campushire.dto.ExamDtos.ViolationRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.StudentExamService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** STUDENT only (URL rule). A student only ever reaches their own attempt; anything else is a 404. */
@RestController
@RequestMapping("/api/students/exams")
@RequiredArgsConstructor
public class StudentExamController {

    private final StudentExamService exams;

    @GetMapping
    public List<StudentExamRow> list(@AuthenticationPrincipal AuthUser u) {
        return exams.list(u.id());
    }

    @GetMapping("/{examId}")
    public StudentExamDetail get(@AuthenticationPrincipal AuthUser u, @PathVariable Long examId) {
        return exams.get(u.id(), examId);
    }

    /** The paper and the saved answers must never be cached by the browser or a proxy. */
    @PostMapping("/{examId}/start")
    public ResponseEntity<ExamPaper> start(@AuthenticationPrincipal AuthUser u, @PathVariable Long examId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(exams.start(u.id(), examId));
    }

    @PutMapping("/{examId}/answers")
    public ResponseEntity<AnswerAck> answer(@AuthenticationPrincipal AuthUser u, @PathVariable Long examId, @Valid @RequestBody AnswerRequest body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(exams.saveAnswer(u.id(), examId, body));
    }

    @PostMapping("/{examId}/violations")
    public ViolationAck violation(@AuthenticationPrincipal AuthUser u, @PathVariable Long examId, @Valid @RequestBody ViolationRequest body) {
        return exams.violation(u.id(), examId, body.type());
    }

    @PostMapping("/{examId}/submit")
    public StudentExamDetail submit(@AuthenticationPrincipal AuthUser u, @PathVariable Long examId) {
        return exams.submit(u.id(), examId);
    }
}
