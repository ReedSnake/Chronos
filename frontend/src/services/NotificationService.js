export class NotificationService {
  constructor(http) { this.http = http; }
  async list() {
    const result = await this.http.get('/notifications');
    const validNotifications = Array.isArray(result?.notifications)
      && result.notifications.every((notification) => notification
        && typeof notification.id === 'string'
        && typeof notification.kind === 'string'
        && (notification.targetType === null || typeof notification.targetType === 'string')
        && (notification.targetId === null || typeof notification.targetId === 'string')
        && typeof notification.title === 'string'
        && typeof notification.message === 'string'
        && typeof notification.read === 'boolean');
    if (!validNotifications || !Number.isInteger(result.unreadCount) || result.unreadCount < 0) {
      throw new Error('INVALID_NOTIFICATIONS_RESPONSE');
    }
    return result;
  }
  markRead(id) { return this.http.patch(`/notifications/${encodeURIComponent(id)}/read`, {}); }
  markAllRead() { return this.http.patch('/notifications/read-all', {}); }
}
