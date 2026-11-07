package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.dto.InterviewDtos.InterviewView;
import com.campushire.entity.Application;
import com.campushire.entity.Company;
import com.campushire.entity.Exam;
import com.campushire.entity.ExamAttempt;
import com.campushire.entity.Job;
import com.campushire.entity.PlacementDrive;
import com.campushire.entity.enums.AttemptStatus;
import com.campushire.entity.enums.ExamStatus;
import com.campushire.entity.enums.InterviewStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.ExamAttemptRepository;
import com.campushire.repository.ExamRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.PlacementDriveRepository;
import com.campushire.util.IcsWriter;
import com.campushire.util.IcsWriter.Event;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The .ics export. Everything in it is something the caller already sees in the app: their own interviews (as the student or
 * as a recruiter of the company), exam windows (a student's assigned exams, a recruiter's company exams) and the placement
 * drives. Admins get the drives only. Nothing here reads another person's data.
 */
@Service
@RequiredArgsConstructor
public class CalendarService {

    static final int LOOK_BACK_DAYS = 7;
    static final int ALARM_MINUTES = 15;
    private static final String CALENDAR_NAME = "CampusHire";

    private final InterviewService interviewService;
    private final ProfileService profileService;
    private final RecruiterService recruiterService;
    private final ExamRepository exams;
    private final ExamAttemptRepository attempts;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final CompanyRepository companies;
    private final PlacementDriveRepository drives;
    private final AppProperties props;

    /** Everything from the last seven days onwards that the caller takes part in. */
    @Transactional(readOnly = true)
    public byte[] myCalendar(Long userId, RoleName role) {
        Instant now = Instant.now();
        Instant from = now.minus(LOOK_BACK_DAYS, ChronoUnit.DAYS);
        IcsWriter ics = new IcsWriter(CALENDAR_NAME, now);

        if (role != RoleName.ADMIN) {
            for (InterviewView v : interviewService.list(userId, role, from, null)) {
                if (v.status() != InterviewStatus.CANCELLED) {
                    ics.add(interviewEvent(v, role));
                }
            }
        }
        List<Event> examEvents = switch (role) {
            case STUDENT -> studentExams(userId, from);
            case RECRUITER -> recruiterExams(userId, from);
            case ADMIN -> List.of();
        };
        examEvents.forEach(ics::add);

        LocalDate firstDay = from.atZone(ZoneOffset.UTC).toLocalDate();
        for (PlacementDrive d : drives.overlapping(firstDay, LocalDate.of(2100, 1, 1))) {
            ics.add(Event.allDay("drive-" + d.getId() + "@campushire", d.getStartDate(), d.getEndDate(),
                    "Placement drive: " + d.getTitle(), d.getDescription(), null, frontend(""), null));
        }
        return ics.bytes();
    }

    /** One interview, participants only (anyone else gets 404). A cancelled interview is exported marked CANCELLED. */
    @Transactional(readOnly = true)
    public byte[] interviewCalendar(Long userId, RoleName role, Long interviewId) {
        InterviewView v = interviewService.viewForParticipant(userId, role, interviewId);
        return new IcsWriter(CALENDAR_NAME, Instant.now()).add(interviewEvent(v, role)).bytes();
    }

    // ------------------------------------------------------------------ interviews

    private Event interviewEvent(InterviewView v, RoleName role) {
        String round = capitalise(InterviewService.roundLabel(v.roundType()));
        String summary = role == RoleName.STUDENT
                ? round + ": " + v.jobTitle() + " at " + v.companyName()
                : round + " with " + v.studentName() + ": " + v.jobTitle();
        String joinLink = joinLink(v);
        StringBuilder d = new StringBuilder(round).append(" for ").append(v.jobTitle()).append(" at ").append(v.companyName()).append('.');
        d.append("\nMode: ").append(v.mode().toLowerCase(Locale.ROOT));
        if (joinLink != null) {
            d.append("\nJoin: ").append(joinLink);
        }
        if (v.location() != null) {
            d.append("\nVenue: ").append(v.location());
        }
        if (v.instructions() != null) {
            d.append("\nInstructions: ").append(v.instructions());
        }
        boolean cancelled = v.status() == InterviewStatus.CANCELLED;
        return Event.timed("interview-" + v.id() + "@campushire", v.scheduledStart(), v.scheduledEnd(), summary, d.toString(),
                v.location(), joinLink, cancelled ? "CANCELLED" : null, cancelled ? null : ALARM_MINUTES);
    }

    /** The meeting link if the recruiter gave one, else the in-app call page for an ONLINE interview, else nothing. */
    private String joinLink(InterviewView v) {
        if (v.meetingLink() != null) {
            return v.meetingLink();
        }
        return "ONLINE".equals(v.mode()) ? frontend("/call/" + v.id()) : null;
    }

    // ------------------------------------------------------------------ exams

    private List<Event> studentExams(Long userId, Instant from) {
        Long studentId = profileService.requireStudent(userId).getId();
        List<ExamAttempt> mine = attempts.findByStudentId(studentId);
        if (mine.isEmpty()) {
            return List.of();
        }
        Map<Long, Exam> examMap = exams.findAllById(mine.stream().map(ExamAttempt::getExamId).distinct().toList()).stream()
                .collect(Collectors.toMap(Exam::getId, Function.identity()));
        Map<Long, Application> appMap = applications.findAllById(mine.stream().map(ExamAttempt::getApplicationId).toList()).stream()
                .collect(Collectors.toMap(Application::getId, Function.identity()));
        List<Exam> visible = new ArrayList<>();
        for (ExamAttempt a : mine) {
            Exam e = examMap.get(a.getExamId());
            Application app = appMap.get(a.getApplicationId());
            // the same rule as the student's exam list: an exam never started by someone no longer in the process is hidden
            boolean hidden = a.getStatus() == AttemptStatus.NOT_STARTED
                    && (app == null || !ExamAssignmentService.ELIGIBLE.contains(app.getStatus()));
            if (e != null && e.getStatus() == ExamStatus.PUBLISHED && !hidden && !e.getClosesAt().isBefore(from)) {
                visible.add(e);
            }
        }
        return examEvents(visible, true);
    }

    private List<Event> recruiterExams(Long userId, Instant from) {
        Long companyId = recruiterService.requireRecruiter(userId).getCompany().getId();
        List<Exam> own = exams.findForCompany(companyId).stream()
                .filter(e -> e.getStatus() == ExamStatus.PUBLISHED && !e.getClosesAt().isBefore(from)).toList();
        return examEvents(own, false);
    }

    private List<Event> examEvents(List<Exam> list, boolean forStudent) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Long, Job> jobMap = jobs.findAllById(list.stream().map(Exam::getJobId).distinct().toList()).stream()
                .collect(Collectors.toMap(Job::getId, Function.identity()));
        Map<Long, String> companyNames = companies.findAllById(jobMap.values().stream().map(Job::getCompanyId).distinct().toList())
                .stream().collect(Collectors.toMap(Company::getId, Company::getName));
        return list.stream().sorted(Comparator.comparing(Exam::getOpensAt).thenComparing(Exam::getId)).map(e -> {
            Job job = jobMap.get(e.getJobId());
            String jobTitle = job == null ? "" : job.getTitle();
            String company = job == null ? "" : companyNames.getOrDefault(job.getCompanyId(), "");
            String summary = (forStudent ? "Online exam: " : "Online exam window: ") + e.getTitle()
                    + (forStudent ? " (" + company + ")" : " (" + jobTitle + ")");
            String description = "Online exam for " + jobTitle + (company.isEmpty() ? "" : " at " + company) + ".\n"
                    + "The exam can be started at any time while this window is open, and then lasts "
                    + e.getDurationMinutes() + " minutes.";
            return Event.timed("exam-" + e.getId() + "@campushire", e.getOpensAt(), e.getClosesAt(), summary, description, null,
                    null, null, ALARM_MINUTES);
        }).toList();
    }

    // ------------------------------------------------------------------ helpers

    private String frontend(String path) {
        String base = props.frontendUrl() == null ? "" : props.frontendUrl().replaceAll("/+$", "");
        return base + path;
    }

    private static String capitalise(String s) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1);
    }
}
