// A bounded timeline keeps intermediate illustrated poses visible, even after a slow frame.
export function beginRabbitTurn(from, to) {
  return { from, to, elapsed: 0, duration: Math.max(200, 1100 * Math.abs(to - from) / Math.PI) };
}

export function advanceRabbitTurn(turn, dt, reduced = false) {
  const duration = reduced ? 200 : turn.duration;
  const elapsed = Math.min(duration, turn.elapsed + Math.max(0, Math.min(48, dt)));
  const progress = elapsed / duration;
  const eased = progress * progress * (3 - 2 * progress);
  return {
    turn: { ...turn, elapsed },
    progress,
    yaw: turn.from + (turn.to - turn.from) * eased,
  };
}

// Three fixed 2D drawings, with short transitions between them.
// Reduced motion uses only an opacity dissolve, with no profile or spatial movement.
export function rabbitPoseWeights(yaw, reduced = false) {
  const x = Math.max(0, Math.min(1, Math.abs(yaw) / Math.PI));
  if (reduced) return { front: 1-x, side: 0, back: x };
  const smooth = value => { const t = Math.max(0,Math.min(1,value)); return t*t*(3-2*t); };
  const profile = smooth((x-.12)/.26);
  const rear = smooth((x-.62)/.26);
  return { front: 1-profile, side: profile-rear, back: rear };
}
