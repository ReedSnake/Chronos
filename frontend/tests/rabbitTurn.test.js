import test from 'node:test';
import assert from 'node:assert/strict';
import { beginRabbitTurn, advanceRabbitTurn } from '../src/components/auth/rabbitTurn.js';

test('privacy turn progresses through intermediate angles and reaches the back', () => {
  let turn = beginRabbitTurn(0, Math.PI);
  let frame = advanceRabbitTurn(turn, 16);
  assert.ok(frame.yaw > 0 && frame.yaw < Math.PI);
  let previous = frame.yaw;
  while (frame.progress < 1) {
    frame = advanceRabbitTurn(frame.turn, 16);
    assert.ok(frame.yaw >= previous);
    previous = frame.yaw;
  }
  assert.equal(frame.yaw, Math.PI);
});

test('returning mid-turn starts at the actual current angle', () => {
  const halfway = advanceRabbitTurn(beginRabbitTurn(0, Math.PI), 48);
  const returning = beginRabbitTurn(halfway.yaw, 0);
  assert.equal(advanceRabbitTurn(returning, 0).yaw, halfway.yaw);
  assert.ok(advanceRabbitTurn(returning, 16).yaw < halfway.yaw);
});

test('slow frames cannot skip the animation; reduced motion uses the target pose', () => {
  const turn = beginRabbitTurn(0, Math.PI);
  assert.ok(advanceRabbitTurn(turn, 5000).progress < 0.1);
  assert.equal(advanceRabbitTurn(turn, 16, true).yaw, Math.PI);
});
