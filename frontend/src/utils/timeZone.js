export function getDeviceTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function getUserTimeZone(user) {
  const timeZone = user?.settings?.timeZone;
  return typeof timeZone === 'string' && timeZone ? timeZone : getDeviceTimeZone();
}
