import test from 'node:test';
import assert from 'node:assert/strict';
import { readLastCalendar, saveLastCalendar, preferredCalendar } from './lastCalendarPreference.js';

const storage = () => {const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};};
const calendars=[{id:'personal',isMain:true,isOwner:true},{id:'custom'},{id:'archived',isArchived:true}];
test('last calendar is stored immediately and independently for each user',()=>{
 const local=storage();
 saveLastCalendar('a','custom',local);
 saveLastCalendar('b','personal',local);
 assert.equal(readLastCalendar('a',local),'custom');
 assert.equal(readLastCalendar('b',local),'personal');
 assert.equal(preferredCalendar(calendars,readLastCalendar('a',local)).id,'custom');
});
test('unavailable or archived calendar falls back to main',()=>{
 assert.equal(preferredCalendar(calendars,'missing').id,'personal');
 assert.equal(preferredCalendar(calendars,'archived').id,'personal');
 assert.equal(preferredCalendar([],'custom'),null);
});
test('storage failures preserve the choice for the current session',()=>{
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 saveLastCalendar('blocked','custom',blocked);
 assert.equal(readLastCalendar('blocked',blocked),'custom');
});
