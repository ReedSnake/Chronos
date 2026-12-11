import { weekDays } from '../events/PlannerGrid';
import { yearRange } from '../events/yearModel';

const pad = (value) => String(value).padStart(2, '0');
export function monthRange(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    from: `${year}-${pad(month + 1)}-01`,
    to: `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`,
  };
}

export function viewRange(day, view, startsOn) {
  if (view === 'year') return yearRange(day);
  if (['month', 'agenda'].includes(view)) {
    return monthRange(new Date(Number(day.slice(0,4)), Number(day.slice(5,7))-1, 1));
  }
  const days = ['week', 'overview'].includes(view) ? weekDays(day, startsOn) : [day];
  return { from: days[0], to: days[days.length - 1] };
}

export function daysForMonth(month, startsOn = 'monday') {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + (startsOn === 'sunday' ? 0 : 6)) % 7;
  const days = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= new Date(year, monthIndex + 1, 0).getDate(); day += 1) {
    days.push({ day, key: `${year}-${pad(monthIndex + 1)}-${pad(day)}` });
  }
  while (days.length % 7) days.push(null);
  return days;
}

