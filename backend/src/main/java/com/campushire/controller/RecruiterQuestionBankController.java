package com.campushire.controller;

import com.campushire.service.QuestionBankService;
import com.campushire.service.QuestionBankService.Bank;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RECRUITER only (URL rule). The bank contains the answer keys, so it is never sent to students or served as a public file. */
@RestController
@RequestMapping("/api/recruiters/question-bank")
@RequiredArgsConstructor
public class RecruiterQuestionBankController {

    private final QuestionBankService bank;

    @GetMapping
    public ResponseEntity<Bank> get() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate()).body(bank.bank());
    }
}
