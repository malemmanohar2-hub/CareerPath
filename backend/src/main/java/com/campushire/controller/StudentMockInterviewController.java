package com.campushire.controller;

import com.campushire.dto.MockInterviewDtos.AnswerFeedback;
import com.campushire.dto.MockInterviewDtos.AnswerRequest;
import com.campushire.dto.MockInterviewDtos.FinishResult;
import com.campushire.dto.MockInterviewDtos.HistoryItem;
import com.campushire.dto.MockInterviewDtos.SessionDetail;
import com.campushire.dto.MockInterviewDtos.SessionStart;
import com.campushire.dto.MockInterviewDtos.StartRequest;
import com.campushire.mockinterview.MockInterviewService;
import com.campushire.security.AuthUser;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The mock interview coach. STUDENT role only (via /api/students/**); a student only ever reaches their own sessions. */
@RestController
@RequestMapping("/api/students/mock-interviews")
@RequiredArgsConstructor
public class StudentMockInterviewController {

    private final MockInterviewService service;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SessionStart start(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody StartRequest body) {
        return service.start(u.id(), body);
    }

    @PostMapping("/{id}/answers")
    public AnswerFeedback answer(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody AnswerRequest body) {
        return service.answer(u.id(), id, body);
    }

    @PostMapping("/{id}/finish")
    public FinishResult finish(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return service.finish(u.id(), id);
    }

    @GetMapping
    public List<HistoryItem> list(@AuthenticationPrincipal AuthUser u) {
        return service.list(u.id());
    }

    @GetMapping("/{id}")
    public SessionDetail get(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return service.get(u.id(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        service.delete(u.id(), id);
    }
}
