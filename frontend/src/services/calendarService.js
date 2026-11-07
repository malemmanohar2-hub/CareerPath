import api from './api'

const data = (r) => r.data

/** Calendar export (.ics). Both calls need the session cookie, so they go through the normal axios instance and come back as a Blob. */
export const calendarService = {
  /** Everything upcoming (and the last 7 days) the caller takes part in. */
  mine: () => api.get('/calendar/me.ics', { responseType: 'blob' }).then(data),
  /** One interview; 404 unless the caller is a participant. */
  interview: (id) => api.get(`/interviews/${encodeURIComponent(id)}/calendar.ics`, { responseType: 'blob' }).then(data),
}
