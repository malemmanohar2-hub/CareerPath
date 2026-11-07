package com.campushire.controller;

import com.campushire.dto.ExamDtos.ExamResults;
import com.campushire.dto.ExamDtos.ExamSummary;
import com.campushire.service.ExamService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** ADMIN only (URL rule). The placement office can watch every exam but never sees the questions or answers. */
@RestController
@RequestMapping("/api/admin/exams")
@RequiredArgsConstructor
public class AdminExamController {

    private final ExamService exams;

    @GetMapping
    public List<ExamSummary> list() {
        return exams.listAll();
    }

    @GetMapping("/{id}/results")
    public ExamResults results(@PathVariable Long id) {
        return exams.resultsForAdmin(id);
    }
}
