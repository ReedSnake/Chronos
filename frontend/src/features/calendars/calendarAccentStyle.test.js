import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarAccentStyle } from './calendarAccentStyle.js';

test('calendar accent preserves a valid calendar color and uses readable text', () => {
  assert.deepEqual(calendarAccentStyle('#303030'), {'--calendar-color':'#303030','--calendar-accent-ink':'#FFFFFF'});
  assert.deepEqual(calendarAccentStyle('#FFFFFF'), {'--calendar-color':'#FFFFFF','--calendar-accent-ink':'#303030'});
  assert.deepEqual(calendarAccentStyle('#777777'), {'--calendar-color':'#777777','--calendar-accent-ink':'#000000'});
  assert.equal(calendarAccentStyle('#8EB1D7')['--calendar-color'], '#8EB1D7');
});
test('missing or invalid calendar colors fall back to the Chronos accent', () => {
  for (const color of [undefined, null, '', 'red', '#123', 'url(x)']) {
    assert.deepEqual(calendarAccentStyle(color), {'--calendar-color':'#F5BC5A','--calendar-accent-ink':'#303030'});
  }
});

test('blue action buttons keep the original calendar color and use white text',()=>{
  const style=calendarAccentStyle('#8EB1D7');
  assert.equal(style['--calendar-color'],'#8EB1D7');
  assert.equal(style['--calendar-accent-ink'],'#FFFFFF');
  assert.match(style['--calendar-action-color'],/^#[0-9a-f]{6}$/);
});
