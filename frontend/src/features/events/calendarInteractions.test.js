import test from 'node:test';
import assert from 'node:assert/strict';
import { isoWeek, weekRowNumber, isCalendarDay, slotMinute, seedEventTime, updateAgendaRange, matchesEvent } from './calendarInteractions.js';

test('ISO weeks handle year boundaries', () => {
  assert.equal(isoWeek('2021-01-01'), 53);
  assert.equal(isoWeek('2021-01-04'), 1);
  assert.equal(isoWeek('2026-12-31'), 53);
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(isoWeek('2027-01-04'), 1);
  assert.equal(weekRowNumber('2026-12-27', 'sunday'), 53);
});
test('date validation rejects missing and impossible dates', () => {
  assert.equal(isCalendarDay(null), false);
  assert.equal(isCalendarDay('2026-02-29'), false);
  assert.equal(isCalendarDay('2024-02-29'), true);
});
test('click positions snap down to a valid quarter hour', () => {
  assert.equal(slotMinute(0, 8, 20), 480);
  assert.equal(slotMinute(0.5, 8, 20), 840);
  assert.equal(slotMinute(1, 0, 24), 1425);
  assert.equal(slotMinute(-1, 8, 20), 480);
});
test('quick creation seeds date and time for all supported event types', () => {
  const draft = {title:'Example'};
  const seeded = seedEventTime(draft,'2026-11-25',1425,60);
  assert.equal(seeded.startsAt,'2026-11-25T23:45');
  assert.equal(seeded.endsAt,'2026-11-26T00:45');
  assert.equal(seeded.deadline,seeded.startsAt);
  assert.equal(seeded.remindAt,seeded.startsAt);
  assert.equal(seeded.date,'2026-11-25');
  assert.equal(seedEventTime(draft,'2026-11-25',null),draft);
});

test('Agenda date changes keep both user-selected endpoints and other filters', () => {
  const initial = {from:'2026-11-01',to:'2026-11-30',types:['task'],categories:[]};
  const from = updateAgendaRange(initial,'from','2026-11-15');
  const to = updateAgendaRange(from,'to','2026-11-20');
  assert.deepEqual(to,{...initial,from:'2026-11-15',to:'2026-11-20'});
  assert.equal(updateAgendaRange(to,'from',''),to);
  assert.equal(updateAgendaRange(to,'to','2026-02-30'),to);
});
test('Agenda date changes keep the range ordered and limited to ten years', () => {
  const range = {from:'2026-11-01',to:'2026-11-30'};
  assert.deepEqual(updateAgendaRange(range,'from','2026-12-05'),{from:'2026-12-05',to:'2026-12-05'});
  assert.deepEqual(updateAgendaRange(range,'to','2026-10-25'),{from:'2026-10-25',to:'2026-10-25'});
  assert.deepEqual(updateAgendaRange(range,'to','2028-01-01'),{from:'2026-11-01',to:'2028-01-01'});
  assert.deepEqual(updateAgendaRange(range,'to','2038-01-01'),{from:'2028-01-01',to:'2038-01-01'});
});

test('event search matches only the title, ignoring case and surrounding whitespace', () => {
  const event = {title:'Зустріч команди', description:'Discuss roadmap', categories:['work'], calendarName:'Personal'};
  assert.equal(matchesEvent(event,'  ЗУСТРІЧ  '),true);
  assert.equal(matchesEvent(event,'work'),false);
  assert.equal(matchesEvent(event,'missing'),false);
  assert.equal(matchesEvent(event,'roadmap'),false);
  assert.equal(matchesEvent(event,'personal'),false);
  assert.equal(matchesEvent(event,' '),false);
  assert.equal(matchesEvent({title:'Reminder'},'remind'),true);
  assert.equal(matchesEvent({},'anything'),false);
});


test('holiday search matches local and international names, but not unrelated event fields', () => {
  const holiday = { type: 'holiday', title: 'Різдво', internationalName: 'Christmas Day' };
  for (const query of ['christmas', '  CHRISTMAS DAY ', 'різд']) assert.equal(matchesEvent(holiday, query), true);
  assert.equal(matchesEvent(holiday, 'holiday'), false);
  assert.equal(matchesEvent({ ...holiday, type: 'task' }, 'christmas'), false);
  assert.equal(matchesEvent({ type: 'holiday', title: 'Різдво', internationalName: null }, 'christmas'), false);
});
