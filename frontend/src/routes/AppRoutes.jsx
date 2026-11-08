import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { FullPageSpinner } from '../components/Spinner'
import ProtectedRoute from './ProtectedRoute'
import PublicOnlyRoute from './PublicOnlyRoute'
import DashboardLayout from '../layouts/DashboardLayout'
import Login from '../pages/auth/Login'
import RegisterStudent from '../pages/auth/RegisterStudent'
import RegisterRecruiter from '../pages/auth/RegisterRecruiter'
import VerifyEmail from '../pages/auth/VerifyEmail'
import ForgotPassword from '../pages/auth/ForgotPassword'
import ResetPassword from '../pages/auth/ResetPassword'
import { Forbidden, NotFound } from '../pages/ErrorPages'
import { ROLE_HOME } from '../utils/constants'

// Role pages are loaded on demand, so a student never downloads the admin console (or the charting library).
const StudentDashboard = lazy(() => import('../pages/student/Dashboard'))
const Profile = lazy(() => import('../pages/student/Profile'))
const SavedJobs = lazy(() => import('../pages/student/SavedJobs'))
const StudentCompanies = lazy(() => import('../pages/student/Companies'))
const StudentCompanyDetail = lazy(() => import('../pages/student/CompanyDetail'))
const Resume = lazy(() => import('../pages/student/Resume'))
const ResumeBuilder = lazy(() => import('../pages/student/ResumeBuilder'))
const Projects = lazy(() => import('../pages/student/Projects'))
const SkillsCertifications = lazy(() => import('../pages/student/SkillsCertifications'))
const BrowseJobs = lazy(() => import('../pages/student/BrowseJobs'))
const JobDetail = lazy(() => import('../pages/student/JobDetail'))
const MyApplications = lazy(() => import('../pages/student/MyApplications'))
const RecruiterDashboard = lazy(() => import('../pages/recruiter/Dashboard'))
const CompanyProfile = lazy(() => import('../pages/recruiter/CompanyProfile'))
const ManageJobs = lazy(() => import('../pages/recruiter/ManageJobs'))
const PostJob = lazy(() => import('../pages/recruiter/PostJob'))
const AdminDashboard = lazy(() => import('../pages/admin/Dashboard'))
const Students = lazy(() => import('../pages/admin/Students'))
const RecruiterVerification = lazy(() => import('../pages/admin/RecruiterVerification'))
const Companies = lazy(() => import('../pages/admin/Companies'))
const Jobs = lazy(() => import('../pages/admin/Jobs'))
const AccountSettings = lazy(() => import('../pages/AccountSettings'))
const Interviews = lazy(() => import('../pages/Interviews'))
const Notifications = lazy(() => import('../pages/Notifications'))
const InterviewCall = lazy(() => import('../pages/InterviewCall'))
const RecruiterApplications = lazy(() => import('../pages/recruiter/Applications'))
const RecruiterOffers = lazy(() => import('../pages/recruiter/Offers'))
const StudentOffers = lazy(() => import('../pages/student/Offers'))
const AdminOffers = lazy(() => import('../pages/admin/Offers'))
const EmailDelivery = lazy(() => import('../pages/admin/EmailDelivery'))
const AdminAnalytics = lazy(() => import('../pages/admin/Analytics'))
const AdminReports = lazy(() => import('../pages/admin/Reports'))
const PlacementCalendar = lazy(() => import('../pages/admin/PlacementCalendar'))
const AdminAnnouncements = lazy(() => import('../pages/admin/Announcements'))
const AdminDrives = lazy(() => import('../pages/admin/Drives'))
const AdminAuditLog = lazy(() => import('../pages/admin/AuditLog'))
const AdminSettings = lazy(() => import('../pages/admin/Settings'))
const AdminApplications = lazy(() => import('../pages/admin/Applications'))
const AdminResources = lazy(() => import('../pages/admin/Resources'))
const StudentResources = lazy(() => import('../pages/student/Resources'))
const RecruiterAnalytics = lazy(() => import('../pages/recruiter/Analytics'))
const CandidateSearch = lazy(() => import('../pages/recruiter/CandidateSearch'))
const CandidateReview = lazy(() => import('../pages/recruiter/CandidateReview'))
const CompareCandidates = lazy(() => import('../pages/recruiter/CompareCandidates'))
const StudentExams = lazy(() => import('../pages/student/Exams'))
const StudentExamDetail = lazy(() => import('../pages/student/ExamDetail'))
const StudentPractice = lazy(() => import('../pages/student/Practice'))
const StudentMockInterview = lazy(() => import('../pages/student/MockInterview'))
const StudentLeaderboard = lazy(() => import('../pages/student/Leaderboard'))
const BestFit = lazy(() => import('../pages/recruiter/BestFit'))
const StudentExamRunner = lazy(() => import('../pages/student/ExamRunner'))
const RecruiterExams = lazy(() => import('../pages/recruiter/Exams'))
const ExamBuilder = lazy(() => import('../pages/recruiter/ExamBuilder'))
const ExamResults = lazy(() => import('../pages/recruiter/ExamResults'))
const AdminExams = lazy(() => import('../pages/admin/Exams'))
const Certificate = lazy(() => import('../pages/public/Certificate'))
const VerifyCertificate = lazy(() => import('../pages/public/VerifyCertificate'))

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <FullPageSpinner />
  return <Navigate to={user ? ROLE_HOME[user.role] : '/login'} replace />
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Navigate to="/register/student" replace />} />
          <Route path="/register/student" element={<RegisterStudent />} />
          <Route path="/register/recruiter" element={<RegisterRecruiter />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>

        {/* Reachable whether or not a session exists: they are opened from email links. */}
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Placement certificates are public on purpose: employers open these links without an account. No guard, no dashboard chrome. */}
        <Route path="/certificate/:code" element={<Certificate />} />
        <Route path="/verify/:code" element={<VerifyCertificate />} />

        {/* The video call is full screen, like the exam: no sidebar. Any signed-in role may open it; the server decides whether the interview is theirs. */}
        <Route element={<ProtectedRoute />}>
          <Route path="/call/:id" element={<InterviewCall />} />
        </Route>

        <Route element={<ProtectedRoute roles={['STUDENT']} />}>
          {/* The exam itself is full screen: no sidebar to wander off to. */}
          <Route path="/student/exams/:id/take" element={<StudentExamRunner />} />
          <Route element={<DashboardLayout />}>
            <Route path="/student" element={<StudentDashboard />} />
            <Route path="/student/profile" element={<Profile />} />
            <Route path="/student/resume" element={<Resume />} />
            <Route path="/student/resume/builder" element={<ResumeBuilder />} />
            <Route path="/student/projects" element={<Projects />} />
            <Route path="/student/skills" element={<SkillsCertifications />} />
            <Route path="/student/jobs" element={<BrowseJobs />} />
            <Route path="/student/jobs/:id" element={<JobDetail />} />
            <Route path="/student/saved" element={<SavedJobs />} />
            <Route path="/student/companies" element={<StudentCompanies />} />
            <Route path="/student/companies/:id" element={<StudentCompanyDetail />} />
            <Route path="/student/applications" element={<MyApplications />} />
            <Route path="/student/exams" element={<StudentExams />} />
            <Route path="/student/exams/:id" element={<StudentExamDetail />} />
            <Route path="/student/practice" element={<StudentPractice />} />
            <Route path="/student/mock-interview" element={<StudentMockInterview />} />
            <Route path="/student/leaderboard" element={<StudentLeaderboard />} />
            <Route path="/student/offers" element={<StudentOffers />} />
            <Route path="/student/resources" element={<StudentResources />} />
            <Route path="/student/interviews" element={<Interviews />} />
            <Route path="/student/notifications" element={<Notifications />} />
            <Route path="/student/settings" element={<AccountSettings />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['RECRUITER']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/recruiter" element={<RecruiterDashboard />} />
            <Route path="/recruiter/company" element={<CompanyProfile />} />
            <Route path="/recruiter/jobs" element={<ManageJobs />} />
            <Route path="/recruiter/jobs/new" element={<PostJob />} />
            <Route path="/recruiter/jobs/:id/edit" element={<PostJob />} />
            <Route path="/recruiter/jobs/:id/best-fit" element={<BestFit />} />
            <Route path="/recruiter/applications" element={<RecruiterApplications key="all" />} />
            <Route path="/recruiter/applications/compare" element={<CompareCandidates />} />
            <Route path="/recruiter/applications/:id" element={<CandidateReview />} />
            <Route path="/recruiter/shortlisted" element={<RecruiterApplications key="shortlisted" initialStatus="SHORTLISTED" title="Shortlisted students" subtitle="Candidates you have shortlisted. Schedule their interviews or move them along." />} />
            <Route path="/recruiter/exams" element={<RecruiterExams />} />
            <Route path="/recruiter/exams/new" element={<ExamBuilder />} />
            <Route path="/recruiter/exams/:id/edit" element={<ExamBuilder />} />
            <Route path="/recruiter/exams/:id" element={<ExamResults />} />
            <Route path="/recruiter/interviews" element={<Interviews />} />
            <Route path="/recruiter/notifications" element={<Notifications />} />
            <Route path="/recruiter/offers" element={<RecruiterOffers />} />
            <Route path="/recruiter/analytics" element={<RecruiterAnalytics />} />
            <Route path="/recruiter/candidates" element={<CandidateSearch />} />
            <Route path="/recruiter/settings" element={<AccountSettings />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/students" element={<Students />} />
            <Route path="/admin/recruiters" element={<RecruiterVerification />} />
            <Route path="/admin/offers" element={<AdminOffers />} />
            <Route path="/admin/emails" element={<EmailDelivery />} />
            <Route path="/admin/analytics" element={<AdminAnalytics />} />
            <Route path="/admin/reports" element={<AdminReports />} />
            <Route path="/admin/calendar" element={<PlacementCalendar />} />
            <Route path="/admin/announcements" element={<AdminAnnouncements />} />
            <Route path="/admin/drives" element={<AdminDrives />} />
            <Route path="/admin/audit" element={<AdminAuditLog />} />
            <Route path="/admin/settings" element={<AdminSettings />} />
            <Route path="/admin/applications" element={<AdminApplications />} />
            <Route path="/admin/resources" element={<AdminResources />} />
            <Route path="/admin/companies" element={<Companies />} />
            <Route path="/admin/jobs" element={<Jobs />} />
            <Route path="/admin/exams" element={<AdminExams />} />
            <Route path="/admin/exams/:id" element={<ExamResults readOnly />} />
            <Route path="/admin/interviews" element={<Interviews />} />
            <Route path="/admin/notifications" element={<Notifications />} />
            <Route path="/admin/account" element={<AccountSettings />} />
          </Route>
        </Route>

        <Route path="/forbidden" element={<Forbidden />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
