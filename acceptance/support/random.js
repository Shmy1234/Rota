const DEFAULT_SEED = 1234;

export function baseSeed() {
  const configured = Number(process.env.RANDOM_SEED ?? DEFAULT_SEED);
  return Number.isInteger(configured) ? configured : DEFAULT_SEED;
}

export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (items) => items[int(0, items.length - 1)];
  const chance = (probability) => next() < probability;
  const shuffle = (items) => {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const other = int(0, index);
      [copy[index], copy[other]] = [copy[other], copy[index]];
    }
    return copy;
  };
  return Object.freeze({ next, int, pick, chance, shuffle });
}

export function pickOrNull(rng, items) {
  return items.length > 0 ? rng.pick(items) : null;
}
