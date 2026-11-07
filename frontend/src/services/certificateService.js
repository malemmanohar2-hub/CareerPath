import api from './api'

const data = (r) => r.data

/** Verified placement certificates (docs/API_ADVANCED.md section 4). */
export const certificateService = {
  /** Student: creates the credential for an ACCEPTED offer, or returns the one that already exists. */
  create: (offerId) => api.post(`/students/offers/${offerId}/certificate`).then(data),
  /** Student: certificates for the accepted offers (includes packageLpa and joiningDate; nothing is created). */
  mine: () => api.get('/students/certificates').then(data),
  /**
   * Anyone, no sign-in: the public facts of one certificate. 404 = unknown code, 429 = too many lookups from this address.
   * The /public/ prefix is exempt from the silent session refresh in api.js.
   */
  verify: (code) => api.get(`/public/verify/${encodeURIComponent(code)}`).then(data),
}
