const memory = new Map();
const key = userId => 'chronos:last-calendar:'+userId;
export function readLastCalendar(userId, storage) {
  if(!userId)return '';
  if(!storage&&memory.has(userId))return memory.get(userId);
  try {
    const raw=(storage||globalThis.localStorage).getItem(key(userId));
    if(raw!==null){const value=JSON.parse(raw);if(typeof value==='string')return value;}
  } catch {}
  return memory.get(userId)||'';
}
export function saveLastCalendar(userId, calendarId, storage) {
  if(!userId||typeof calendarId!=='string'||!calendarId)return;
  memory.set(userId,calendarId);
  try{(storage||globalThis.localStorage).setItem(key(userId),JSON.stringify(calendarId));}catch{}
}
export function preferredCalendar(calendars, storedId) {
  const active=calendars.filter(c=>!c.isArchived);
  return active.find(c=>c.id===storedId)||active.find(c=>c.isMain&&c.isOwner)||active[0]||null;
}
