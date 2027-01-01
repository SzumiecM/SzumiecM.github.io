/**
 * Doggos — Deterministic Seeded PRNG (mulberry32 + FNV-1a string hashing)
 * Pure ES module, zero dependencies, zero DOM references.
 */

export function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 0x9e3779b9;
  }
  const str = String(input ?? 'doggos');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

export function createRng(seed) {
  let state = hashSeed(seed);

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    if (max <= min) return min;
    return min + Math.floor(next() * (max - min + 1));
  }

  function pick(arr) {
    return arr[Math.floor(next() * arr.length)];
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function chance(p) {
    return next() < p;
  }

  return {
    seed: hashSeed(seed),
    next,
    int,
    pick,
    shuffle,
    chance,
  };
}

export function deriveLevelSeed(levelNumber, customSeed = null) {
  if (customSeed !== null && customSeed !== undefined && String(customSeed).trim() !== '') {
    const raw = String(customSeed).trim();
    const numeric = Number(raw);
    if (Number.isInteger(numeric) && numeric >= 0 && String(numeric) === raw) {
      return numeric >>> 0;
    }
    return hashSeed(raw);
  }
  // Deterministic well-mixed campaign seed per level
  return hashSeed(`doggos-campaign-v1-L${levelNumber}`);
}

export function deriveDailySeed(dateStr) {
  return hashSeed(`doggos-daily-v1-${dateStr}`);
}

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatSeedCode(seed) {
  return (hashSeed(seed) >>> 0).toString(36).toUpperCase().padStart(6, '0');
}

export function parseSeedCode(str) {
  if (!str) return null;
  const cleaned = String(str).trim().toUpperCase();
  if (/^[0-9A-Z]{1,10}$/.test(cleaned)) {
    const parsed = parseInt(cleaned, 36);
    if (Number.isFinite(parsed) && parsed > 0) return parsed >>> 0;
  }
  return hashSeed(cleaned);
}
