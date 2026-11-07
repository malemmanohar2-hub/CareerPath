import api from './api'

const data = (r) => r.data

export const notificationService = {
  list: (params) => api.get('/notifications', { params }).then(data),
  unreadCount: () => api.get('/notifications/unread-count').then(data).then((d) => d.count),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then(data),
  markAllRead: () => api.post('/notifications/read-all'),
  getPreferences: () => api.get('/notifications/preferences').then(data),
  updatePreferences: (prefs) => api.put('/notifications/preferences', prefs).then(data),
}
