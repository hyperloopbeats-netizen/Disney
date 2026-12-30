// 50-Part Anatomy CQC Map (0-49), exact port of BreachLedger.Combat.AnatomyCqcMap

import { AnatomyHitZone, AnatomyPartSpec } from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class AnatomyCqcMap {
  public static readonly PART_COUNT = 50;
  private static readonly SPECS: AnatomyPartSpec[] = AnatomyCqcMap.buildSpecs();

  public static get(partIndex: number): AnatomyPartSpec {
    return AnatomyCqcMap.SPECS[clamp(Math.floor(partIndex), 0, AnatomyCqcMap.PART_COUNT - 1)];
  }

  public static computeModifiers(detached: ArrayLike<number | boolean>): AnatomyPartSpec {
    let guardSum = 0;
    let guardCount = 0;
    let reachPen = 0;
    let speedPen = 0;
    let dmgPen = 0;
    let moralePen = 0;
    let poiseMult = 1;

    const len = Math.min(detached.length, AnatomyCqcMap.PART_COUNT);
    for (let i = 0; i < len; i++) {
      const spec = AnatomyCqcMap.SPECS[i];
      if (!detached[i]) {
        if (spec.guardCoverage01 > 0) {
          guardSum += spec.guardCoverage01;
          guardCount++;
        }
        continue;
      }
      reachPen += spec.reachPenaltyPerDetachMeters;
      speedPen += spec.speedPenaltyPerDetach01;
      dmgPen += spec.damagePenaltyPerDetach01;
      moralePen += spec.moralePenaltyPerDetach01;
      poiseMult = Math.max(poiseMult, spec.poiseShockMult);
    }

    const avgGuard = guardCount > 0 ? guardSum / guardCount : 0;
    return {
      partIndex: -1,
      zone: AnatomyHitZone.Torso,
      guardCoverage01: clamp(avgGuard, 0, 1),
      reachPenaltyPerDetachMeters: clamp(reachPen, 0, 1.5),
      speedPenaltyPerDetach01: clamp(speedPen, 0, 0.75),
      damagePenaltyPerDetach01: clamp(dmgPen, 0, 0.8),
      moralePenaltyPerDetach01: clamp(moralePen, 0, 0.85),
      poiseShockMult: poiseMult,
    };
  }

  public static zoneRange(zone: AnatomyHitZone): [number, number] {
    switch (zone) {
      case AnatomyHitZone.Head:
        return [0, 5];
      case AnatomyHitZone.Torso:
        return [6, 17];
      case AnatomyHitZone.OffHandOrWeaponArm:
        return [18, 27];
      case AnatomyHitZone.SwordArm:
        return [28, 32];
      case AnatomyHitZone.Legs:
        return [33, 43];
      case AnatomyHitZone.BannerRig:
      default:
        return [44, 49];
    }
  }

  private static buildSpecs(): AnatomyPartSpec[] {
    const arr: AnatomyPartSpec[] = new Array(AnatomyCqcMap.PART_COUNT);
    for (let i = 0; i < AnatomyCqcMap.PART_COUNT; i++) {
      if (i <= 5) {
        const guard = i === 2 ? 0.45 : i === 3 || i === 4 ? 0.3 : i === 0 ? 0.25 : i === 1 ? 0.2 : 0.15;
        const poise = i === 0 ? 1.65 : i === 3 || i === 4 ? 1.25 : 1.15;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.Head,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: 0,
          speedPenaltyPerDetach01: 0,
          damagePenaltyPerDetach01: 0.03,
          moralePenaltyPerDetach01: i === 5 ? 0.08 : 0.02,
          poiseShockMult: poise,
        };
      } else if (i <= 17) {
        const guard = i === 6 || i === 7 || i === 8 ? 0.82 : i === 14 ? 0.2 : 0.6;
        const dmg = i === 7 || i === 8 ? 0.06 : 0.02;
        const poise = i === 11 ? 1.35 : i === 14 ? 1.5 : 1.05;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.Torso,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: 0,
          speedPenaltyPerDetach01: i === 12 || i === 13 || i === 17 ? 0.04 : 0,
          damagePenaltyPerDetach01: dmg,
          moralePenaltyPerDetach01: 0.01,
          poiseShockMult: poise,
        };
      } else if (i <= 27) {
        const guard = i === 18 || i === 19 ? 0.93 : 0.68;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.OffHandOrWeaponArm,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: 0,
          speedPenaltyPerDetach01: 0,
          damagePenaltyPerDetach01: 0.01,
          moralePenaltyPerDetach01: 0.01,
          poiseShockMult: 1.0,
        };
      } else if (i <= 32) {
        const guard = i === 28 ? 0.45 : 0.3;
        const reach = i === 29 || i === 30 ? 0.22 : 0.05;
        const dmg = i === 28 || i === 32 ? 0.12 : 0.07;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.SwordArm,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: reach,
          speedPenaltyPerDetach01: 0,
          damagePenaltyPerDetach01: dmg,
          moralePenaltyPerDetach01: 0.01,
          poiseShockMult: 1.1,
        };
      } else if (i <= 43) {
        const guard = i >= 35 && i <= 38 ? 0.36 : 0.24;
        const spd = i === 35 || i === 36 ? 0.14 : 0.08;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.Legs,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: 0,
          speedPenaltyPerDetach01: spd,
          damagePenaltyPerDetach01: 0,
          moralePenaltyPerDetach01: 0.01,
          poiseShockMult: 1.15,
        };
      } else {
        const guard = i === 46 || i === 47 ? 0.05 : 0;
        const morale = i === 44 || i === 45 ? 0.14 : 0.06;
        arr[i] = {
          partIndex: i,
          zone: AnatomyHitZone.BannerRig,
          guardCoverage01: guard,
          reachPenaltyPerDetachMeters: 0,
          speedPenaltyPerDetach01: 0,
          damagePenaltyPerDetach01: 0.01,
          moralePenaltyPerDetach01: morale,
          poiseShockMult: 1.0,
        };
      }
    }
    return arr;
  }
}
