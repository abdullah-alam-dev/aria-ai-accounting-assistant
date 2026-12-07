// Brute-force protection for sign-in. Failures are counted per (client IP +
// e-mail): after MAX_FAILURES failed attempts within the window that pair is
// blocked until the window passes. Counting per pair (not per e-mail) means an
// attacker cannot lock a real user out from the user's own network, and a
// successful sign-in clears the counter.
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

export const createLoginThrottle = ({ max = MAX_FAILURES, windowMs = WINDOW_MS, now = () => Date.now() } = {}) => {
  const failures = new Map(); // key -> timestamps of recent failures
  const keyOf = (ip, email) => `${ip}|${String(email).trim().toLowerCase()}`;
  const recent = (key) => {
    const cutoff = now() - windowMs;
    const list = (failures.get(key) || []).filter((t) => t > cutoff);
    if (list.length) failures.set(key, list); else failures.delete(key);
    return list;
  };
  return {
    // Seconds until the pair may try again, or 0 if it is not blocked.
    retryAfter(ip, email) {
      const list = recent(keyOf(ip, email));
      return list.length >= max ? Math.max(1, Math.ceil((list[0] + windowMs - now()) / 1000)) : 0;
    },
    fail(ip, email) {
      const key = keyOf(ip, email);
      failures.set(key, [...recent(key), now()]);
      if (failures.size > 10_000) for (const k of [...failures.keys()].slice(0, 1_000)) recent(k);
    },
    succeed(ip, email) {
      failures.delete(keyOf(ip, email));
    },
  };
};

export const loginThrottle = createLoginThrottle();
