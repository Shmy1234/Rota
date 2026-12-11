const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

export function createLoginThrottle(clock) {
  const failures = new Map();
  const recent = (username) => {
    const cutoff = clock.now() - WINDOW_MS;
    const kept = (failures.get(username) ?? []).filter((at) => at > cutoff);
    failures.set(username, kept);
    return kept;
  };
  return Object.freeze({
    isBlocked: (username) => recent(username).length >= MAX_FAILURES,
    recordFailure: (username) => recent(username).push(clock.now()),
  });
}
