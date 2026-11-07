package com.campushire.service;

import com.campushire.dto.InterviewDtos.CallInfo;
import com.campushire.dto.InterviewDtos.IceServer;
import com.campushire.dto.InterviewDtos.SignalRequest;
import com.campushire.entity.Application;
import com.campushire.entity.Interview;
import com.campushire.entity.Job;
import com.campushire.entity.User;
import com.campushire.entity.enums.InterviewStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.exception.ApiException;
import com.campushire.notification.CallSignalingRegistry;
import com.campushire.notification.CallSignalingRegistry.Participant;
import com.campushire.repository.ApplicationRepository;
import com.campushire.repository.InterviewRepository;
import com.campushire.repository.JobRepository;
import com.campushire.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The in-app video call of an ONLINE interview. Only the interview's student and a recruiter of the interview's company take
 * part; everyone else (including admins) gets 404, exactly like an interview that does not exist, so ids cannot be probed.
 * The call can only be joined while the interview is live (scheduled, rescheduled or awaiting a reschedule decision).
 */
@Service
@RequiredArgsConstructor
public class InterviewCallService {

    /** Largest signalling payload (an SDP offer is about 5 KB; ICE candidates are tiny). */
    public static final int MAX_PAYLOAD_BYTES = 16 * 1024;

    private static final Set<InterviewStatus> JOINABLE =
            EnumSet.of(InterviewStatus.SCHEDULED, InterviewStatus.RESCHEDULED, InterviewStatus.RESCHEDULE_REQUESTED);

    @Value("${campushire.call.stun-urls:stun:stun.l.google.com:19302}")
    private String stunUrls;

    private final InterviewRepository interviews;
    private final ApplicationRepository applications;
    private final JobRepository jobs;
    private final UserRepository users;
    private final ProfileService profileService;
    private final RecruiterService recruiterService;
    private final CallSignalingRegistry registry;

    private record Access(Interview interview, Application application, Job job, Participant me) {}

    @Transactional(readOnly = true)
    public CallInfo info(Long userId, RoleName role, Long interviewId) {
        Access a = access(userId, role, interviewId);
        User me = users.findById(userId).orElseThrow();
        String peerName = peerName(a);
        Interview i = a.interview();
        return new CallInfo(i.getId(), capitalise(InterviewService.roundLabel(i.getRoundType())) + " - " + a.job().getTitle(), i.getMode(),
                i.getStatus(), i.getScheduledStart(), i.getScheduledEnd(), a.me().name(), me.getFullName(), peerName, iceServers());
    }

    /** Checks access and opens the participant's signalling stream. Errors are thrown before any stream exists. */
    @Transactional(readOnly = true)
    public SseEmitter openStream(Long userId, RoleName role, Long interviewId) {
        Access a = access(userId, role, interviewId);
        return registry.register(interviewId, a.me());
    }

    /** Relays one message to the other participant. Always succeeds from the sender's point of view, even if the peer is offline. */
    @Transactional(readOnly = true)
    public void signal(Long userId, RoleName role, Long interviewId, SignalRequest r) {
        Access a = access(userId, role, interviewId);
        if (r.payload() == null || !r.payload().isObject()) {
            throw ApiException.badRequest("The payload must be a JSON object.", "payload");
        }
        if (r.payload().toString().getBytes(StandardCharsets.UTF_8).length > MAX_PAYLOAD_BYTES) {
            throw ApiException.badRequest("The payload is too large (16 KB at most).", "payload");
        }
        if ("bye".equals(r.type())) {
            registry.leave(interviewId, a.me());   // hung up: the peer learns immediately
            return;
        }
        registry.relay(interviewId, a.me(), r.type(), r.payload());
    }

    // ------------------------------------------------------------------ internals

    private Access access(Long userId, RoleName role, Long interviewId) {
        Interview i = interviews.findById(interviewId).orElseThrow(() -> notFound());
        Application app = applications.findById(i.getApplicationId()).orElseThrow(() -> notFound());
        Job job = jobs.findById(app.getJobId()).orElseThrow(() -> notFound());
        Participant me = switch (role) {
            case STUDENT -> {
                var student = profileService.requireStudent(userId);
                yield student.getId().equals(app.getStudentId()) ? Participant.STUDENT : null;
            }
            case RECRUITER -> {
                var rp = recruiterService.requireRecruiter(userId);
                yield job.getCompanyId().equals(rp.getCompany().getId()) ? Participant.RECRUITER : null;
            }
            case ADMIN -> null;
        };
        if (me == null) {
            throw notFound();
        }
        if (!"ONLINE".equals(i.getMode())) {
            throw ApiException.conflict("This interview is not an online interview.", null);
        }
        if (!JOINABLE.contains(i.getStatus())) {
            throw ApiException.conflict("This interview is " + i.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ')
                    + ", so the video call can no longer be joined.", null);
        }
        return new Access(i, app, job, me);
    }

    private static ApiException notFound() {
        return ApiException.notFound("Interview not found.");
    }

    private String peerName(Access a) {
        if (a.me() == Participant.STUDENT) {
            return users.findById(a.interview().getScheduledBy()).map(User::getFullName).orElse("Interviewer");
        }
        var student = profileService.findById(a.application().getStudentId());
        return users.findById(student.getUser().getId()).map(User::getFullName).orElse("Candidate");
    }

    private List<IceServer> iceServers() {
        List<String> urls = Arrays.stream(stunUrls.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
        return urls.isEmpty() ? List.of() : List.of(new IceServer(urls));
    }

    private static String capitalise(String s) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1);
    }
}
