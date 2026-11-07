package com.campushire.service;

import com.campushire.dto.InterviewDtos.FeedbackRequest;
import com.campushire.dto.InterviewDtos.FeedbackView;
import com.campushire.dto.InterviewDtos.InterviewView;
import com.campushire.dto.InterviewDtos.ScheduleRequest;
import com.campushire.dto.InterviewDtos.UpdateRequest;
import com.campushire.config.AppProperties;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Interview;
import com.campushire.entity.InterviewFeedback;
import com.campushire.entity.Job;
import com.campushire.entity.RecruiterProfile;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.InterviewStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.notification.EmailService;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.InterviewFeedbackRepository;
import com.campushire.repository.InterviewRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Interview scheduling. Recruiters schedule, change, cancel and give feedback for their own company's applicants;
 * students see their own interviews and can request a reschedule; admins can view everything.
 * Every notification is keyed per (interview, event), so repeated clicks never send duplicates.
 */
@Service
@RequiredArgsConstructor
public class InterviewService {

    private static final Set<ApplicationStatus> SCHEDULABLE =
            EnumSet.of(ApplicationStatus.SHORTLISTED, ApplicationStatus.ASSESSMENT, ApplicationStatus.TECHNICAL_INTERVIEW, ApplicationStatus.HR_INTERVIEW);
    private static final Set<InterviewStatus> LIVE =
            EnumSet.of(InterviewStatus.SCHEDULED, InterviewStatus.RESCHEDULED, InterviewStatus.RESCHEDULE_REQUESTED);
    private static final Duration MAX_LENGTH = Duration.ofHours(8);
    private static final Duration REMINDER_WINDOW = Duration.ofHours(24);


    /** Zone used only to *display* times in emails and notifications; storage stays in UTC. */
    @Value("${campushire.timezone:Asia/Kolkata}")
    private String displayZone;

    private final RecruiterService recruiterService;
    private final ProfileService profileService;
    private final ApplicationService applicationService;
    private final InterviewRepository interviews;
    private final InterviewFeedbackRepository feedbackRepo;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final StudentProfileRepository students;
    private final RecruiterProfileRepository recruiters;
    private final UserRepository users;
    private final EmailService email;
    private final AuditService audit;
    private final AppProperties props;

    /** Formats an instant in the campus time zone, e.g. "Thu 5 Nov 2026, 10:00 IST". Falls back to UTC if misconfigured. */
    private String when(Instant t) {
        return com.campushire.util.TimeFormat.when(t, displayZone);
    }

    // ------------------------------------------------------------------ recruiter actions

    @Transactional
    public InterviewView schedule(Long userId, ScheduleRequest r) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        Application app = applications.findById(r.applicationId()).orElseThrow(() -> ApiException.notFound("Application not found."));
        Job job = jobs.findById(app.getJobId()).orElseThrow();
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Application not found.");
        }
        if (!SCHEDULABLE.contains(app.getStatus())) {
            throw ApiException.conflict("Only shortlisted candidates can be scheduled for an interview. "
                    + "This application is " + ApplicationService.label(app.getStatus()) + ".", "applicationId");
        }
        validateWhenAndWhere(r.scheduledStart(), r.scheduledEnd(), r.mode(), r.meetingLink(), r.location());
        requireNoClash(app.getStudentId(), r.scheduledStart(), r.scheduledEnd(), -1L);

        Interview i = new Interview();
        i.setApplicationId(app.getId());
        i.setRoundType(r.roundType());
        i.setScheduledBy(userId);
        fill(i, r.scheduledStart(), r.scheduledEnd(), r.mode(), r.meetingLink(), r.location(), r.instructions());
        i = interviews.saveAndFlush(i);

        applicationService.advanceForInterview(userId, app, switch (r.roundType()) {
            case "TECHNICAL" -> ApplicationStatus.TECHNICAL_INTERVIEW;
            case "HR" -> ApplicationStatus.HR_INTERVIEW;
            case "ASSESSMENT" -> ApplicationStatus.ASSESSMENT;
            default -> null;
        });
        audit.log(userId, "INTERVIEW_SCHEDULED", "INTERVIEW", i.getId(), null);

        User student = studentUser(app);
        email.queue(student, "INTERVIEW_SCHEDULED", "Interview scheduled: " + job.getTitle(),
                "Dear " + student.getFullName() + ",\n\nYour " + roundLabel(i.getRoundType()) + " for the " + job.getTitle() + " position at "
                        + rp.getCompany().getName() + " is scheduled for " + when(i.getScheduledStart()) + ".\n\n"
                        + details(i) + "\n\nPlease log in to CampusHire to view the details.\n\nRegards,\nCampusHire Placement Team",
                "interview:" + i.getId() + ":scheduled");
        return view(List.of(i), RoleName.RECRUITER).get(0);
    }

    @Transactional
    public InterviewView update(Long userId, Long id, UpdateRequest r) {
        Interview i = ownInterview(userId, id);
        if (!LIVE.contains(i.getStatus())) {
            throw ApiException.conflict("A " + i.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ') + " interview cannot be changed.", null);
        }
        validateWhenAndWhere(r.scheduledStart(), r.scheduledEnd(), r.mode(), r.meetingLink(), r.location());
        Application app = applications.findById(i.getApplicationId()).orElseThrow();
        requireNoClash(app.getStudentId(), r.scheduledStart(), r.scheduledEnd(), i.getId());

        boolean timeChanged = !i.getScheduledStart().equals(r.scheduledStart()) || !i.getScheduledEnd().equals(r.scheduledEnd());
        fill(i, r.scheduledStart(), r.scheduledEnd(), r.mode(), r.meetingLink(), r.location(), r.instructions());
        if (timeChanged) {
            i.setStatus(InterviewStatus.RESCHEDULED);
            i.setRescheduleReason(null);
            i.setReminderSent(false);
        } else if (i.getStatus() == InterviewStatus.RESCHEDULE_REQUESTED) {
            i.setStatus(InterviewStatus.SCHEDULED); // the recruiter answered the request without moving the slot
        }
        audit.log(userId, "INTERVIEW_UPDATED", "INTERVIEW", i.getId(), null);

        Job job = jobs.findById(app.getJobId()).orElseThrow();
        User student = studentUser(app);
        email.queue(student, "INTERVIEW_RESCHEDULED", (timeChanged ? "Interview rescheduled: " : "Interview details updated: ") + job.getTitle(),
                "Dear " + student.getFullName() + ",\n\nThe " + roundLabel(i.getRoundType()) + " for " + job.getTitle() + " is "
                        + (timeChanged ? "now scheduled for " + when(i.getScheduledStart()) : "unchanged in time but its details were updated")
                        + ".\n\n" + details(i) + "\n\nRegards,\nCampusHire Placement Team",
                "interview:" + i.getId() + ":updated:" + i.getUpdatedAt().toEpochMilli() + ":" + r.scheduledStart().toEpochMilli());
        return view(List.of(i), RoleName.RECRUITER).get(0);
    }

    /** COMPLETED / CANCELLED / NO_SHOW. Cancelling tells the student. */
    @Transactional
    public InterviewView changeStatus(Long userId, Long id, InterviewStatus target) {
        Interview i = ownInterview(userId, id);
        if (i.getStatus() == target) {
            throw ApiException.conflict("The interview is already " + target.name().toLowerCase(Locale.ROOT).replace('_', ' ') + ".", "status");
        }
        if (!LIVE.contains(i.getStatus()) && !(i.getStatus() == InterviewStatus.COMPLETED && target == InterviewStatus.NO_SHOW)) {
            throw ApiException.conflict("A " + i.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ') + " interview cannot be changed to "
                    + target.name().toLowerCase(Locale.ROOT).replace('_', ' ') + ".", "status");
        }
        i.setStatus(target);
        audit.log(userId, "INTERVIEW_" + target.name(), "INTERVIEW", i.getId(), null);
        if (target == InterviewStatus.CANCELLED) {
            Application app = applications.findById(i.getApplicationId()).orElseThrow();
            Job job = jobs.findById(app.getJobId()).orElseThrow();
            User student = studentUser(app);
            email.queue(student, "INTERVIEW_CANCELLED", "Interview cancelled: " + job.getTitle(),
                    "Dear " + student.getFullName() + ",\n\nThe " + roundLabel(i.getRoundType()) + " for " + job.getTitle() + " scheduled for "
                            + when(i.getScheduledStart()) + " has been cancelled. The recruiter will contact you about next steps.\n\n"
                            + "Regards,\nCampusHire Placement Team", "interview:" + i.getId() + ":cancelled");
        }
        return view(List.of(i), RoleName.RECRUITER).get(0);
    }

    @Transactional
    public InterviewView addFeedback(Long userId, Long id, FeedbackRequest r) {
        Interview i = ownInterview(userId, id);
        if (i.getStatus() == InterviewStatus.CANCELLED) {
            throw ApiException.conflict("Feedback cannot be given for a cancelled interview.", null);
        }
        if (i.getScheduledStart().isAfter(Instant.now())) {
            throw ApiException.conflict("Feedback can be recorded once the interview has started.", null);
        }
        if (feedbackRepo.existsByInterviewIdAndReviewerId(i.getId(), userId)) {
            throw ApiException.conflict("You have already submitted feedback for this interview.", null);
        }
        InterviewFeedback f = new InterviewFeedback();
        f.setInterviewId(i.getId());
        f.setReviewerId(userId);
        f.setRating(r.rating());
        f.setStrengths(ProfileService.blankToNull(r.strengths()));
        f.setImprovements(ProfileService.blankToNull(r.improvements()));
        f.setResult(r.result());
        feedbackRepo.save(f);
        if (LIVE.contains(i.getStatus())) {
            i.setStatus(InterviewStatus.COMPLETED);
        }
        audit.log(userId, "INTERVIEW_FEEDBACK", "INTERVIEW", i.getId(), null);
        return view(List.of(i), RoleName.RECRUITER).get(0);
    }

    // ------------------------------------------------------------------ student actions

    @Transactional
    public InterviewView requestReschedule(Long userId, Long id, String reason) {
        StudentProfile student = profileService.requireStudent(userId);
        Interview i = interviews.findById(id).orElseThrow(() -> ApiException.notFound("Interview not found."));
        Application app = applications.findById(i.getApplicationId()).orElseThrow();
        if (!app.getStudentId().equals(student.getId())) {
            throw ApiException.notFound("Interview not found.");
        }
        if (i.getStatus() != InterviewStatus.SCHEDULED && i.getStatus() != InterviewStatus.RESCHEDULED) {
            throw ApiException.conflict("A reschedule can only be requested for an upcoming interview that has not already been "
                    + "flagged.", null);
        }
        if (!i.getScheduledStart().isAfter(Instant.now())) {
            throw ApiException.conflict("This interview has already started.", null);
        }
        i.setStatus(InterviewStatus.RESCHEDULE_REQUESTED);
        i.setRescheduleReason(reason.trim());
        audit.log(userId, "INTERVIEW_RESCHEDULE_REQUESTED", "INTERVIEW", i.getId(), null);

        Job job = jobs.findById(app.getJobId()).orElseThrow();
        User studentUser = users.findById(userId).orElseThrow();
        for (RecruiterProfile rp : recruiters.findByCompanyId(job.getCompanyId())) {
            User recruiter = users.findById(rp.getUser().getId()).orElse(null);
            if (recruiter != null) {
                email.queue(recruiter, "INTERVIEW_RESCHEDULE_REQUEST", "Reschedule requested: " + studentUser.getFullName() + " - " + job.getTitle(),
                        "Dear " + recruiter.getFullName() + ",\n\n" + studentUser.getFullName() + " has asked to reschedule the "
                                + roundLabel(i.getRoundType()) + " planned for " + when(i.getScheduledStart()) + ".\nReason: "
                                + reason.trim() + "\n\nOpen Interview Management in CampusHire to pick a new time.\n\nRegards,\nCampusHire",
                        "interview:" + i.getId() + ":rr:" + recruiter.getId() + ":" + Instant.now().toEpochMilli());
            }
        }
        return view(List.of(i), RoleName.STUDENT).get(0);
    }

    // ------------------------------------------------------------------ read

    /** Student: own. Recruiter: their company's. Admin: all. Optional [from, to) window for calendar views. */
    @Transactional(readOnly = true)
    public List<InterviewView> list(Long userId, RoleName role, Instant from, Instant to) {
        Instant f = from == null ? Instant.parse("2000-01-01T00:00:00Z") : from;
        Instant t = to == null ? Instant.parse("2100-01-01T00:00:00Z") : to;
        PageRequest cap = PageRequest.of(0, 500);
        List<Interview> rows = switch (role) {
            case STUDENT -> interviews.findForStudent(profileService.requireStudent(userId).getId(), f, t, cap);
            case RECRUITER -> interviews.findForCompany(recruiterService.requireRecruiter(userId).getCompany().getId(), f, t, cap);
            case ADMIN -> interviews.findAllBetween(f, t, cap);
        };
        return view(rows, role);
    }

    /**
     * One interview, only for the two parties to it: the interview's student or a recruiter of its company. Everyone else,
     * admins included, gets the same 404 as for an interview that does not exist, so ids cannot be probed.
     */
    @Transactional(readOnly = true)
    public InterviewView viewForParticipant(Long userId, RoleName role, Long id) {
        Interview i = interviews.findById(id).orElseThrow(() -> ApiException.notFound("Interview not found."));
        Application app = applications.findById(i.getApplicationId()).orElseThrow(() -> ApiException.notFound("Interview not found."));
        Job job = jobs.findById(app.getJobId()).orElseThrow(() -> ApiException.notFound("Interview not found."));
        boolean participant = switch (role) {
            case STUDENT -> profileService.requireStudent(userId).getId().equals(app.getStudentId());
            case RECRUITER -> recruiterService.requireRecruiter(userId).getCompany().getId().equals(job.getCompanyId());
            case ADMIN -> false;
        };
        if (!participant) {
            throw ApiException.notFound("Interview not found.");
        }
        return view(List.of(i), role).get(0);
    }

    // ------------------------------------------------------------------ reminders (called by the scheduler)

    /** Sends a reminder to the student and the company's recruiters for interviews starting within 24 hours. */
    @Transactional
    public int sendDueReminders() {
        Instant now = Instant.now();
        int count = 0;
        for (Interview i : interviews.findDueForReminder(now, now.plus(REMINDER_WINDOW))) {
            Application app = applications.findById(i.getApplicationId()).orElse(null);
            if (app == null) {
                continue;
            }
            Job job = jobs.findById(app.getJobId()).orElseThrow();
            Company company = companies.findById(job.getCompanyId()).orElseThrow();
            User student = studentUser(app);
            String body = "The " + roundLabel(i.getRoundType()) + " for " + job.getTitle() + " at " + company.getName() + " starts on "
                    + when(i.getScheduledStart()) + ".\n\n" + details(i);
            email.queue(student, "INTERVIEW_REMINDER", "Reminder: interview tomorrow - " + job.getTitle(),
                    "Dear " + student.getFullName() + ",\n\n" + body + "\n\nGood luck!\nCampusHire Placement Team",
                    "interview:" + i.getId() + ":reminder:" + student.getId() + ":" + i.getScheduledStart().toEpochMilli());
            for (RecruiterProfile rp : recruiters.findByCompanyId(job.getCompanyId())) {
                User recruiter = users.findById(rp.getUser().getId()).orElse(null);
                if (recruiter != null) {
                    email.queue(recruiter, "INTERVIEW_REMINDER", "Reminder: interview with " + student.getFullName() + " - " + job.getTitle(),
                            "Dear " + recruiter.getFullName() + ",\n\nYou have an interview with " + student.getFullName() + ". " + body
                                    + "\n\nRegards,\nCampusHire", "interview:" + i.getId() + ":reminder:" + recruiter.getId() + ":" + i.getScheduledStart().toEpochMilli());
                }
            }
            i.setReminderSent(true);
            count++;
        }
        return count;
    }

    // ------------------------------------------------------------------ internals

    private Interview ownInterview(Long userId, Long id) {
        RecruiterProfile rp = recruiterService.requireApprovedRecruiter(userId);
        Interview i = interviews.findById(id).orElseThrow(() -> ApiException.notFound("Interview not found."));
        Application app = applications.findById(i.getApplicationId()).orElseThrow();
        Job job = jobs.findById(app.getJobId()).orElseThrow();
        if (!job.getCompanyId().equals(rp.getCompany().getId())) {
            throw ApiException.notFound("Interview not found.");
        }
        return i;
    }

    private void validateWhenAndWhere(Instant start, Instant end, String mode, String link, String location) {
        if (!start.isAfter(Instant.now())) {
            throw ApiException.badRequest("The interview must start in the future.", "scheduledStart");
        }
        if (!end.isAfter(start)) {
            throw ApiException.badRequest("The end time must be after the start time.", "scheduledEnd");
        }
        if (Duration.between(start, end).compareTo(MAX_LENGTH) > 0) {
            throw ApiException.badRequest("An interview can last at most 8 hours.", "scheduledEnd");
        }
        if ("ONSITE".equals(mode) && (location == null || location.isBlank())) {
            throw ApiException.badRequest("Add the venue for an on-site interview.", "location");
        }
    }

    private void requireNoClash(Long studentId, Instant start, Instant end, Long excludeId) {
        if (interviews.countOverlapping(studentId, start, end, excludeId) > 0) {
            throw ApiException.conflict("This candidate already has an interview that overlaps this time.", "scheduledStart");
        }
    }

    private void fill(Interview i, Instant start, Instant end, String mode, String link, String location, String instructions) {
        i.setScheduledStart(start);
        i.setScheduledEnd(end);
        i.setMode(mode);
        i.setMeetingLink("PHONE".equals(mode) ? null : ProfileService.blankToNull(link));
        i.setLocation("ONSITE".equals(mode) ? ProfileService.blankToNull(location) : null);
        i.setInstructions(ProfileService.blankToNull(instructions));
    }

    private User studentUser(Application app) {
        StudentProfile sp = profileService.findById(app.getStudentId());
        return users.findById(sp.getUser().getId()).orElseThrow();
    }

    private String details(Interview i) {
        StringBuilder sb = new StringBuilder("Mode: ").append(i.getMode().toLowerCase(Locale.ROOT));
        if (i.getMeetingLink() != null) sb.append("\nMeeting link: ").append(i.getMeetingLink());
        if ("ONLINE".equals(i.getMode()) && i.getMeetingLink() == null) {
            sb.append("\nJoin the video call from CampusHire: ").append(callUrl(i));
        }
        if (i.getLocation() != null) sb.append("\nVenue: ").append(i.getLocation());
        if (i.getInstructions() != null) sb.append("\nInstructions: ").append(i.getInstructions());
        return sb.toString();
    }

    /** The in-app call page, e.g. https://campushire.example/call/7. */
    private String callUrl(Interview i) {
        String base = props.frontendUrl() == null ? "" : props.frontendUrl().replaceAll("/+$", "");
        return base + "/call/" + i.getId();
    }

    static String roundLabel(String type) {
        return switch (type) {
            case "TECHNICAL" -> "technical interview";
            case "HR" -> "HR interview";
            case "ASSESSMENT" -> "assessment";
            default -> "group discussion";
        };
    }

    private List<InterviewView> view(List<Interview> list, RoleName viewer) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Long, Application> apps = applications.findAllById(list.stream().map(Interview::getApplicationId).distinct().toList())
                .stream().collect(Collectors.toMap(Application::getId, Function.identity()));
        Map<Long, Job> jobMap = jobs.findAllById(apps.values().stream().map(Application::getJobId).distinct().toList())
                .stream().collect(Collectors.toMap(Job::getId, Function.identity()));
        Map<Long, String> companyNames = companies.findAllById(jobMap.values().stream().map(Job::getCompanyId).distinct().toList())
                .stream().collect(Collectors.toMap(Company::getId, Company::getName));
        Map<Long, StudentProfile> profiles = students.findAllById(apps.values().stream().map(Application::getStudentId).distinct().toList())
                .stream().collect(Collectors.toMap(StudentProfile::getId, Function.identity()));
        Map<Long, String> names = users.findAllById(profiles.values().stream().map(p -> p.getUser().getId()).toList())
                .stream().collect(Collectors.toMap(User::getId, User::getFullName));
        Map<Long, List<FeedbackView>> feedback = viewer == RoleName.STUDENT ? Map.of()
                : feedbackRepo.findByInterviewIdIn(list.stream().map(Interview::getId).toList()).stream()
                .collect(Collectors.groupingBy(InterviewFeedback::getInterviewId, Collectors.mapping(
                        f -> new FeedbackView(f.getRating(), f.getStrengths(), f.getImprovements(), f.getResult(), f.getCreatedAt()), Collectors.toList())));

        return list.stream().map(i -> {
            Application a = apps.get(i.getApplicationId());
            Job j = jobMap.get(a.getJobId());
            StudentProfile sp = profiles.get(a.getStudentId());
            return new InterviewView(i.getId(), a.getId(), j.getTitle(), companyNames.getOrDefault(j.getCompanyId(), ""),
                    names.getOrDefault(sp.getUser().getId(), ""), viewer == RoleName.STUDENT ? null : sp.getDepartment(),
                    i.getRoundType(), i.getScheduledStart(), i.getScheduledEnd(), i.getMode(), i.getMeetingLink(), i.getLocation(),
                    i.getInstructions(), i.getStatus(), i.getRescheduleReason(), feedback.getOrDefault(i.getId(), List.of()));
        }).toList();
    }
}
