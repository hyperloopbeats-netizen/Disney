// Single source of truth for the 10.5x expanded BreachLedger war map (~180m x 170m),
// Recharge Pubs/Homes, distinct Enemy Legion camps, cobblestone road network, and named districts.

import { RechargePub } from './types';

export const MAP_HALF_W = 90;
export const MAP_MIN_Z = -95;
export const MAP_MAX_Z = 75;
export const GATE_Z = -6.5;
export const GATE_HALF_OPENING = 4.6;
export const WALL_SEGMENT_MAX_X = 32; // Curtain wall spans [-32..-4.6] and [4.6..32]; flanks open beyond!

export const RECHARGE_PUBS: RechargePub[] = [
  {
    id: 'pub_gilded_flagon',
    name: 'The Gilded Flagon',
    kind: 'pub',
    x: -18,
    z: 32,
    radius: 9.5,
  },
  {
    id: 'home_westgate_inn',
    name: 'Westgate Inn',
    kind: 'home',
    x: -54,
    z: 2,
    radius: 9.0,
  },
  {
    id: 'lodge_hearthstone',
    name: 'Hearthstone Lodge',
    kind: 'lodge',
    x: 52,
    z: 18,
    radius: 9.0,
  },
];

export interface LegionCampDef {
  id: string;
  name: string;
  x: number;
  z: number;
  aggroRadius: number;
  shields: number;
  pikes: number;
  raiders: number;
  hasBoss?: boolean;
}

export const LEGION_CAMPS: LegionCampDef[] = [
  {
    id: 'legion_gate_vanguard',
    name: 'Outer Gate Vanguard',
    x: 1.5,
    z: 0.2,
    aggroRadius: 24,
    shields: 8,
    pikes: 2,
    raiders: 4,
  },
  {
    id: 'legion_ironspike_west',
    name: 'Ironspike Raiders',
    x: -44,
    z: 22,
    aggroRadius: 24,
    shields: 4,
    pikes: 0,
    raiders: 6,
  },
  {
    id: 'legion_ashen_east',
    name: 'Ashen Pikemen',
    x: 44,
    z: -18,
    aggroRadius: 24,
    shields: 3,
    pikes: 6,
    raiders: 2,
  },
  {
    id: 'legion_crimson_nw',
    name: 'Crimson Reavers',
    x: -36,
    z: -48,
    aggroRadius: 26,
    shields: 4,
    pikes: 3,
    raiders: 5,
  },
  {
    id: 'legion_abyssal_keep',
    name: 'Abyssal Crown Keep',
    x: 0,
    z: -56,
    aggroRadius: 30,
    shields: 5,
    pikes: 5,
    raiders: 0,
    hasBoss: true,
  },
];

export function resolveDistrictName(x: number, z: number): string {
  for (const pub of RECHARGE_PUBS) {
    if (Math.hypot(x - pub.x, z - pub.z) <= pub.radius + 3) {
      return `${pub.name} (Safe Hearth)`;
    }
  }
  if (z < -38 && Math.abs(x) < 26) return 'Abyssal Crown Keep';
  if (z < -26 && x < -18) return 'North-West Reaver Camp';
  if (z < -4 && x > 26) return 'East Pike Causeway';
  if (z > 4 && x < -26) return 'West Siege Yard';
  if (z > 20) return 'Ironhaven Hamlet';
  if (z < -6) return 'Inner Citadel Courtyard';
  return 'Outer Gate Approaches';
}

export function findNearestPub(x: number, z: number): RechargePub {
  let best = RECHARGE_PUBS[0];
  let bestDist = Infinity;
  for (const p of RECHARGE_PUBS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function clampInsideWall(
  x: number,
  z: number,
  gateBreached: boolean,
  prevZ: number,
): [number, number] {
  const cx = Math.max(-MAP_HALF_W + 2, Math.min(MAP_HALF_W - 2, x));
  let cz = Math.max(MAP_MIN_Z + 2, Math.min(MAP_MAX_Z - 2, z));

  // Curtain wall blocks [-32..32] at z = -6.5 (open flanks beyond 32!)
  const inWallX = Math.abs(cx) < WALL_SEGMENT_MAX_X + 0.6;
  const inGateOpening = Math.abs(cx) < GATE_HALF_OPENING - 0.6;
  if (inWallX && (!inGateOpening || !gateBreached)) {
    if (Math.abs(cz - GATE_Z) < 2.0) {
      cz = prevZ >= GATE_Z ? GATE_Z + 2.0 : GATE_Z - 2.0;
    }
  }
  return [cx, cz];
}
