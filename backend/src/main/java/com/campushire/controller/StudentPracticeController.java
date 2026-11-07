package com.campushire.controller;

import com.campushire.dto.PracticeDtos.CheckRequest;
import com.campushire.dto.PracticeDtos.CheckResponse;
import com.campushire.dto.PracticeDtos.SessionRequest;
import com.campushire.dto.PracticeDtos.SessionResponse;
import com.campushire.dto.PracticeDtos.TopicInfo;
import com.campushire.service.PracticeService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** STUDENT only (URL rule on /api/students/**). Answer keys never leave the server until /check. */
@RestController
@RequestMapping("/api/students/practice")
@RequiredArgsConstructor
public class StudentPracticeController {

    private final PracticeService practice;

    @GetMapping("/topics")
    public List<TopicInfo> topics() {
        return practice.topics();
    }

    @PostMapping("/sessions")
    public SessionResponse session(@RequestBody SessionRequest body) {
        return practice.session(body);
    }

    @PostMapping("/check")
    public CheckResponse check(@RequestBody CheckRequest body) {
        return practice.check(body);
    }
}
