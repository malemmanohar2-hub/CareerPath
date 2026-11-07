import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Briefcase, Building2, ExternalLink, MapPin, Users } from 'lucide-react'
import Avatar from '../../components/Avatar'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import JobCard from '../../components/JobCard'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentJobService } from '../../services/jobService'

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null)

/** One approved company: what it does and every role it has open, with this student's eligibility on each. */
export default function CompanyDetail() {
  const { id } = useParams()
  return <CompanyBody key={id} id={id} />
}

function CompanyBody({ id }) {
  const { data, loading, error, reload } = useAsync(() => studentJobService.company(id))
  const company = data?.company
  useDocumentTitle(company?.name || 'Company')
  const site = safeUrl(company?.website)

  return (
    <>
      <Link to="/student/companies" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to companies</Link>
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data && (
          <div className="space-y-6">
            <section className="card p-6" aria-labelledby="company-h">
              <div className="flex flex-wrap items-start gap-4">
                <Avatar name={company.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <h1 id="company-h" className="text-2xl font-bold tracking-tight">{company.name}</h1>
                  <p className="text-sm text-slate-600">{company.industry || 'Industry not listed'}</p>
                </div>
                {site && (
                  <a href={site} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                    Website <ExternalLink className="h-4 w-4" aria-hidden />
                  </a>
                )}
              </div>
              <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-sm">
                {company.headquarters && <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-slate-400" aria-hidden /><dt className="sr-only">Headquarters</dt><dd>{company.headquarters}</dd></div>}
                {company.sizeRange && <div className="flex items-center gap-2"><Users className="h-4 w-4 text-slate-400" aria-hidden /><dt className="sr-only">Size</dt><dd>{company.sizeRange} employees</dd></div>}
                <div className="flex items-center gap-2"><Briefcase className="h-4 w-4 text-slate-400" aria-hidden /><dt className="sr-only">Open roles</dt><dd>{company.openJobs} open {company.openJobs === 1 ? 'role' : 'roles'}</dd></div>
              </dl>
              {company.description && <p className="mt-5 whitespace-pre-line text-sm text-slate-700">{company.description}</p>}
            </section>

            <section aria-labelledby="roles-h">
              <h2 id="roles-h" className="mb-3 text-base font-semibold">Open roles</h2>
              {data.jobs.length === 0
                ? <EmptyState icon={Building2} title="No open roles right now" description="This company has nothing open. Check back soon, or save its jobs when they appear." />
                : <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{data.jobs.map((v) => <JobCard key={v.job.id} view={v} />)}</div>}
            </section>
          </div>
        )}
      </LoadState>
    </>
  )
}
