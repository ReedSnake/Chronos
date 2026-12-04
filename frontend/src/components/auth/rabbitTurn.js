// Accumulate time only for rendered frames; a slow or hidden tab must not skip the turn.
export function beginRabbitTurn(from, to) {
  return { from, to, elapsed: 0, duration: Math.max(200, 1250 * Math.abs(to - from) / Math.PI) };
}

export function advanceRabbitTurn(turn, dt, reduced = false) {
  const elapsed = Math.min(turn.duration, turn.elapsed + Math.max(0, Math.min(48, dt)));
  const progress = reduced ? 1 : elapsed / turn.duration;
  const eased = progress * progress * (3 - 2 * progress);
  return {
    turn: { ...turn, elapsed },
    progress,
    yaw: turn.from + (turn.to - turn.from) * eased,
  };
}
