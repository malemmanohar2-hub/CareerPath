package com.campushire.service;

import com.campushire.dto.JobDtos.EligibilityCheck;
import com.campushire.dto.JobDtos.EligibilityResult;
import com.campushire.entity.Job;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.enums.JobStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Rule-based eligibility engine. This is the ONLY place that decides eligibility: the frontend just displays the
 * result and the apply endpoint re-runs it. It is a pure function of (job, student, skills, now), so it is easy to test.
 *
 * Each rule yields PASS, FAIL (known mismatch) or UNKNOWN (the student's own data is missing / not yet verified).
 * Overall: any FAIL -> NOT_ELIGIBLE; otherwise any UNKNOWN -> NOT_VERIFIED; otherwise ELIGIBLE.
 */
@Component
public class EligibilityService {

    public static final String ELIGIBLE = "ELIGIBLE";
    public static final String NOT_ELIGIBLE = "NOT_ELIGIBLE";
    public static final String NOT_VERIFIED = "NOT_VERIFIED";

    public EligibilityResult evaluate(Job job, StudentProfile student, Set<String> studentSkillsLower,
                                      List<String> requiredSkills, List<String> preferredSkills, Instant now) {
        List<EligibilityCheck> checks = new ArrayList<>();

        checks.add(job.getStatus() == JobStatus.PUBLISHED
                ? pass("JOB_OPEN", "Job is open for applications", "Accepting applications")
                : fail("JOB_OPEN", "Job is open for applications", "This job is no longer accepting applications"));

        checks.add(now.isBefore(job.getApplicationDeadline())
                ? pass("DEADLINE", "Application deadline", "The deadline has not passed yet")
                : fail("DEADLINE", "Application deadline", "The deadline has passed"));

        checks.add("VERIFIED".equals(student.getEnrollmentStatus())
                ? pass("ENROLLMENT", "Enrolment verified", "Verified by the placement office")
                : unknown("ENROLLMENT", "Enrolment verified",
                "REJECTED".equals(student.getEnrollmentStatus())
                        ? "Your enrolment was rejected by the placement office. Correct your details and contact them."
                        : "Your enrolment has not been verified by the placement office yet"));

        checks.add(cgpa(job, student));
        checks.add(department(job, student));
        checks.add(graduationYear(job, student));

        checks.add(student.getActiveBacklogs() <= job.getMaxActiveBacklogs()
                ? pass("BACKLOGS", "Active backlogs", student.getActiveBacklogs() + " active (maximum " + job.getMaxActiveBacklogs() + ")")
                : fail("BACKLOGS", "Active backlogs", "You have " + student.getActiveBacklogs() + " active backlogs; this job allows at most " + job.getMaxActiveBacklogs()));

        List<String> missingRequired = missing(requiredSkills, studentSkillsLower);
        List<String> missingPreferred = missing(preferredSkills, studentSkillsLower);
        if (requiredSkills.isEmpty()) {
            checks.add(pass("REQUIRED_SKILLS", "Required skills", "No specific skills required"));
        } else if (missingRequired.isEmpty()) {
            checks.add(pass("REQUIRED_SKILLS", "Required skills", "You have all required skills"));
        } else {
            checks.add(fail("REQUIRED_SKILLS", "Required skills", "Missing: " + String.join(", ", missingRequired)));
        }

        boolean anyFail = checks.stream().anyMatch(c -> "FAIL".equals(c.state()));
        boolean anyUnknown = checks.stream().anyMatch(c -> "UNKNOWN".equals(c.state()));
        String overall = anyFail ? NOT_ELIGIBLE : anyUnknown ? NOT_VERIFIED : ELIGIBLE;
        return new EligibilityResult(overall, checks, skillMatch(requiredSkills, preferredSkills, studentSkillsLower),
                missingRequired, missingPreferred);
    }

    private static EligibilityCheck cgpa(Job job, StudentProfile s) {
        BigDecimal min = job.getMinCgpa();
        if (min == null || min.signum() <= 0) {
            return pass("CGPA", "Minimum CGPA", "No minimum CGPA");
        }
        if (s.getCgpa() == null) {
            return unknown("CGPA", "Minimum CGPA", "Add your CGPA to your profile (minimum " + min + " required)");
        }
        return s.getCgpa().compareTo(min) >= 0
                ? pass("CGPA", "Minimum CGPA", "Your CGPA " + s.getCgpa() + " meets the minimum " + min)
                : fail("CGPA", "Minimum CGPA", "Your CGPA " + s.getCgpa() + " is below the required " + min);
    }

    private static EligibilityCheck department(Job job, StudentProfile s) {
        List<String> allowed = splitDepartments(job.getAllowedDepartments());
        if (allowed.isEmpty()) {
            return pass("DEPARTMENT", "Department", "Open to all departments");
        }
        boolean ok = allowed.stream().anyMatch(d -> d.equalsIgnoreCase(s.getDepartment()));
        return ok ? pass("DEPARTMENT", "Department", s.getDepartment() + " is eligible")
                : fail("DEPARTMENT", "Department", "Open to: " + String.join(", ", allowed) + " (yours: " + s.getDepartment() + ")");
    }

    private static EligibilityCheck graduationYear(Job job, StudentProfile s) {
        if (job.getGraduationYear() == null) {
            return pass("GRADUATION_YEAR", "Graduation year", "Any graduation year");
        }
        if (s.getGraduationYear() == null) {
            return unknown("GRADUATION_YEAR", "Graduation year", "Add your graduation year to your profile (batch " + job.getGraduationYear() + " required)");
        }
        return job.getGraduationYear().equals(s.getGraduationYear())
                ? pass("GRADUATION_YEAR", "Graduation year", "Batch " + s.getGraduationYear() + " is eligible")
                : fail("GRADUATION_YEAR", "Graduation year", "For the " + job.getGraduationYear() + " batch only (yours: " + s.getGraduationYear() + ")");
    }

    /** Advisory 0-100: share of required (weight 2) and preferred (weight 1) skills the student has. Never decides eligibility. */
    static int skillMatch(List<String> required, List<String> preferred, Set<String> have) {
        int total = required.size() * 2 + preferred.size();
        if (total == 0) {
            return 100;
        }
        int got = (required.size() - missing(required, have).size()) * 2 + (preferred.size() - missing(preferred, have).size());
        return Math.round(got * 100f / total);
    }

    static List<String> missing(List<String> wanted, Set<String> haveLower) {
        return wanted.stream().filter(w -> !haveLower.contains(w.toLowerCase(Locale.ROOT))).toList();
    }

    public static List<String> splitDepartments(String csv) {
        if (csv == null || csv.isBlank()) {
            return List.of();
        }
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toList());
    }

    private static EligibilityCheck pass(String code, String label, String detail) {
        return new EligibilityCheck(code, label, "PASS", detail);
    }

    private static EligibilityCheck fail(String code, String label, String detail) {
        return new EligibilityCheck(code, label, "FAIL", detail);
    }

    private static EligibilityCheck unknown(String code, String label, String detail) {
        return new EligibilityCheck(code, label, "UNKNOWN", detail);
    }
}
