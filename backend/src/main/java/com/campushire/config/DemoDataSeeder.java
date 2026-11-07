package com.campushire.config;

import com.campushire.dto.JobDtos.JobRequest;
import com.campushire.dto.JobDtos.RoundRequest;
import com.campushire.dto.InterviewDtos.ScheduleRequest;
import com.campushire.dto.OfferDtos.CreateRequest;
import com.campushire.dto.RecruiterRegistrationRequest;
import com.campushire.dto.StudentDtos.CertificationRequest;
import com.campushire.dto.StudentDtos.InternshipRequest;
import com.campushire.dto.StudentDtos.ProjectRequest;
import com.campushire.dto.StudentDtos.SkillItem;
import com.campushire.dto.StudentDtos.UpdateProfileRequest;
import com.campushire.dto.StudentRegistrationRequest;
import com.campushire.entity.Company;
import com.campushire.entity.Resume;
import com.campushire.entity.StudentProfile;
import com.campushire.entity.User;
import com.campushire.entity.enums.ApplicationStatus;
import com.campushire.entity.enums.CompanyStatus;
import com.campushire.entity.enums.JobStatus;
import com.campushire.entity.enums.RoleName;
import com.campushire.entity.enums.UserStatus;
import com.campushire.repository.CompanyRepository;
import com.campushire.repository.RecruiterProfileRepository;
import com.campushire.repository.ResumeRepository;
import com.campushire.repository.RoleRepository;
import com.campushire.repository.StudentProfileRepository;
import com.campushire.repository.UserRepository;
import com.campushire.service.ApplicationService;
import com.campushire.service.AuthService;
import com.campushire.service.FileStorageService;
import com.campushire.service.InterviewService;
import com.campushire.service.JobService;
import com.campushire.service.OfferService;
import com.campushire.service.PortfolioService;
import com.campushire.service.ProfileService;
import com.campushire.dto.Phase9Dtos.AnnouncementRequest;
import com.campushire.dto.Phase9Dtos.DriveRequest;
import com.campushire.dto.Phase9Dtos.ResourceRequest;
import com.campushire.service.AuditService;
import com.campushire.service.ContentService;
import com.campushire.service.ReviewService;
import com.campushire.service.SettingsService;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Optional demo data for local development: a placement officer, recruiters (one still awaiting approval), students at
 * every stage, jobs, applications, interviews, scores and notifications. It goes through the real services, so the
 * history, emails and in-app notifications look exactly like real use.
 *
 * OFF by default. Turn it on with DEMO_DATA=true for one start. It runs once (it stops if the demo officer already
 * exists) and refuses to run when secure cookies are enabled, because the accounts share a published password.
 */
@Component
@Order(100) // after the admin seeder
@ConditionalOnProperty(name = "campushire.demo.enabled", havingValue = "true")
@RequiredArgsConstructor
@Slf4j
public class DemoDataSeeder implements ApplicationRunner {

    public static final String PASSWORD = "Demo@12345";
    private static final String OFFICER_EMAIL = "officer@demo.campushire.example";
    private static final String COLLEGE = "CampusHire Institute of Technology";

    private final AppProperties props;
    private final UserRepository users;
    private final RoleRepository roles;
    private final PasswordEncoder encoder;
    private final CompanyRepository companies;
    private final RecruiterProfileRepository recruiterProfiles;
    private final StudentProfileRepository studentProfiles;
    private final ResumeRepository resumes;
    private final FileStorageService storage;
    private final AuthService auth;
    private final ProfileService profileService;
    private final PortfolioService portfolio;
    private final JobService jobService;
    private final ApplicationService applicationService;
    private final InterviewService interviewService;
    private final OfferService offerService;
    private final ReviewService reviewService;
    private final ContentService contentService;
    private final SettingsService settingsService;
    private final AuditService auditService;
    private final PlatformTransactionManager txManager;

    private TransactionTemplate tx;
    private final Map<String, Long> jobIds = new HashMap<>();
    private final Map<String, Long> jobOwners = new HashMap<>();

    @Override
    public void run(ApplicationArguments args) {
        if (props.cookie().secure()) {
            log.warn("Demo data refused: secure cookies are on (production). Turn DEMO_DATA off.");
            return;
        }
        if (users.findByEmailIgnoreCase(OFFICER_EMAIL).isPresent()) {
            log.info("Demo data already present; nothing to do.");
            return;
        }
        tx = new TransactionTemplate(txManager);
        try {
            long officer = officer();
            long nimbus = recruiter("Meghna Rao", "Nimbus Labs", "Talent Acquisition Lead", "hr@nimbus.example", "https://nimbus.example",
                    "Software products", "201-500", "Hyderabad", "Cloud-native software for logistics teams. We ship weekly and mentor every new engineer.", true, officer);
            long veridian = recruiter("Sameer Kulkarni", "Veridian Systems", "Campus Hiring Manager", "talent@veridian.example", "https://veridian.example",
                    "IT services", "1000+", "Pune", "Product engineering for banking and retail customers across 12 countries.", true, officer);
            long bright = recruiter("Nisha Pillai", "BrightPath Analytics", "People Partner", "jobs@brightpath.example", "https://brightpath.example",
                    "Data and AI", "51-200", "Chennai", "We turn messy data into decisions for healthcare and retail.", true, officer);
            recruiter("Dev Malhotra", "PixelForge Studios", "Founder", "hr@pixelforge.example", "https://pixelforge.example",
                    "Games and design", "11-50", "Bengaluru", "Indie studio building mobile games.", false, officer); // stays PENDING: shows the approval queue

            seedStudents();
            seedJobs(nimbus, veridian, bright);
            seedApplications();
            seedOfficeContent(officer);
            log.info("Demo data ready. Log in with any demo account; the password is {} (see docs/DEMO_DATA.md).", PASSWORD);
        } catch (RuntimeException e) {
            log.error("Demo data stopped part-way ({}). Fix the cause and clear the demo rows, or re-run.", e.getMessage(), e);
        }
    }

    // ------------------------------------------------------------------ people

    private long officer() {
        User u = new User();
        u.setRole(roles.findByName(RoleName.ADMIN).orElseThrow());
        u.setEmail(OFFICER_EMAIL);
        u.setFullName("Dr. Kavya Menon");
        u.setPasswordHash(encoder.encode(PASSWORD));
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(true);
        return users.save(u).getId();
    }

    private long recruiter(String name, String company, String designation, String email, String website, String industry, String size,
                           String hq, String description, boolean approved, long officerId) {
        auth.registerRecruiter(new RecruiterRegistrationRequest(name, company, designation, email, website, "9" + (100000000 + Math.abs(email.hashCode()) % 899999999),
                PASSWORD, PASSWORD), "demo");
        long userId = activate(email);
        tx.executeWithoutResult(s -> {
            Company c = recruiterProfiles.findByUserId(userId).orElseThrow().getCompany();
            c.setIndustry(industry);
            c.setSizeRange(size);
            c.setHeadquarters(hq);
            c.setDescription(description);
            if (approved) {
                c.setVerificationStatus(CompanyStatus.APPROVED);
                c.setReviewedBy(officerId);
                c.setReviewedAt(Instant.now());
            }
        });
        return userId;
    }

    private long activate(String email) {
        User u = users.findByEmailIgnoreCase(email).orElseThrow();
        u.setEmailVerified(true);
        u.setStatus(UserStatus.ACTIVE);
        return users.save(u).getId();
    }

    private record Proj(String title, String description, String stack, String contribution) {}

    private record Intern(String company, String role, String description, int monthsAgoStart, int monthsAgoEnd) {}

    private record Student(String name, String slug, String dept, String cgpa, int backlogs, boolean verified, String summary,
                           List<String> skills, List<Proj> projects, Intern internship, String cert, boolean resume) {}

    private void seedStudents() {
        List<Student> all = List.of(
                new Student("Aarav Sharma", "aarav", "Computer Science & Engineering", "8.9", 0, true, "Backend-leaning final-year student who enjoys clean APIs and good tests.",
                        List.of("Java", "Spring Boot", "SQL", "MySQL", "Docker", "Git", "REST APIs"),
                        List.of(new Proj("Campus Cab Pooling API", "REST service that matches students going the same way, with ride requests and fare splitting.", "Java, Spring Boot, MySQL, Docker", "Designed the schema and wrote the matching logic."),
                                new Proj("Expense Tracker", "Tracks shared hostel expenses with monthly summaries.", "Java, SQL, Git", "Built the reporting queries.")),
                        new Intern("Finlytics", "Backend Intern", "Built internal reporting endpoints and wrote integration tests.", 8, 2), "AWS Cloud Practitioner", true),
                new Student("Diya Patel", "diya", "Information Technology", "8.4", 0, true, "Front-end developer who cares about accessibility and motion.",
                        List.of("JavaScript", "React", "HTML", "CSS", "Tailwind CSS", "Node.js", "Git"),
                        List.of(new Proj("Portfolio Builder", "Drag-and-drop portfolio generator with live preview.", "React, Tailwind CSS, JavaScript", "Built the editor and theme engine."),
                                new Proj("Study Rooms Chat", "Real-time chat for study groups.", "Node.js, React, JavaScript", "Wrote the WebSocket server.")),
                        new Intern("PixelCraft", "Frontend Intern", "Implemented design-system components.", 5, 2), null, true),
                new Student("Rohan Mehta", "rohan", "Computer Science & Engineering", "7.6", 0, true, "Likes turning data into clear answers.",
                        List.of("Python", "SQL", "Pandas", "NumPy", "Machine Learning"),
                        List.of(new Proj("Churn Predictor", "Predicts which telecom customers are likely to leave.", "Python, Pandas, Machine Learning", "Cleaned the data and trained the model.")),
                        null, "Google Data Analytics", true),
                new Student("Ananya Iyer", "ananya", "Electronics & Communication", "9.1", 0, true, "Applied-ML enthusiast; department topper two years running.",
                        List.of("Python", "SQL", "Pandas", "Machine Learning", "Data Structures", "Git"),
                        List.of(new Proj("Crop Disease Detector", "Image classifier that spots leaf diseases from phone photos.", "Python, Machine Learning, NumPy", "Trained and evaluated the model."),
                                new Proj("Sales Dashboard", "Interactive sales dashboard for a campus start-up.", "Python, SQL, Pandas", "Wrote the data pipeline.")),
                        new Intern("DataNest", "Data Intern", "Built weekly KPI reports.", 6, 2), "TensorFlow Developer Certificate", true),
                new Student("Karthik Reddy", "karthik", "Information Technology", "7.2", 0, true, "Quiet, consistent, always ships.",
                        List.of("Java", "SQL", "Git"),
                        List.of(new Proj("Library Manager", "Desktop app to manage book loans.", "Java, SQL", "Built the loan workflow.")), null, null, true),
                new Student("Sneha Nair", "sneha", "Computer Science & Engineering", "8.0", 0, true, "Full-stack JavaScript developer.",
                        List.of("JavaScript", "React", "TypeScript", "Node.js", "MongoDB", "Git"),
                        List.of(new Proj("Recipe Share", "Community recipe site with ratings.", "React, Node.js, MongoDB, TypeScript", "Built the API and the UI.")),
                        new Intern("Spoonful", "Web Intern", "Fixed bugs and shipped small features.", 4, 2), null, true),
                new Student("Vikram Singh", "vikram", "Mechanical Engineering", "7.0", 0, true, "Mechanical student moving into automation.",
                        List.of("Python", "Problem Solving", "Communication"),
                        List.of(new Proj("Line-Follower Robot", "Arduino robot that follows a track.", "Python, Problem Solving", "Tuned the control loop.")), null, null, true),
                new Student("Meera Joshi", "meera", "Computer Science & Engineering", "8.7", 0, true, "Cloud and backend engineer in the making.",
                        List.of("Java", "Spring Boot", "SQL", "PostgreSQL", "Docker", "Kubernetes", "AWS"),
                        List.of(new Proj("Order Service", "Microservice for order processing with retries.", "Java, Spring Boot, PostgreSQL, Docker", "Owned the service end to end."),
                                new Proj("K8s Deploy Kit", "Templates for deploying small services to Kubernetes.", "Kubernetes, Docker, AWS", "Wrote the Helm-style templates.")),
                        new Intern("CloudCore", "Platform Intern", "Automated deployments and monitoring.", 8, 3), "AWS Solutions Architect Associate", true),
                new Student("Arjun Das", "arjun", "Information Technology", "6.4", 0, true, "Working hard to bring the CGPA up.",
                        List.of("Java", "SQL"), List.of(), null, null, true),
                new Student("Ishaan Kapoor", "ishaan", "Computer Science & Engineering", "7.9", 1, true, "Python developer with one backlog to clear this semester.",
                        List.of("Python", "Django", "SQL", "Git"),
                        List.of(new Proj("Event Board", "Campus events portal.", "Python, Django, SQL", "Built the event pages.")), null, null, true),
                new Student("Pooja Verma", "pooja", "Electronics & Communication", "8.2", 0, true, "Analytical thinker who loves spreadsheets and Python.",
                        List.of("Python", "SQL", "Pandas", "Communication"),
                        List.of(new Proj("Energy Usage Analyzer", "Analyses hostel electricity data.", "Python, Pandas, SQL", "Built the analysis notebooks.")), null, null, true),
                new Student("Rahul Khanna", "rahul", "Information Technology", "7.8", 0, false, "Front-end developer.",
                        List.of("JavaScript", "React", "HTML", "CSS"),
                        List.of(new Proj("Weather App", "Simple weather dashboard.", "React, JavaScript, CSS", "Built it solo.")), null, null, true), // awaiting enrolment verification
                new Student("Tara Bose", "tara", "Computer Science & Engineering", "8.5", 0, false, "Java enthusiast.",
                        List.of("Java", "SQL", "Git", "Data Structures"), List.of(), null, null, true),                                           // awaiting enrolment verification
                new Student("Yash Gupta", "yash", "Mechanical Engineering", "7.5", 0, false, null, List.of(), List.of(), null, null, false));    // just signed up

        int roll = 2201;
        for (Student s : all) {
            String email = s.slug() + "@demo.campushire.example";
            auth.registerStudent(new StudentRegistrationRequest(s.name(), email, "CH22" + roll++, COLLEGE, s.dept(), 4,
                    "98" + (10000000 + Math.abs(email.hashCode()) % 89999999), PASSWORD, PASSWORD), "demo");
            long uid = activate(email);
            if (s.summary() == null && s.skills().isEmpty()) {
                continue; // a brand-new account with an empty profile
            }
            profileService.update(uid, new UpdateProfileRequest(s.name(), null, "Hyderabad, Telangana", COLLEGE, s.dept(), 4, 2026,
                    new BigDecimal(s.cgpa()), s.backlogs(), s.backlogs(), "https://github.com/demo-" + s.slug(),
                    "https://www.linkedin.com/in/demo-" + s.slug(), s.summary(), null));
            if (!s.skills().isEmpty()) {
                portfolio.replaceSkills(uid, s.skills().stream().map(n -> new SkillItem(n, s.skills().indexOf(n) < 3 ? "ADVANCED" : "INTERMEDIATE")).toList());
            }
            for (Proj p : s.projects()) {
                portfolio.addProject(uid, new ProjectRequest(p.title(), p.description(), p.stack(), p.contribution(),
                        "https://github.com/demo-" + s.slug() + "/" + p.title().toLowerCase().replaceAll("[^a-z0-9]+", "-"), null,
                        LocalDate.now().minusMonths(10), LocalDate.now().minusMonths(6)));
            }
            if (s.internship() != null) {
                Intern i = s.internship();
                portfolio.addInternship(uid, new InternshipRequest(i.company(), i.role(), i.description(),
                        LocalDate.now().minusMonths(i.monthsAgoStart()), LocalDate.now().minusMonths(i.monthsAgoEnd()), false));
            }
            if (s.cert() != null) {
                portfolio.addCertification(uid, new CertificationRequest(s.cert(), s.cert().startsWith("AWS") ? "Amazon Web Services" : "Google", LocalDate.now().minusMonths(9), null, null));
            }
            if (s.resume()) {
                addResume(uid, s);
            }
            tx.executeWithoutResult(t -> {
                StudentProfile sp = studentProfiles.findByUserId(uid).orElseThrow();
                if (s.verified()) {
                    sp.setEnrollmentStatus("VERIFIED");
                }
                profileService.recomputeCompletion(sp);
            });
        }
    }

    private void addResume(long userId, Student s) {
        StudentProfile sp = studentProfiles.findByUserId(userId).orElseThrow();
        List<String> lines = new ArrayList<>();
        lines.add(s.dept() + "  |  CGPA " + s.cgpa() + "  |  " + COLLEGE);
        lines.add("");
        lines.add("SKILLS: " + String.join(", ", s.skills()));
        lines.add("");
        lines.add("PROJECTS");
        s.projects().forEach(p -> lines.add(" - " + p.title() + " (" + p.stack() + ")"));
        if (s.internship() != null) {
            lines.add("");
            lines.add("EXPERIENCE");
            lines.add(" - " + s.internship().role() + ", " + s.internship().company());
        }
        byte[] data = com.campushire.util.SimplePdf.build(s.name(), lines);
        Resume r = new Resume();
        r.setStudentId(sp.getId());
        r.setVersionNo(1);
        r.setLabel("Main resume");
        r.setOriginalFilename(s.name().replace(' ', '_') + "_Resume.pdf");
        r.setStorageKey(storage.store("resumes/" + sp.getId(), data, "pdf"));
        r.setSizeBytes(data.length);
        r.setSha256(sha256(data));
        r.setExtractedText(s.name() + " " + String.join(" ", lines));
        r.setActive(true);
        resumes.save(r);
    }

    // ------------------------------------------------------------------ jobs

    private void seedJobs(long nimbus, long veridian, long bright) {
        Instant soon = Instant.now().plus(30, ChronoUnit.DAYS);
        List<RoundRequest> rounds = List.of(new RoundRequest("TECHNICAL", "Problem solving and design"), new RoundRequest("HR", "Culture and expectations"));
        job(nimbus, "Backend Engineer", "Build and run the services behind our logistics platform. You will own features from design to production, with code review and on-call mentoring.",
                "FULL_TIME", "Hyderabad", "HYBRID", "8", "12", "7.5", 0, 4, soon, List.of("Java", "SQL"), List.of("Spring Boot", "Docker"), rounds, true);
        job(nimbus, "Software Engineering Intern", "A six-month internship with a pre-placement offer for strong performers. Pair with a senior engineer on real tickets.",
                "INTERNSHIP_PPO", "Bengaluru", "ONSITE", "3.6", "4.8", "7.0", 0, 6, soon, List.of("Java"), List.of("Git"), rounds, true);
        job(veridian, "Frontend Developer", "Build accessible, fast interfaces for our banking customers using React and a shared design system.",
                "FULL_TIME", "Pune", "HYBRID", "6", "9", "7.0", 0, 5, soon, List.of("JavaScript", "React"), List.of("TypeScript", "Tailwind CSS"), rounds, true);
        job(veridian, "Full Stack Developer", "Work across the stack on retail products used by millions. Fully remote with quarterly meet-ups.",
                "FULL_TIME", "Remote", "REMOTE", "10", "15", "7.5", 0, 3, soon, List.of("JavaScript", "Node.js"), List.of("React", "MongoDB"), rounds, true);
        job(veridian, "DevOps Engineer", "Draft: automation and observability for our delivery pipeline.",
                "FULL_TIME", "Pune", "HYBRID", "8", "12", "7.5", 0, 2, soon, List.of("Docker", "Linux"), List.of("Kubernetes", "AWS"), rounds, false);
        job(bright, "Data Analyst", "Turn healthcare and retail data into dashboards and decisions. SQL every day, Python when it helps.",
                "FULL_TIME", "Chennai", "HYBRID", "5", "8", "7.0", 1, 5, soon, List.of("Python", "SQL"), List.of("Pandas"), rounds, true);
        job(bright, "Machine Learning Intern", "Prototype and evaluate models with our data science team.",
                "INTERNSHIP", "Remote", "REMOTE", "3", "4", "7.5", 0, 2, soon, List.of("Python", "Machine Learning"), List.of("Pandas", "NumPy"), rounds, true);
    }

    private void job(long recruiterId, String title, String description, String type, String location, String mode, String min, String max,
                     String minCgpa, int maxBacklogs, int openings, Instant deadline, List<String> required, List<String> preferred,
                     List<RoundRequest> rounds, boolean publish) {
        long id = jobService.create(recruiterId, new JobRequest(title, description, type, location, mode, new BigDecimal(min), new BigDecimal(max),
                new BigDecimal(minCgpa), maxBacklogs, null, List.of(), openings, deadline, required, preferred, rounds)).id();
        if (publish) {
            jobService.changeStatus(recruiterId, id, JobStatus.PUBLISHED);
        }
        jobIds.put(title, id);
        jobOwners.put(title, recruiterId);
    }

    // ------------------------------------------------------------------ applications, interviews, reviews

    private long uid(String slug) {
        return users.findByEmailIgnoreCase(slug + "@demo.campushire.example").orElseThrow().getId();
    }

    private long apply(String slug, String job) {
        return applicationService.apply(uid(slug), jobIds.get(job)).id();
    }

    private void move(String job, long appId, ApplicationStatus status, String remarks) {
        applicationService.changeStatus(jobOwners.get(job), RoleName.RECRUITER, appId, status, remarks);
    }

    private void interview(String job, long appId, String round, int daysAhead, int hour, String mode, String where, String note) {
        Instant start = LocalDate.now().plusDays(daysAhead).atTime(hour, 0).atZone(ZoneId.systemDefault()).toInstant();
        boolean online = "ONLINE".equals(mode);
        interviewService.schedule(jobOwners.get(job), new ScheduleRequest(appId, round, start, start.plus(1, ChronoUnit.HOURS), mode,
                online ? where : null, online ? null : where, note));
    }

    private void seedApplications() {
        // Backend Engineer
        long aarav = apply("aarav", "Backend Engineer");
        move("Backend Engineer", aarav, ApplicationStatus.UNDER_REVIEW, null);
        move("Backend Engineer", aarav, ApplicationStatus.SHORTLISTED, null);
        interview("Backend Engineer", aarav, "TECHNICAL", 2, 10, "ONLINE", "https://meet.example.com/nimbus-aarav", "Be ready to talk through the cab-pooling API design.");
        reviewService.setScore(jobOwners.get("Backend Engineer"), aarav, "PROJECT_RELEVANCE", 92, "Clean REST design with tests; very close to our stack.");
        reviewService.setNotes(jobOwners.get("Backend Engineer"), aarav, "Strong referral from the internship at Finlytics. Probe concurrency and transactions.");
        long meeraBackend = apply("meera", "Backend Engineer");
        move("Backend Engineer", meeraBackend, ApplicationStatus.SHORTLISTED, null);
        interview("Backend Engineer", meeraBackend, "HR", 3, 15, "ONLINE", "https://meet.example.com/nimbus-meera", "Short chat about availability and expectations.");

        // Software Engineering Intern: one candidate goes all the way to an accepted offer
        long meeraIntern = apply("meera", "Software Engineering Intern");
        move("Software Engineering Intern", meeraIntern, ApplicationStatus.SHORTLISTED, null);
        move("Software Engineering Intern", meeraIntern, ApplicationStatus.TECHNICAL_INTERVIEW, null);
        move("Software Engineering Intern", meeraIntern, ApplicationStatus.HR_INTERVIEW, null);
        move("Software Engineering Intern", meeraIntern, ApplicationStatus.SELECTED, "Excellent across every round. Welcome aboard!");
        long meeraOffer = offerService.create(jobOwners.get("Software Engineering Intern"), new CreateRequest(meeraIntern, new BigDecimal("4.8"),
                "Software Engineering Intern (PPO track)", LocalDate.now().plusMonths(2), "Bengaluru",
                "Six-month internship with a pre-placement offer on strong performance. Stipend paid monthly.", Instant.now().plus(10, ChronoUnit.DAYS), true)).id();
        offerService.respond(uid("meera"), meeraOffer, true);
        apply("karthik", "Software Engineering Intern");

        // Frontend Developer
        long diya = apply("diya", "Frontend Developer");
        move("Frontend Developer", diya, ApplicationStatus.SHORTLISTED, null);
        interview("Frontend Developer", diya, "TECHNICAL", 4, 11, "ONSITE", "Veridian Pune office, 4th floor, Room Atlas", "Bring a laptop; we will pair on a small UI task.");
        apply("sneha", "Frontend Developer");

        // Full Stack Developer
        apply("diya", "Full Stack Developer");
        long snehaFs = apply("sneha", "Full Stack Developer");
        move("Full Stack Developer", snehaFs, ApplicationStatus.REJECTED, "Thanks for applying. We were looking for deeper server-side experience this time; please apply again next season.");

        // Data Analyst
        long rohan = apply("rohan", "Data Analyst");
        move("Data Analyst", rohan, ApplicationStatus.SHORTLISTED, null);
        interview("Data Analyst", rohan, "ASSESSMENT", 2, 14, "ONLINE", "https://meet.example.com/brightpath-assessment", "A 60-minute SQL and Python exercise. No prior prep needed.");
        long ananyaAnalyst = apply("ananya", "Data Analyst");
        move("Data Analyst", ananyaAnalyst, ApplicationStatus.UNDER_REVIEW, null);
        apply("pooja", "Data Analyst");
        apply("ishaan", "Data Analyst");

        // Machine Learning Intern
        long ananyaMl = apply("ananya", "Machine Learning Intern");
        move("Machine Learning Intern", ananyaMl, ApplicationStatus.SHORTLISTED, null);
        move("Machine Learning Intern", ananyaMl, ApplicationStatus.SELECTED, "Great portfolio and a strong assessment.");
        offerService.create(jobOwners.get("Machine Learning Intern"), new CreateRequest(ananyaMl, new BigDecimal("4"),
                "Machine Learning Intern", LocalDate.now().plusMonths(1), "Remote",
                "Remote internship for six months. Mentor assigned from day one. Laptop provided if needed.", Instant.now().plus(7, ChronoUnit.DAYS), true)); // waiting for her answer
    }

    // ------------------------------------------------------------------ placement office content

    /** Announcements, drives (with jobs attached), preparation resources and the institution name, as a placement officer would set them up. */
    private void seedOfficeContent(long officerId) {
        settingsService.update(officerId, Map.of(SettingsService.INSTITUTION, "CampusHire Institute of Technology", SettingsService.SEASON, "2026-27"), auditService);

        LocalDate today = LocalDate.now();
        long autumn = contentService.createDrive(officerId, new DriveRequest("Autumn 2026 campus recruitment",
                "The main recruitment season for the 2026 batch. Companies visit in waves over three weeks.", today.minusDays(3), today.plusDays(18), "ONGOING")).id();
        contentService.createDrive(officerId, new DriveRequest("Winter internship drive",
                "Internships and pre-placement offers for pre-final-year students.", today.plusDays(35), today.plusDays(49), "PLANNED"));
        contentService.setDriveJobs(officerId, autumn, jobIds.values().stream().limit(5).toList());

        contentService.createAnnouncement(officerId, new AnnouncementRequest("Autumn recruitment has started",
                "Autumn 2026 recruitment is under way. Keep your profile and resume up to date and apply to every job you are eligible for before its deadline.",
                "ALL", true, null));
        contentService.createAnnouncement(officerId, new AnnouncementRequest("Resume workshop this Friday",
                "A resume and interview workshop runs this Friday at 4 pm in Seminar Hall 2. Bring a printed copy of your resume for feedback.",
                "STUDENTS", false, Instant.now().plus(10, ChronoUnit.DAYS)));
        contentService.createAnnouncement(officerId, new AnnouncementRequest("Interview slots and the placement office",
                "Please schedule interviews at least 24 hours ahead so students can prepare. Contact the placement office for rooms and lab access.",
                "RECRUITERS", false, null));

        String[][] resources = {
                {"Quantitative aptitude practice sets", "Timed practice sets with worked solutions, grouped by topic.", "https://www.indiabix.com/aptitude/questions-and-answers/", "APTITUDE"},
                {"Data structures and algorithms roadmap", "A step-by-step plan from arrays to graphs with the problems worth solving.", "https://roadmap.sh/datastructures-and-algorithms", "CODING"},
                {"Practice coding problems", "Hundreds of interview-style problems with discussions and solutions.", "https://leetcode.com/problemset/", "CODING"},
                {"Common HR interview questions", "How to answer the questions every interviewer asks, with sample answers.", "https://www.themuse.com/advice/interview-questions-and-answers", "INTERVIEW"},
                {"How to write a one-page resume", "A short guide with examples for fresh graduates.", "https://www.indeed.com/career-advice/resumes-cover-letters/how-to-make-a-resume-with-examples", "RESUME"},
                {"Researching a company before the interview", "What to read, what to ask, and how to show you did your homework.", "https://www.glassdoor.com/blog/guide/how-to-research-a-company/", "COMPANY_PREP"},
        };
        for (String[] r : resources) {
            contentService.createResource(officerId, new ResourceRequest(r[0], r[1], r[2], r[3]));
        }
    }

    // ------------------------------------------------------------------ small helpers

    private static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
