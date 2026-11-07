import { Link } from 'react-router-dom'

export default function RegisterTabs({ active }) {
  const tab = (key, to, label) => (
    <Link
      to={to}
      aria-current={active === key ? 'page' : undefined}
      className={`rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors ${
        active === key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}
    >
      {label}
    </Link>
  )
  return (
    <nav aria-label="Account type" className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
      {tab('student', '/register/student', "I'm a student")}
      {tab('recruiter', '/register/recruiter', "I'm a recruiter")}
    </nav>
  )
}
