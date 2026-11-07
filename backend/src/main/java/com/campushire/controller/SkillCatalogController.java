package com.campushire.controller;

import com.campushire.dto.StudentDtos.SkillResponse;
import com.campushire.service.PortfolioService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Shared skills catalogue used for autocomplete (students) and skill requirements (recruiters, later). */
@RestController
@RequestMapping("/api/skills")
@RequiredArgsConstructor
public class SkillCatalogController {

    private final PortfolioService portfolio;

    @GetMapping
    public List<SkillResponse> search(@RequestParam(value = "q", defaultValue = "") String q) {
        return portfolio.searchCatalogue(q.length() > 80 ? q.substring(0, 80) : q);
    }
}
