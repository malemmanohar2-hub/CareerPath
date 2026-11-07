/** Badge tone + label for the various server-side status values. */
export const COMPANY_STATUS = {
  PENDING: { tone: 'warning', label: 'Pending review' },
  APPROVED: { tone: 'success', label: 'Approved' },
  REJECTED: { tone: 'danger', label: 'Rejected' },
  SUSPENDED: { tone: 'danger', label: 'Suspended' },
}

export const ENROLLMENT_STATUS = {
  UNVERIFIED: { tone: 'warning', label: 'Unverified' },
  VERIFIED: { tone: 'success', label: 'Verified' },
  REJECTED: { tone: 'danger', label: 'Rejected' },
}

export const ACCOUNT_STATUS = {
  PENDING_VERIFICATION: { tone: 'warning', label: 'Email not verified' },
  ACTIVE: { tone: 'success', label: 'Active' },
  SUSPENDED: { tone: 'danger', label: 'Suspended' },
  DELETED: { tone: 'neutral', label: 'Deleted' },
}

export const DOC_STATUS = {
  PENDING: { tone: 'warning', label: 'Awaiting review' },
  APPROVED: { tone: 'success', label: 'Accepted' },
  REJECTED: { tone: 'danger', label: 'Not accepted' },
}

export const JOB_STATUS = {
  DRAFT: { tone: 'neutral', label: 'Draft' },
  PUBLISHED: { tone: 'success', label: 'Published' },
  CLOSED: { tone: 'warning', label: 'Closed' },
  ARCHIVED: { tone: 'neutral', label: 'Archived' },
}

export const APPLICATION_STATUS = {
  APPLIED: { tone: 'info', label: 'Applied' },
  UNDER_REVIEW: { tone: 'info', label: 'Under review' },
  SHORTLISTED: { tone: 'success', label: 'Shortlisted' },
  ASSESSMENT: { tone: 'info', label: 'Assessment' },
  TECHNICAL_INTERVIEW: { tone: 'info', label: 'Technical interview' },
  HR_INTERVIEW: { tone: 'info', label: 'HR interview' },
  SELECTED: { tone: 'success', label: 'Selected' },
  REJECTED: { tone: 'danger', label: 'Not selected' },
  OFFER_ACCEPTED: { tone: 'success', label: 'Offer accepted' },
  OFFER_DECLINED: { tone: 'neutral', label: 'Offer declined' },
  WITHDRAWN: { tone: 'neutral', label: 'Withdrawn' },
}

export const ELIGIBILITY = {
  ELIGIBLE: { tone: 'success', label: 'Eligible' },
  NOT_ELIGIBLE: { tone: 'danger', label: 'Not eligible' },
  NOT_VERIFIED: { tone: 'warning', label: 'Not yet verified' },
}

export const JOB_TYPES = [
  { value: 'FULL_TIME', label: 'Full time' }, { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'INTERNSHIP_PPO', label: 'Internship + PPO' }, { value: 'CONTRACT', label: 'Contract' },
]
export const WORK_MODES = [{ value: 'ONSITE', label: 'On-site' }, { value: 'REMOTE', label: 'Remote' }, { value: 'HYBRID', label: 'Hybrid' }]
export const ROUND_TYPES = [
  { value: 'SCREENING', label: 'Screening' }, { value: 'ASSESSMENT', label: 'Assessment' }, { value: 'TECHNICAL', label: 'Technical interview' },
  { value: 'HR', label: 'HR interview' }, { value: 'GROUP_DISCUSSION', label: 'Group discussion' },
]
export const labelOf = (list, value) => list.find((x) => x.value === value)?.label || value

export const lookup = (map, key) => map[key] || { tone: 'neutral', label: key || '-' }

/** Host part of a URL, lower-cased without "www.", or '' when it cannot be parsed. */
export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * Does the recruiter's e-mail domain belong to the company website? A quick visual aid for reviewers:
 * "hr@acme.com" matches "https://www.acme.com" and "https://careers.acme.com", not "https://acme-jobs.net".
 */
export function domainMatchesWebsite(emailDomain, website) {
  const host = hostOf(website)
  const domain = (emailDomain || '').toLowerCase()
  if (!host || !domain) return false
  return host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`)
}

export const OFFER_STATUS = {
  DRAFT: { tone: 'neutral', label: 'Draft' },
  PUBLISHED: { tone: 'info', label: 'Open' },
  ACCEPTED: { tone: 'success', label: 'Accepted' },
  DECLINED: { tone: 'neutral', label: 'Declined' },
  WITHDRAWN: { tone: 'neutral', label: 'Withdrawn' },
  EXPIRED: { tone: 'warning', label: 'Expired' },
}

export const EMAIL_STATUS = {
  SENT: { tone: 'success', label: 'Delivered' },
  PENDING: { tone: 'info', label: 'Sending' },
  FAILED: { tone: 'warning', label: 'Will retry' },
  DEAD: { tone: 'danger', label: 'Gave up' },
}
