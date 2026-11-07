package com.campushire.controller;

import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campushire.config.AppProperties;
import com.campushire.entity.Exam;
import com.campushire.entity.Interview;
import com.campushire.repository.ExamRepository;
import com.campushire.repository.InterviewRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.ResultActions;

/** The .ics export: who sees what, the file format on the wire, and that other people's events never leak. */
class CalendarIntegrationTest extends AdvancedTestBase {

    @Autowired InterviewRepository interviewRepo;
    @Autowired ExamRepository examRepo;
    @Autowired AppProperties props;

    /** One company, one student, one job; the student is shortlisted, has the exam assigned and a group discussion booked. */
    private record World(Account hr, Account student, long jobId, long appId, long examId, long interviewId) {}

    private World world(String studentName, String jobTitle) throws Exception {
        Account hr = newRecruiter();
        Account s = newStudent(studentName, true, "Java");
        addResume(s, "Java developer");
        long job = createJob(hr, jobTitle, List.of("Java"), List.of(), true);
        long app = apply(s, job);
        move(hr, app, "SHORTLISTED");
        long exam = publishedExam(hr, job, jobTitle + " online test");
        long interview = scheduleInterview(hr, app, 24, "GROUP_DISCUSSION", "ONLINE", null, null);
        return new World(hr, s, job, app, exam, interview);
    }

    /** The calendar text with folded lines joined back together. */
    private String ics(Account who) throws Exception {
        String raw = as(get("/api/calendar/me.ics"), who).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return raw.replace("\r\n ", "");
    }

    private static String uid(String kind, long id) {
        return "UID:" + kind + "-" + id + "@campushire";
    }

    private long createDrive(Account admin, String title, LocalDate start, LocalDate end, String status) throws Exception {
        return body(send(post("/api/admin/drives"), admin, Map.of("title", title, "description", "Campus recruitment",
                "startDate", start.toString(), "endDate", end.toString(), "status", status)).andExpect(status().isCreated())).get("id").asLong();
    }

    // ---------------------------------------------------------------- me.ics

    @Test
    void theCalendarIsAnAttachmentOfTypeTextCalendarWithCrlfLines() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        ResultActions r = as(get("/api/calendar/me.ics"), w.student()).andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/calendar"))
                .andExpect(header().string("Content-Type", containsStringIgnoringCase("charset=utf-8")))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment")))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString(".ics")))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
        String raw = r.andReturn().getResponse().getContentAsString();
        assertTrue(raw.startsWith("BEGIN:VCALENDAR\r\n"));
        assertTrue(raw.endsWith("END:VCALENDAR\r\n"));
        assertEquals(raw.chars().filter(c -> c == '\n').count(), raw.chars().filter(c -> c == '\r').count());
        for (String line : raw.split("\r\n")) {
            assertTrue(line.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 75, "unfolded line: " + line);
        }
    }

    @Test
    void aStudentSeesTheirInterviewAndTheirExamWindowWithAlarms() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        String cal = ics(w.student());
        assertTrue(cal.contains(uid("interview", w.interviewId())), cal);
        assertTrue(cal.contains(uid("exam", w.examId())), cal);
        assertTrue(cal.contains("SUMMARY:Group discussion: Backend Engineer at Corp"), cal);
        assertTrue(cal.contains("SUMMARY:Online exam: Backend Engineer online test (Corp"), cal);
        assertEquals(2, cal.split("TRIGGER:-PT15M", -1).length - 1, "an alarm on the interview and on the exam");
        assertEquals(2, cal.split("BEGIN:VALARM", -1).length - 1);
        // the exam event spans the window; times are UTC
        Exam e = examRepo.findById(w.examId()).orElseThrow();
        assertTrue(cal.contains("DTSTART:" + com.campushire.util.IcsWriter.utc(e.getOpensAt())));
        assertTrue(cal.contains("DTEND:" + com.campushire.util.IcsWriter.utc(e.getClosesAt())));
        Interview i = interviewRepo.findById(w.interviewId()).orElseThrow();
        assertTrue(cal.contains("DTSTART:" + com.campushire.util.IcsWriter.utc(i.getScheduledStart())));
        // an online interview without an external link points at the in-app call page
        assertTrue(cal.contains("/call/" + w.interviewId()), cal);
    }

    @Test
    void aRecruiterSeesTheirCompanysInterviewsAndExams() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        String cal = ics(w.hr());
        assertTrue(cal.contains(uid("interview", w.interviewId())));
        assertTrue(cal.contains(uid("exam", w.examId())));
        assertTrue(cal.contains("SUMMARY:Group discussion with Asha Rao: Backend Engineer"), cal);
        assertTrue(cal.contains("SUMMARY:Online exam window: Backend Engineer online test (Backend Engineer)"), cal);
        assertEquals(2, cal.split("BEGIN:VALARM", -1).length - 1);
    }

    @Test
    void otherPeoplesEventsNeverAppear() throws Exception {
        World a = world("Asha Rao", "Backend Engineer");
        World b = world("Ravi Teja", "Data Engineer");
        String forA = ics(a.student());
        String forB = ics(b.student());
        String hrA = ics(a.hr());
        String hrB = ics(b.hr());
        assertFalse(forA.contains(uid("interview", b.interviewId())) || forA.contains(uid("exam", b.examId())), "student A sees nothing of B");
        assertFalse(forB.contains(uid("interview", a.interviewId())) || forB.contains(uid("exam", a.examId())), "student B sees nothing of A");
        assertFalse(hrA.contains(uid("interview", b.interviewId())) || hrA.contains(uid("exam", b.examId())), "company A sees nothing of B");
        assertFalse(hrB.contains(uid("interview", a.interviewId())) || hrB.contains(uid("exam", a.examId())), "company B sees nothing of A");
        assertFalse(forA.contains("Ravi Teja") || forA.contains("Data Engineer"));
        assertFalse(hrA.contains("Ravi Teja"));
        assertTrue(forA.contains(uid("interview", a.interviewId())) && forB.contains(uid("interview", b.interviewId())));
    }

    @Test
    void anAdminGetsDrivesOnlyAndEveryRoleGetsUpcomingDrives() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        Account admin = newAdmin();
        LocalDate today = LocalDate.now();
        long upcoming = createDrive(admin, "Autumn Recruitment", today.plusDays(10), today.plusDays(12), "PLANNED");
        long cancelled = createDrive(admin, "Cancelled Drive", today.plusDays(10), today.plusDays(12), "CANCELLED");
        long longAgo = createDrive(admin, "Old Drive", today.minusDays(40), today.minusDays(30), "COMPLETED");

        for (Account who : List.of(admin, w.student(), w.hr())) {
            String cal = ics(who);
            assertTrue(cal.contains(uid("drive", upcoming)), "everyone sees the upcoming drive");
            assertTrue(cal.contains("SUMMARY:Placement drive: Autumn Recruitment"));
            assertTrue(cal.contains("DTSTART;VALUE=DATE:" + today.plusDays(10).toString().replace("-", "")));
            assertTrue(cal.contains("DTEND;VALUE=DATE:" + today.plusDays(13).toString().replace("-", "")), "end date is exclusive");
            assertFalse(cal.contains(uid("drive", cancelled)), "cancelled drives are left out");
            assertFalse(cal.contains(uid("drive", longAgo)), "drives that ended long ago are left out");
        }
        String adminCal = ics(admin);
        assertFalse(adminCal.contains("UID:interview-") || adminCal.contains("UID:exam-"), "an admin is in no interview or exam");
    }

    @Test
    void cancelledInterviewsAreSkippedAndTheLastSevenDaysAreIncluded() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        long cancelled = scheduleInterview(w.hr(), w.appId(), 48, "GROUP_DISCUSSION", "ONLINE", null, null);
        send(patch("/api/interviews/" + cancelled + "/status"), w.hr(), Map.of("status", "CANCELLED")).andExpect(status().isOk());
        long recent = scheduleInterview(w.hr(), w.appId(), 72, "GROUP_DISCUSSION", "ONLINE", null, null);
        long stale = scheduleInterview(w.hr(), w.appId(), 96, "GROUP_DISCUSSION", "ONLINE", null, null);
        move(interviewRepo, recent, Instant.now().minus(3, ChronoUnit.DAYS));
        move(interviewRepo, stale, Instant.now().minus(10, ChronoUnit.DAYS));

        for (Account who : List.of(w.student(), w.hr())) {
            String cal = ics(who);
            assertFalse(cal.contains(uid("interview", cancelled)), "cancelled interviews are skipped");
            assertTrue(cal.contains(uid("interview", recent)), "three days ago is still in the window");
            assertFalse(cal.contains(uid("interview", stale)), "ten days ago is not");
            assertTrue(cal.contains(uid("interview", w.interviewId())));
        }
    }

    @Test
    void examWindowsThatEndedLongAgoOrAreStillDraftsAreLeftOut() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        Exam e = examRepo.findById(w.examId()).orElseThrow();
        e.setOpensAt(Instant.now().minus(12, ChronoUnit.DAYS));
        e.setClosesAt(Instant.now().minus(9, ChronoUnit.DAYS));
        examRepo.saveAndFlush(e);
        assertFalse(ics(w.student()).contains(uid("exam", w.examId())));
        assertFalse(ics(w.hr()).contains(uid("exam", w.examId())));
        e.setClosesAt(Instant.now().minus(2, ChronoUnit.DAYS));
        examRepo.saveAndFlush(e);
        assertTrue(ics(w.student()).contains(uid("exam", w.examId())), "a window that ended two days ago is still shown");
        assertTrue(ics(w.hr()).contains(uid("exam", w.examId())));
    }

    @Test
    void aStudentNotAssignedTheExamDoesNotSeeIt() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        Account outsider = newStudent("Meera Iyer", true, "Java");
        addResume(outsider, "Java developer");
        apply(outsider, w.jobId()); // applied, but never shortlisted, so no attempt exists
        assertFalse(ics(outsider).contains(uid("exam", w.examId())));
    }

    @Test
    void theCalendarNeedsALogin() throws Exception {
        mvc.perform(get("/api/calendar/me.ics")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/interviews/1/calendar.ics")).andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- one interview

    @Test
    void theSingleInterviewFileIsForItsParticipantsOnly() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        World other = world("Ravi Teja", "Data Engineer");
        String path = "/api/interviews/" + w.interviewId() + "/calendar.ics";

        for (Account who : List.of(w.student(), w.hr())) {
            as(get(path), who).andExpect(status().isOk())
                    .andExpect(content().contentTypeCompatibleWith("text/calendar"))
                    .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("campushire-interview-" + w.interviewId() + ".ics")));
        }
        as(get(path), other.student()).andExpect(status().isNotFound());
        as(get(path), other.hr()).andExpect(status().isNotFound());
        as(get(path), newAdmin()).andExpect(status().isNotFound());
        as(get("/api/interviews/999999999/calendar.ics"), w.student()).andExpect(status().isNotFound());
        // a stranger gets exactly the answer an unknown id gets
        String stranger = as(get(path), other.student()).andReturn().getResponse().getContentAsString();
        String unknown = as(get("/api/interviews/999999999/calendar.ics"), other.student()).andReturn().getResponse().getContentAsString();
        assertEquals(mapper.readTree(unknown).get("message"), mapper.readTree(stranger).get("message"));
    }

    @Test
    void anOnlineInterviewWithoutALinkJoinsThroughTheCallPage() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        String raw = as(get("/api/interviews/" + w.interviewId() + "/calendar.ics"), w.student()).andReturn().getResponse().getContentAsString();
        String cal = raw.replace("\r\n ", "");
        String call = props.frontendUrl().replaceAll("/+$", "") + "/call/" + w.interviewId();
        assertTrue(cal.contains("URL:" + call + "\r\n"), cal);
        assertTrue(cal.contains("Join: " + call), cal);
        assertTrue(cal.contains(uid("interview", w.interviewId()) + "\r\n"));
        assertEquals(1, cal.split("BEGIN:VEVENT", -1).length - 1);
        assertTrue(cal.contains("TRIGGER:-PT15M"));
        // the same UID in the full calendar, so a re-import updates rather than duplicates
        assertTrue(ics(w.student()).contains(uid("interview", w.interviewId())));
    }

    @Test
    void anExternalMeetingLinkReplacesTheCallPageAndOnsiteInterviewsCarryTheVenue() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        long online = scheduleInterview(w.hr(), w.appId(), 30, "GROUP_DISCUSSION", "ONLINE", "https://meet.example.com/room-42", null);
        long onsite = scheduleInterview(w.hr(), w.appId(), 50, "GROUP_DISCUSSION", "ONSITE", null, "Seminar Hall, Block B");
        String withLink = as(get("/api/interviews/" + online + "/calendar.ics"), w.student()).andReturn().getResponse().getContentAsString()
                .replace("\r\n ", "");
        assertTrue(withLink.contains("URL:https://meet.example.com/room-42\r\n"), withLink);
        assertTrue(withLink.contains("Join: https://meet.example.com/room-42"));
        assertFalse(withLink.contains("/call/"));
        String venue = as(get("/api/interviews/" + onsite + "/calendar.ics"), w.student()).andReturn().getResponse().getContentAsString()
                .replace("\r\n ", "");
        assertTrue(venue.contains("LOCATION:Seminar Hall\\, Block B\r\n"), venue);
        assertFalse(venue.contains("URL:"), "no join link for an on-site interview");
    }

    @Test
    void aCancelledInterviewFileIsMarkedCancelled() throws Exception {
        World w = world("Asha Rao", "Backend Engineer");
        send(patch("/api/interviews/" + w.interviewId() + "/status"), w.hr(), Map.of("status", "CANCELLED")).andExpect(status().isOk());
        String cal = as(get("/api/interviews/" + w.interviewId() + "/calendar.ics"), w.student()).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(cal.contains("STATUS:CANCELLED\r\n"));
        assertFalse(cal.contains("BEGIN:VALARM"), "no reminder for a cancelled interview");
    }

    private void move(InterviewRepository repo, long interviewId, Instant newStart) {
        Interview i = repo.findById(interviewId).orElseThrow();
        long len = i.getScheduledEnd().getEpochSecond() - i.getScheduledStart().getEpochSecond();
        i.setScheduledStart(newStart);
        i.setScheduledEnd(newStart.plusSeconds(len));
        repo.saveAndFlush(i);
    }
}
