// Small math helpers shared by the simulation and its systems.

export const GRAVITY = 26;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function normalizeAngle(rad: number): number {
  while (rad > Math.PI) rad -= Math.PI * 2;
  while (rad < -Math.PI) rad += Math.PI * 2;
  return rad;
}

export function lerpAngle(current: number, target: number, t: number): number {
  return current + normalizeAngle(target - current) * Math.min(1, t);
}
