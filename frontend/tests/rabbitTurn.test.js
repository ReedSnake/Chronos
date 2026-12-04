import test from 'node:test';
import assert from 'node:assert/strict';
import { beginRabbitTurn, advanceRabbitTurn, rabbitPoseWeights } from '../src/components/auth/rabbitTurn.js';

test('normal turn shows all three fixed drawings before reaching the back', () => {
  let frame=advanceRabbitTurn(beginRabbitTurn(0,Math.PI),0);
  let seenSide=false, intermediate=false;
  for(let i=0;i<100&&frame.progress<1;i++){
    frame=advanceRabbitTurn(frame.turn,16);
    const w=rabbitPoseWeights(frame.yaw);
    seenSide ||= w.side>.99;
    intermediate ||= w.front>0&&w.front<1;
    assert.ok(Math.abs(w.front+w.side+w.back-1)<1e-9);
  }
  assert.ok(seenSide&&intermediate);
  assert.equal(frame.yaw,Math.PI);
  assert.deepEqual(rabbitPoseWeights(frame.yaw),{front:0,side:0,back:1});
});
test('return starts from the current angle without jumping',()=>{
  const halfway=advanceRabbitTurn(beginRabbitTurn(0,Math.PI),48);
  const returning=beginRabbitTurn(halfway.yaw,0);
  assert.equal(advanceRabbitTurn(returning,0).yaw,halfway.yaw);
  assert.ok(advanceRabbitTurn(returning,16).yaw<halfway.yaw);
});
test('reduced motion uses a short non-spatial dissolve instead of a snap',()=>{
  let frame=advanceRabbitTurn(beginRabbitTurn(0,Math.PI),16,true);
  assert.ok(frame.yaw>0&&frame.yaw<Math.PI);
  assert.equal(rabbitPoseWeights(frame.yaw,true).side,0);
  for(let i=0;i<20&&frame.progress<1;i++)frame=advanceRabbitTurn(frame.turn,16,true);
  assert.equal(frame.yaw,Math.PI);
});
test('a slow frame cannot skip the turn',()=>{
  assert.ok(advanceRabbitTurn(beginRabbitTurn(0,Math.PI),5000).progress<.1);
});
