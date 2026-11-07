package com.campushire.dto;

import com.campushire.entity.enums.InterviewStatus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.List;

public final class InterviewDtos {

    private InterviewDtos() {}

    private static final String NO_HTML = "^[^<>]*$";
    private static final String NO_HTML_MSG = "must not contain < or >";

    public record ScheduleRequest(
            @NotNull Long applicationId,
            @NotBlank @Pattern(regexp = "TECHNICAL|HR|ASSESSMENT|GROUP_DISCUSSION", message = "invalid round type") String roundType,
            @NotNull Instant scheduledStart,
            @NotNull Instant scheduledEnd,
            @NotBlank @Pattern(regexp = "ONLINE|ONSITE|PHONE", message = "invalid mode") String mode,
            @Size(max = 255) @Pattern(regexp = "^$|^https?://[^\\s<>]+$", message = "must be a link starting with http:// or https://") String meetingLink,
            @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String location,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String instructions) {}

    /** Time, mode, link or instructions may change. The round and the application cannot. */
    public record UpdateRequest(
            @NotNull Instant scheduledStart,
            @NotNull Instant scheduledEnd,
            @NotBlank @Pattern(regexp = "ONLINE|ONSITE|PHONE", message = "invalid mode") String mode,
            @Size(max = 255) @Pattern(regexp = "^$|^https?://[^\\s<>]+$", message = "must be a link starting with http:// or https://") String meetingLink,
            @Size(max = 255) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String location,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String instructions) {}

    /** status: COMPLETED, CANCELLED or NO_SHOW. */
    public record StatusRequest(@NotBlank @Pattern(regexp = "COMPLETED|CANCELLED|NO_SHOW", message = "invalid status") String status) {}

    public record RescheduleRequest(@NotBlank @Size(min = 5, max = 500) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String reason) {}

    public record FeedbackRequest(
            @NotNull @Min(1) @Max(5) Integer rating,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String strengths,
            @Size(max = 2000) @Pattern(regexp = NO_HTML, message = NO_HTML_MSG) String improvements,
            @NotBlank @Pattern(regexp = "PASS|FAIL|HOLD", message = "must be PASS, FAIL or HOLD") String result) {}

    public record FeedbackView(Integer rating, String strengths, String improvements, String result, Instant createdAt) {}

    /** feedback and student details beyond the name are only filled for recruiters/admins. */
    public record InterviewView(
            Long id, Long applicationId, String jobTitle, String companyName, String studentName, String studentDepartment,
            String roundType, Instant scheduledStart, Instant scheduledEnd, String mode, String meetingLink, String location,
            String instructions, InterviewStatus status, String rescheduleReason, List<FeedbackView> feedback) {}

    // ------------------------------------------------------------------ in-app video call

    public record IceServer(List<String> urls) {}

    /** What the call page needs before it opens the stream. {@code me} is RECRUITER or STUDENT. */
    public record CallInfo(Long interviewId, String title, String mode, InterviewStatus status, Instant scheduledStart, Instant scheduledEnd,
                           String me, String myName, String peerName, List<IceServer> iceServers) {}

    /** One WebRTC signalling message. The payload is the browser's own JSON (session description or ICE candidate). */
    public record SignalRequest(
            @NotBlank @Pattern(regexp = "offer|answer|candidate|bye", message = "must be offer, answer, candidate or bye") String type,
            @NotNull JsonNode payload) {}
}
