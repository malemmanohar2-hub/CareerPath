package com.campushire.controller;

import com.campushire.dto.AdvancedDtos.CertificateView;
import com.campushire.dto.AdvancedDtos.JobMatch;
import com.campushire.dto.AdvancedDtos.SkillInsights;
import com.campushire.security.AuthUser;
import com.campushire.service.CredentialService;
import com.campushire.service.JobMatchService;
import com.campushire.service.SkillInsightsService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** STUDENT only (URL rule). Job match, skill insights and placement certificates; the logic lives in the services. */
@RestController
@RequestMapping("/api/students")
@RequiredArgsConstructor
public class StudentAdvancedController {

    private final JobMatchService matches;
    private final SkillInsightsService insights;
    private final CredentialService credentials;

    @GetMapping("/jobs/{id}/match")
    public JobMatch match(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return matches.match(u.id(), id);
    }

    @GetMapping("/insights/skills")
    public SkillInsights skillInsights(@AuthenticationPrincipal AuthUser u) {
        return insights.skills(u.id());
    }

    /** Idempotent: 200 with the same credential every time, created on the first call. */
    @PostMapping("/offers/{id}/certificate")
    @ResponseStatus(HttpStatus.OK)
    public CertificateView certify(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return credentials.issue(u.id(), id);
    }

    @GetMapping("/certificates")
    public List<CertificateView> certificates(@AuthenticationPrincipal AuthUser u) {
        return credentials.list(u.id());
    }
}
