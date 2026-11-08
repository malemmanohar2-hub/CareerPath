package com.campushire.controller;

import com.campushire.dto.LeaderboardDtos.LeaderboardView;
import com.campushire.dto.LeaderboardDtos.OptInRequest;
import com.campushire.dto.LeaderboardDtos.OptInView;
import com.campushire.leaderboard.LeaderboardService;
import com.campushire.security.AuthUser;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The opt-in leaderboard. STUDENT role only (via /api/students/**). Viewing needs no opt-in; appearing does. */
@RestController
@RequestMapping("/api/students/leaderboard")
@RequiredArgsConstructor
public class StudentLeaderboardController {

    private final LeaderboardService leaderboard;

    @GetMapping
    public LeaderboardView view(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String scope,
                                @RequestParam(required = false) String period) {
        return leaderboard.view(u.id(), scope, period);
    }

    @PutMapping("/opt-in")
    public OptInView optIn(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody OptInRequest body) {
        return leaderboard.setOptIn(u.id(), body.optIn());
    }
}
