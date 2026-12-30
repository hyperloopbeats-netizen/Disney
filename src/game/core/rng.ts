// Small seeded random generator (mulberry32). The simulation draws all of its
// random numbers from one of these, seeded from the level, so the same seed
// plays out the same match.

export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function matchSeed(levelSeed: number, riftTier: number): number {
  return (Math.imul(levelSeed | 0, 0x9e3779b1) ^ Math.imul(riftTier | 0, 0x85ebca6b)) >>> 0;
}
