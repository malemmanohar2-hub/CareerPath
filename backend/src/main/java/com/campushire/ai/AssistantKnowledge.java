package com.campushire.ai;

import java.util.List;

/**
 * The curated answers behind BASIC mode: how the portal works and core placement preparation. Plain data, no logic.
 * Keywords are comma-separated phrases; a phrase matches when all of its words appear in the question (any order).
 * A phrase's weight is its word count, or an explicit "^n" suffix. {@code pages} are the page hints that make an entry a little likelier.
 */
final class AssistantKnowledge {

    record Entry(String id, String title, List<String> pages, String keywords, String answer) {}

    private AssistantKnowledge() {}

    static final List<Entry> ENTRIES = List.of(

            // ------------------------------------------------------------------ the portal

            new Entry("jobs-eligibility", "Finding jobs and eligibility", List.of("jobs"),
                    "eligibility^3, eligible^3, browse jobs, find jobs, job list, job listing, openings, why cannot apply, not eligible^3, min cgpa, backlogs^2",
                    """
                    Open **Jobs** in the sidebar to see every published opening. Each job card shows whether you are **eligible**.
                    Eligibility is decided by the server from your profile:
                    - minimum **CGPA**, maximum **active backlogs**, allowed **departments** and **graduation year**
                    - your enrolment must be **verified** by the placement office
                    If a job says you are not eligible, the reason is listed on the job page. Fix the profile data if it is wrong, or ask the placement office to verify your enrolment."""),

            new Entry("apply", "Applying for a job", List.of("jobs", "dashboard"),
                    "apply^2, apply job^2, how apply, application^2, submit application, applying^2, withdraw application, withdraw^2",
                    """
                    1. Open the job from **Jobs** and read the requirements and the deadline.
                    2. Make sure you have an **active resume** (Resume page) and your profile is complete.
                    3. Click **Apply**. Your active resume is attached automatically.

                    Track progress under **My Applications**: Applied, Shortlisted, Assessment, Interview, Offer or Rejected. You can **withdraw** an application while it is still open. You can apply only once per job, and not after the deadline."""),

            new Entry("saved-jobs", "Saved jobs", List.of("jobs"),
                    "saved jobs^3, save job^3, bookmark^3, shortlist later, save for later, favourite^2, favorite^2, unsave^2",
                    """
                    Use the **bookmark icon** on a job card to save it for later. Your saved jobs are kept in a **Saved Jobs** list, so you can come back before the deadline.
                    Saving a job is private and does not notify the recruiter. Remove it by clicking the bookmark again.
                    Applying is a separate step: a saved job is not an application."""),

            new Entry("match-score", "Match score", List.of("jobs"),
                    "match score^3, match percentage^3, how match, matching^2, fit score^3, job fit^3, why score low, improve match",
                    """
                    The **match score** (0-100) shows how well your profile fits one job:
                    - **70%** how many of the job's *required* skills you have
                    - **20%** how many of its *preferred* skills you have
                    - **10%** whether you are eligible

                    It is advice only: it never decides eligibility or who gets shortlisted. To raise it, add the skills you genuinely have to **My Profile > Skills**, and practise the missing ones. The job page lists exactly which skills are missing."""),

            new Entry("application-status", "Application stages", List.of("dashboard", "jobs"),
                    "application status^3, application stage^3, shortlisted^3, track application^3, what does shortlisted mean, rejected^2, status of application",
                    """
                    Application stages you may see:
                    - **Applied**: received, waiting for the recruiter
                    - **Shortlisted**: the recruiter wants to continue; an online exam or interview may follow
                    - **Assessment / Interview**: you have an exam or interview scheduled
                    - **Offer**: you received an offer; accept or decline it before it expires
                    - **Rejected / Withdrawn**: closed

                    You get an in-app notification and an email whenever the status changes. Check **My Applications** for the full history of each application."""),

            new Entry("exams", "Online exams", List.of("exams"),
                    "online exam^3, exam^2, take exam^3, start exam^3, exam timer^3, timer^2, exam duration, auto submit^3, submitted automatically, exam rules^3, negative marking^3, assessment^2",
                    """
                    When a recruiter shortlists you for a job that has an exam, it appears under **Online Exams** with an opening and closing time.
                    - Start it any time inside the window. The **timer** starts when you press Start and is enforced by the server.
                    - Your answers are saved as you go. When time runs out, the exam is **submitted automatically** with what you saved.
                    - You get **one attempt**. If you reload while it is running, you continue the same paper.
                    - Some exams use **negative marking**: a wrong answer can cost part of the marks; unanswered questions cost nothing.

                    Use a laptop or desktop with a stable connection, and close other tabs first."""),

            new Entry("exam-tab-switching", "Tab switching during exams", List.of("exams"),
                    "tab switch^3, tab switching^3, switch tab^3, switched tabs^3, change tab^3, leave exam page^3, cheating^2, proctoring^3, window switch^3, copy paste",
                    """
                    The exam page notices when you **switch tabs or windows** and counts it. The count is shown to the recruiter with your result.
                    Switching does not end your exam automatically, but many switches look suspicious. So:
                    - close other tabs, chats and apps before you start
                    - do not search the web during the exam
                    - if something unavoidable happens (power cut, crash), tell the recruiter or placement office. A recruiter can reset an attempt in genuine cases."""),

            new Entry("practice", "Practice tests", List.of("practice", "dashboard"),
                    "practice^3, practise^3, mock test^3, practice test^3, aptitude practice^3, streak^3, badge^3, badges^3, question bank, practice topics",
                    """
                    **Practice** lets you take short timed quizzes in four topics: Quantitative Aptitude, Logical Reasoning, Verbal Ability and Coding & Technical.
                    - Pick a topic and start. Your score and the correct answers are shown at the end.
                    - Your history stays in your browser and powers **streaks and badges** (for example 3-day and 7-day streaks).
                    - The job page's match score suggests which topics to practise for that job.

                    Regular short sessions beat one long cram."""),

            new Entry("video-interviews", "Video interviews", List.of("interviews"),
                    "video interview^3, video call^3, join interview^3, join call^3, join video^3, interview link, online interview^3, camera^3, microphone^3, mic^3, interview card, permission",
                    """
                    Online interviews can be joined inside CampusHire:
                    1. Open **Interviews**. The interview card shows a **Join video call** button for online interviews.
                    2. Your browser will ask for **camera and microphone permission**. Click **Allow**. If you have no camera, you can join with audio only.
                    3. If the permission prompt is blocked, click the lock icon next to the address bar, allow camera and microphone, and reload.

                    If the recruiter added an external meeting link, a **Join meeting** button appears too. Test your connection beforehand and join a few minutes early."""),

            new Entry("calendar-export", "Calendar export", List.of("interviews", "exams", "dashboard"),
                    "calendar^3, add to calendar^3, ics^3, google calendar^3, outlook^3, export calendar^3, reminder^2, schedule",
                    """
                    You can export your schedule to Google Calendar, Outlook or Apple Calendar. Use the **calendar export** (Add to calendar), either for everything or on a single interview card. It downloads an **.ics** file; open it or import it into your calendar app.
                    The file contains your upcoming interviews, exam windows and placement drives, with a **15-minute reminder** on interviews and exams. Times are converted to your calendar's own time zone."""),

            new Entry("certificate-verification", "Placement certificate and verification", List.of("dashboard"),
                    "certificate^3, verify certificate^3, verification^3, public verification^3, verification link^3, placement certificate^3, credential^3, share certificate, qr",
                    """
                    When you **accept an offer**, you get a **placement certificate** with a unique code. You can find it with your accepted offer.
                    Anyone (a family member, another employer) can check it with the **public verification link** or code, without logging in. The page confirms your name, college, department, company, role and issue date. It never shows your salary, email or phone.
                    A certificate stops verifying if the placement office withdraws it, so only the real, current certificate passes."""),

            new Entry("notifications-email", "Notifications and email preferences", List.of("dashboard"),
                    "notification^3, notifications^3, bell^2, email preference^3, email preferences^3, unsubscribe^3, stop emails^3, job alert^3, job alerts^3, deadline reminder^3, not getting emails, mute",
                    """
                    The **bell icon** shows your in-app notifications live: application updates, exams, interviews and offers.
                    You can switch two optional emails on or off in your notification settings: **new job alerts** and **deadline reminders**. Emails about your own applications, exams, interviews and offers cannot be switched off because you need them.
                    Not receiving emails? Check the spam folder and make sure the email on your profile is correct."""),

            new Entry("resume-upload-builder", "Uploading a resume or using the builder", List.of("resume"),
                    "resume upload^3, upload resume^3, upload cv^3, resume builder^3, builder^2, build resume^3, create resume^3, make resume^3, resume pdf^3, resume versions, active resume^3, use as my resume, cv",
                    """
                    Two ways to get a resume onto CampusHire (**Resume** page):
                    - **Upload** a PDF (up to 5 MB, text-based, not scanned or password-protected). Every upload becomes a new version; the newest becomes your **active** resume, which is what recruiters see when you apply.
                    - **Resume Builder**: fill in sections (or import them from your profile), pick a template, and click **Use as my resume**. It creates a clean single-column PDF that recruiters' tools can read, and activates it.

                    You can switch the active version at any time."""),

            new Entry("profile-completeness", "Profile completeness", List.of("dashboard", "resume"),
                    "profile completeness^3, profile completion^3, complete profile^3, completion percentage^3, profile percentage^3, profile incomplete^3, profile strength",
                    """
                    **Profile completeness** is a 0-100% score. It adds up: personal details (phone, address, photo, summary, university, graduation year), CGPA, at least 3 skills, at least 1 project, an uploaded resume, and at least one certification or internship.
                    The dashboard lists exactly what is still missing. A complete profile helps your match scores, and recruiters are more likely to shortlist complete profiles."""),

            new Entry("offers", "Offers", List.of("dashboard"),
                    "offer^3, offers^3, accept offer^3, decline offer^3, offer letter^3, offer expiry^3, got offer, offer expires",
                    """
                    Offers appear in your offers list and you are notified by email. Each offer has an **expiry date**: accept or decline before it, otherwise it expires on its own.
                    Read the details first (role, package, joining date). **Accepting** also gives you a verifiable placement certificate. Decline only if you are sure: it cannot be undone."""),

            new Entry("resume-tips", "Resume tips", List.of("resume"),
                    "resume tips^3, resume advice^3, improve resume^3, resume format^3, ats^3, resume summary^2, resume bullets^3, resume mistakes^3, one page^3, good resume^3, fresher resume^3, resume keywords^3",
                    """
                    A strong fresher resume:
                    - **One page**, single column, selectable text (export PDF from your editor, not a scanned image)
                    - Order: summary, education, skills, projects, experience, certifications
                    - Start every bullet with an **action verb** (Built, Designed, Reduced) and add a **number** where you honestly can ("cut query time by 40%")
                    - No "I", "my", photos or long paragraphs
                    - Mirror the **keywords** of the job description, only for skills you really have

                    The Resume Builder review panel checks most of these for you."""),

            new Entry("getting-started", "Using CampusHire", List.of("dashboard", "other"),
                    "get started^3, getting started^3, how use portal^3, how use campushire^3, new here, first steps^3, what is campushire^3, portal guide, sidebar, dashboard^2",
                    """
                    Suggested first steps in CampusHire:
                    1. Complete **My Profile** (details, skills, projects) and watch the completeness meter.
                    2. Upload a resume or build one in the **Resume Builder**.
                    3. Browse **Jobs**, check your match score and eligibility, **save** or **apply**.
                    4. Prepare with **Practice** and watch **Online Exams** and **Interviews** for schedules.
                    5. Keep an eye on the **bell icon** for updates."""),

            // ------------------------------------------------------------------ placement preparation

            new Entry("aptitude-shortcuts", "Aptitude shortcuts", List.of("practice"),
                    "aptitude shortcuts^3, aptitude tricks^3, quant shortcuts^3, quant tricks^3, mental maths^3, mental math^3, calculation tricks^3, aptitude tips^3, speed maths^3, squares^2, vedic",
                    """
                    Quick aptitude tricks:
                    - **Square a number ending in 5**: n5 squared = n x (n+1) followed by 25. Example: 35 squared: 3 x 4 = 12, so **1225**.
                    - **Multiply by 11**: 34 x 11 -> 3, (3+4), 4 = **374**.
                    - **Percent flip**: 8% of 50 = 50% of 8 = **4**.
                    - **Near 100**: 98 x 97 = (100-2)(100-3) -> 100-5=95, then 2x3=06 -> **9506**.
                    - Learn squares to 30 and cubes to 10; eliminate impossible options before calculating.

                    Practise a few daily; speed comes from repetition."""),

            new Entry("time-and-work", "Time and work", List.of("practice"),
                    "time and work^3, time work^3, work and time^3, pipes and cisterns^3, pipes cistern^3, men days^3, efficiency^3, work problems^3, alone days together",
                    """
                    **Time & work** rule: if A finishes a job in *a* days, A does **1/a** of it per day. Together, add the rates.

                    Example: A takes 12 days, B takes 6 days. Rate together = 1/12 + 1/6 = 3/12 = 1/4, so **4 days**.
                    Shortcut for two people: **(a x b)/(a + b)** = (12 x 6)/18 = 4.

                    Use LCM as total work: LCM(12, 6) = 12 units. A = 1 unit/day, B = 2 units/day, together 3, so 12/3 = 4 days. Pipes work the same way: inlet = positive rate, outlet = negative rate."""),

            new Entry("percentages", "Percentages", List.of("practice"),
                    "percentage^3, percentages^3, percent^3, percent increase^3, percent decrease^3, successive percentage^3, profit loss^3, profit and loss^3, discount^3, percentage change^3",
                    """
                    **Percentage basics**
                    - x% of y = x/100 x y
                    - % change = (new - old)/old x 100
                    - After +20% then -20%, the net is not zero: 1.2 x 0.8 = 0.96, so **-4%**.
                    - Successive changes a% and b%: net = a + b + (a x b)/100.

                    **Profit & loss**: profit % = (SP - CP)/CP x 100. Discount % is always on the *marked price*.
                    Example: CP = 400, SP = 500 -> profit = 100/400 = **25%**."""),

            new Entry("ratio-speed", "Ratio, speed and averages", List.of("practice"),
                    "ratio^3, ratios^3, proportion^3, time speed distance^3, speed distance time^3, tsd^3, average^3, averages^3, trains^3, relative speed^3, boats and streams^3",
                    """
                    - **Speed = distance / time.** To convert km/h to m/s multiply by **5/18**.
                    - **Average speed** over equal distances at speeds a and b is the harmonic mean **2ab/(a+b)** (not the simple average).
                    - **Relative speed**: same direction = subtract, opposite = add.
                    - A train crossing a pole covers its own length; crossing a platform covers train + platform length.
                    - **Average** = sum / count. Adding a value above the average raises it by (value - old avg)/(new count).
                    - **Ratio**: split a quantity in a:b as a/(a+b) and b/(a+b)."""),

            new Entry("logical-verbal", "Logical reasoning and verbal ability", List.of("practice"),
                    "logical reasoning^3, logical^2, reasoning^2, blood relations^3, seating arrangement^3, coding decoding^3, syllogism^3, verbal ability^3, verbal^2, reading comprehension^3, grammar^3, synonyms^3, antonyms^3",
                    """
                    **Logical reasoning**: draw it. Use a table for arrangements, a family tree for blood relations, and Venn diagrams for syllogisms. Go through the clues, place the certain ones first, then eliminate.
                    **Verbal**: for reading comprehension, read the question first, then skim for the answer and avoid extreme options. For grammar, check subject-verb agreement, tense and articles.
                    Build vocabulary with 5 new words a day, and read one editorial daily."""),

            new Entry("coding-fundamentals", "Coding fundamentals", List.of("practice", "interviews"),
                    "coding fundamentals^3, coding basics^3, learn coding^3, dsa^3, data structures^3, algorithms^2, coding interview^3, array^2, arrays^2, strings^2, hash map^3, hashmap^3, two pointers^3, recursion^3, linked list^3, stack^2, queue^2, how prepare coding",
                    """
                    Core topics for campus coding rounds:
                    - **Arrays & strings**: two pointers, sliding window, prefix sums
                    - **Hash maps/sets**: counting, duplicates, two-sum
                    - **Recursion & sorting**: merge sort, quick sort, basic backtracking
                    - **Linked list, stack, queue**: reverse a list, valid parentheses
                    - **Trees & graphs**: BFS, DFS, binary search tree basics

                    Method: pick one language, solve 2-3 problems a day, always state the **time and space complexity**, and test on edge cases (empty input, one element, duplicates)."""),

            new Entry("complexity", "Time and space complexity", List.of("practice", "interviews"),
                    "time complexity^3, space complexity^3, complexity^3, big o^3, big-o^3, binary search^3, log n^3, asymptotic^3, binary search complexity",
                    """
                    **Complexity** describes how work grows with input size *n*:
                    - O(1) constant, O(log n) halving, O(n) one pass, O(n log n) good sorting, O(n^2) nested loops, O(2^n) all subsets

                    **Binary search** has **O(log n)** time on a sorted array: each step halves the range, so 1,000,000 items need about 20 comparisons. Space is O(1) iteratively (O(log n) with recursion).
                    Drop constants and lower terms: 3n^2 + 5n + 7 is O(n^2). Space complexity counts the extra memory you use besides the input."""),

            new Entry("sql-basics", "SQL basics", List.of("practice", "interviews"),
                    "sql^3, sql basics^3, sql query^3, join^3, joins^3, inner join^3, left join^3, group by^3, having^3, primary key^3, foreign key^3, select statement^3, where clause^3, dbms query",
                    """
                    ```sql
                    SELECT dept, COUNT(*) AS students, AVG(cgpa) AS avg_cgpa
                    FROM students
                    WHERE active_backlogs = 0
                    GROUP BY dept
                    HAVING COUNT(*) > 5
                    ORDER BY avg_cgpa DESC;
                    ```
                    - **WHERE** filters rows before grouping, **HAVING** filters groups after.
                    - **INNER JOIN** keeps matching rows only, **LEFT JOIN** keeps all rows from the left table (NULLs where nothing matches).
                    - **Primary key** uniquely identifies a row, a **foreign key** points to another table's primary key.
                    - Second highest salary: `SELECT MAX(salary) FROM emp WHERE salary < (SELECT MAX(salary) FROM emp);`"""),

            new Entry("oop", "Object-oriented programming", List.of("interviews", "practice"),
                    "oop^3, oops^3, object oriented^3, object-oriented^3, encapsulation^3, inheritance^3, polymorphism^3, abstraction^3, pillars of oop^3, abstract class^3, interface vs abstract class^3",
                    """
                    The four pillars of OOP:
                    - **Encapsulation**: bundle data and methods, hide internals (private fields + getters/setters)
                    - **Abstraction**: expose *what* it does, hide *how* (interfaces, abstract classes)
                    - **Inheritance**: a class reuses another's behaviour (`Dog extends Animal`)
                    - **Polymorphism**: one interface, many forms. *Overloading* = same name, different parameters (compile time); *overriding* = subclass redefines a method (run time).

                    Interview tip: always give a tiny real example, such as `Shape.area()` overridden by `Circle` and `Square`."""),

            new Entry("dbms", "DBMS concepts", List.of("interviews", "practice"),
                    "dbms^3, normalization^3, normalisation^3, acid^3, acid properties^3, transaction^2, transactions^2, 1nf^3, 2nf^3, 3nf^3, indexing^3, index^2, database concepts^3, bcnf^3",
                    """
                    - **ACID**: *Atomicity* (all or nothing), *Consistency* (rules stay valid), *Isolation* (transactions do not disturb each other), *Durability* (committed data survives a crash).
                    - **Normalization** removes redundancy: 1NF atomic values, 2NF no partial dependency on a composite key, 3NF no transitive dependency.
                    - An **index** speeds up reads by avoiding a full table scan, but slows writes and uses space.
                    - **Primary key** (unique, not null) vs **unique key** (unique, may allow one NULL)."""),

            new Entry("os-basics", "Operating system basics", List.of("interviews", "practice"),
                    "operating system^3, os basics^3, process^2, thread^2, process vs thread^3, deadlock^3, scheduling^3, paging^3, semaphore^3, mutex^3, virtual memory^3, context switch^3",
                    """
                    - **Process** = a running program with its own memory. **Thread** = a lightweight unit inside a process that shares its memory.
                    - **Deadlock** needs four conditions together: mutual exclusion, hold and wait, no preemption, circular wait. Break any one to prevent it.
                    - **Scheduling** decides which process gets the CPU next: FCFS, SJF, Round Robin (time slices), Priority.
                    - **Virtual memory/paging** lets programs use more memory than physically exists by swapping fixed-size pages.
                    - **Mutex/semaphore** control access to shared data (race conditions)."""),

            new Entry("networks", "Computer networks basics", List.of("interviews", "practice"),
                    "computer networks^3, networks^2, networking^3, tcp^3, udp^3, tcp vs udp^3, http^3, https^3, osi model^3, dns^3, ip address^3, what happens when you type url^3, three way handshake^3, handshake",
                    """
                    - **TCP**: reliable, ordered, connection-based (three-way handshake: SYN, SYN-ACK, ACK). Used by web and email. **UDP**: fast, no guarantees (video calls, DNS, games).
                    - **OSI layers** (top to bottom): Application, Presentation, Session, Transport, Network, Data link, Physical.
                    - **What happens when you type a URL**: DNS finds the IP, TCP (and TLS for HTTPS) connects, the browser sends an HTTP request, the server replies, the browser renders it.
                    - **HTTP** is stateless; cookies and tokens carry login state."""),

            new Entry("hr-interview", "HR interview structure", List.of("interviews"),
                    "hr interview^3, hr round^3, hr questions^3, interview preparation^3, interview tips^3, common interview questions^3, why should we hire you^3, strengths weaknesses^3, strengths and weaknesses^3, where do you see yourself^3, salary expectation^3, interview prepare",
                    """
                    HR rounds usually follow this shape:
                    1. **Introduction**: "Tell me about yourself"
                    2. **Motivation**: why this company and role, why you
                    3. **Strengths and weaknesses**: a real weakness plus what you are doing about it
                    4. **Behaviour**: stories about teamwork, conflict, failure (use the **STAR** method)
                    5. **Future**: where you see yourself in 3-5 years, relocation, joining date
                    6. **Your questions**: always ask 1-2 (team, learning, first 90 days)

                    Research the company, keep answers 60-90 seconds, be honest, and never criticise a past teacher or employer."""),

            new Entry("star-method", "The STAR method", List.of("interviews"),
                    "star method^3, star technique^3, star format^3, behavioural questions^3, behavioral questions^3, situation task action result^3, tell me about a time^3, teamwork example^3, conflict example^3",
                    """
                    **STAR** structures a behavioural answer ("Tell me about a time you...").
                    - **S**ituation: the context, in one sentence
                    - **T**ask: your responsibility or goal
                    - **A**ction: what *you* did, step by step (the longest part)
                    - **R**esult: the outcome, with a number if possible, and what you learned

                    Example: "In our final-year project (S) I had to finish the login module in a week (T). I split it into tasks, wrote tests first and paired with a teammate on JWT (A). We delivered two days early and the module had zero bugs in the demo (R)."
                    Prepare 4-5 stories (teamwork, challenge, failure, leadership) that you can adapt."""),

            new Entry("introduce-yourself", "How to introduce yourself", List.of("interviews"),
                    "introduce yourself^3, introduction^3, tell me about yourself^3, self introduction^3, self-introduction^3, about yourself^3, intro answer^3, how introduce myself^3",
                    """
                    Keep "Tell me about yourself" to **60-90 seconds** with four parts:
                    1. **Who**: name, degree, college, graduation year
                    2. **Skills and projects**: 1-2 strongest, with one result
                    3. **Highlights**: an internship, certification or achievement
                    4. **Why here**: what you want from this role

                    Example: "I'm Asha, a final-year IT student at XYZ College. I enjoy backend development: I built a placement-tracking app in Java and Spring Boot used by 200 students. I completed an SQL certification and an internship where I cut a report's run time by 40%. I'm looking for a developer role where I can keep learning on real systems."
                    Practise aloud; do not memorise word for word."""));
}
