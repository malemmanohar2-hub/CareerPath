package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.dto.JobDtos.EligibilityCheck;
import com.campushire.dto.JobDtos.EligibilityResult;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.JobStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class EligibilityServiceTest {

    private final EligibilityService engine = new EligibilityService();
    private final Instant now = Instant.now();

    private Job job() {
        Job j = new Job();
        j.setStatus(JobStatus.PUBLISHED);
        j.setApplicationDeadline(now.plus(10, ChronoUnit.DAYS));
        j.setMinCgpa(new BigDecimal("7.5"));
        j.setMaxActiveBacklogs(0);
        j.setGraduationYear(2026);
        j.setAllowedDepartments("Information Technology,Computer Science & Engineering");
        return j;
    }

    private StudentProfile student() {
        StudentProfile s = new StudentProfile();
        s.setEnrollmentStatus("VERIFIED");
        s.setCgpa(new BigDecimal("8.2"));
        s.setDepartment("Information Technology");
        s.setGraduationYear(2026);
        s.setActiveBacklogs(0);
        return s;
    }

    private EligibilityResult run(Job j, StudentProfile s, List<String> required, List<String> preferred, String... have) {
        return engine.evaluate(j, s, Set.of(have), required, preferred, now);
    }

    private static String state(EligibilityResult r, String code) {
        return r.checks().stream().filter(c -> c.code().equals(code)).map(EligibilityCheck::state).findFirst().orElseThrow();
    }

    @Test
    void qualifiedStudentIsEligible() {
        EligibilityResult r = run(job(), student(), List.of("java"), List.of(), "java");
        assertEquals("ELIGIBLE", r.status());
        assertTrue(r.checks().stream().allMatch(c -> c.state().equals("PASS")));
        assertEquals(100, r.skillMatchPercent());
    }

    @Test
    void cgpaBelowMinimumFailsWithAnExplanation() {
        StudentProfile s = student();
        s.setCgpa(new BigDecimal("7.4"));
        EligibilityResult r = run(job(), s, List.of(), List.of());
        assertEquals("NOT_ELIGIBLE", r.status());
        assertEquals("FAIL", state(r, "CGPA"));
        assertTrue(r.checks().stream().filter(c -> c.code().equals("CGPA")).findFirst().orElseThrow().detail().contains("below"));
    }

    @Test
    void cgpaExactlyAtTheMinimumPasses() {
        StudentProfile s = student();
        s.setCgpa(new BigDecimal("7.50"));
        assertEquals("PASS", state(run(job(), s, List.of(), List.of()), "CGPA"));
    }

    @Test
    void missingCgpaIsUnknownNotFailed() {
        StudentProfile s = student();
        s.setCgpa(null);
        EligibilityResult r = run(job(), s, List.of(), List.of());
        assertEquals("UNKNOWN", state(r, "CGPA"));
        assertEquals("NOT_VERIFIED", r.status());
    }

    @Test
    void noMinimumCgpaMeansCgpaIsNotRequired() {
        Job j = job();
        j.setMinCgpa(BigDecimal.ZERO);
        StudentProfile s = student();
        s.setCgpa(null);
        assertEquals("PASS", state(run(j, s, List.of(), List.of()), "CGPA"));
    }

    @Test
    void departmentMustBeInTheAllowedList_caseInsensitively() {
        StudentProfile s = student();
        s.setDepartment("information technology");
        assertEquals("PASS", state(run(job(), s, List.of(), List.of()), "DEPARTMENT"));
        s.setDepartment("Civil Engineering");
        EligibilityResult r = run(job(), s, List.of(), List.of());
        assertEquals("FAIL", state(r, "DEPARTMENT"));
        assertEquals("NOT_ELIGIBLE", r.status());
    }

    @Test
    void emptyDepartmentListMeansEveryDepartment() {
        Job j = job();
        j.setAllowedDepartments(null);
        StudentProfile s = student();
        s.setDepartment("Anything");
        assertEquals("PASS", state(run(j, s, List.of(), List.of()), "DEPARTMENT"));
    }

    @Test
    void graduationYearMustMatchWhenSpecified() {
        StudentProfile s = student();
        s.setGraduationYear(2027);
        assertEquals("FAIL", state(run(job(), s, List.of(), List.of()), "GRADUATION_YEAR"));
        s.setGraduationYear(null);
        assertEquals("UNKNOWN", state(run(job(), s, List.of(), List.of()), "GRADUATION_YEAR"));
        Job any = job();
        any.setGraduationYear(null);
        assertEquals("PASS", state(run(any, s, List.of(), List.of()), "GRADUATION_YEAR"));
    }

    @Test
    void activeBacklogsAboveTheLimitFail() {
        StudentProfile s = student();
        s.setActiveBacklogs(1);
        assertEquals("FAIL", state(run(job(), s, List.of(), List.of()), "BACKLOGS"));
        Job lenient = job();
        lenient.setMaxActiveBacklogs(2);
        assertEquals("PASS", state(run(lenient, s, List.of(), List.of()), "BACKLOGS"));
    }

    @Test
    void missingRequiredSkillsFailAndAreListed() {
        EligibilityResult r = run(job(), student(), List.of("Java", "Docker"), List.of("Kubernetes"), "java");
        assertEquals("NOT_ELIGIBLE", r.status());
        assertEquals(List.of("Docker"), r.missingRequiredSkills());
        assertEquals(List.of("Kubernetes"), r.missingPreferredSkills());
    }

    @Test
    void preferredSkillsNeverAffectEligibility() {
        EligibilityResult r = run(job(), student(), List.of(), List.of("Kubernetes", "Terraform"));
        assertEquals("ELIGIBLE", r.status());
        assertEquals(0, r.skillMatchPercent());
    }

    @Test
    void skillMatchWeightsRequiredTwiceAsMuchAsPreferred() {
        // required: java(have), docker(missing) -> 2 of 4 points; preferred: sql(have) -> 1 of 1; total 3 of 5 = 60
        assertEquals(60, EligibilityService.skillMatch(List.of("Java", "Docker"), List.of("SQL"), Set.of("java", "sql")));
        assertEquals(100, EligibilityService.skillMatch(List.of(), List.of(), Set.of()));
    }

    @Test
    void unverifiedEnrolmentMakesTheResultNotVerifiedEvenIfEverythingElsePasses() {
        StudentProfile s = student();
        s.setEnrollmentStatus("UNVERIFIED");
        EligibilityResult r = run(job(), s, List.of(), List.of());
        assertEquals("NOT_VERIFIED", r.status());
        assertEquals("UNKNOWN", state(r, "ENROLLMENT"));
    }

    @Test
    void aRejectedEnrolmentIsExplained() {
        StudentProfile s = student();
        s.setEnrollmentStatus("REJECTED");
        EligibilityResult r = run(job(), s, List.of(), List.of());
        assertEquals("NOT_VERIFIED", r.status());
        assertTrue(r.checks().stream().filter(c -> c.code().equals("ENROLLMENT")).findFirst().orElseThrow().detail().contains("rejected"));
    }

    @Test
    void aKnownMismatchBeatsAnUnknown() {
        StudentProfile s = student();
        s.setEnrollmentStatus("UNVERIFIED"); // unknown
        s.setActiveBacklogs(3);               // known failure
        assertEquals("NOT_ELIGIBLE", run(job(), s, List.of(), List.of()).status());
    }

    @Test
    void closedDraftAndExpiredJobsAreNotOpen() {
        Job closed = job();
        closed.setStatus(JobStatus.CLOSED);
        assertEquals("FAIL", state(run(closed, student(), List.of(), List.of()), "JOB_OPEN"));
        Job draft = job();
        draft.setStatus(JobStatus.DRAFT);
        assertEquals("NOT_ELIGIBLE", run(draft, student(), List.of(), List.of()).status());
        Job expired = job();
        expired.setApplicationDeadline(now.minus(1, ChronoUnit.SECONDS));
        EligibilityResult r = run(expired, student(), List.of(), List.of());
        assertEquals("FAIL", state(r, "DEADLINE"));
        assertEquals("NOT_ELIGIBLE", r.status());
    }

    @Test
    void departmentListParsingTrimsAndIgnoresBlanks() {
        assertEquals(List.of("A", "B"), EligibilityService.splitDepartments(" A , B ,, "));
        assertEquals(List.of(), EligibilityService.splitDepartments(null));
        assertEquals(List.of(), EligibilityService.splitDepartments("  "));
    }
}
