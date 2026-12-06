export class NotificationService {
  constructor(http) { this.http = http; }
  async list() {
    const result = await this.http.get('/notifications');
    if (!result || !Array.isArray(result.notifications) || !Number.isInteger(result.unreadCount) || result.unreadCount < 0) throw new Error('INVALID_NOTIFICATIONS_RESPONSE');
    return result;
  }
  markRead(id) { return this.http.patch(`/notifications/${encodeURIComponent(id)}/read`, {}); }
  markAllRead() { return this.http.patch('/notifications/read-all', {}); }
}
