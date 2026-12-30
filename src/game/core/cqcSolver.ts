// Deterministic CQC Damage, Guard Sector, Flank, Poise & Part-Detachment Solver.
// Exact TypeScript port of BreachLedger.Combat.CqcDamageSolver.

import { AnatomyCqcMap } from './anatomy';
import {
  CqcDefenseState,
  CqcResolution,
  CqcWeaponSpec,
  DamageChannel,
  GuardSector,
  HitPacket,
  SoldierState,
  Vec3,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class CqcDamageSolver {
  public static classifySector(
    defenderYawRad: number,
    defenderPos: Vec3,
    attackerPos: Vec3,
    guardArcDeg = 120,
  ): GuardSector {
    const fx = Math.sin(defenderYawRad);
    const fz = Math.cos(defenderYawRad);
    const tx = attackerPos.x - defenderPos.x;
    const tz = attackerPos.z - defenderPos.z;
    const lenSq = tx * tx + tz * tz;
    if (lenSq < 0.0001) return GuardSector.Front;

    const invLen = 1 / Math.sqrt(lenSq);
    const dot = clamp(fx * (tx * invLen) + fz * (tz * invLen), -1, 1);
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    const halfGuard = clamp(guardArcDeg * 0.5, 15, 175);

    if (angleDeg <= halfGuard) return GuardSector.Front;
    return angleDeg >= 125 ? GuardSector.Rear : GuardSector.Flank;
  }

  public static resolve(
    packet: HitPacket,
    weapon: CqcWeaponSpec,
    defense: CqcDefenseState,
    defender: SoldierState,
    attackerPos: Vec3,
    defenderPos: Vec3,
    preferredPartIndex: number,
    tick: number,
  ): CqcResolution {
    const effectiveTick = packet.tick === 0 ? tick : packet.tick;
    const partIndex = CqcDamageSolver.selectPartIndex(defender, preferredPartIndex, effectiveTick);
    const partSpec = AnatomyCqcMap.get(partIndex);
    const sector = CqcDamageSolver.classifySector(
      defense.defenderYawRad,
      defenderPos,
      attackerPos,
      defense.guardArcDegrees,
    );

    const sectorMult =
      sector === GuardSector.Front
        ? 1.0
        : sector === GuardSector.Flank
          ? Math.max(1.0, weapon.flankMult)
          : Math.max(1.15, weapon.flankMult * 1.25);

    const stanceVuln = defense.staggerRemainingSeconds > 0 ? 1.28 : 1.0;
    const chargeScale =
      sector === GuardSector.Front
        ? 1.0 + Math.max(0, weapon.chargeMomentumBonus) * 0.35
        : 1.0 + Math.max(0, weapon.chargeMomentumBonus) * 0.6;

    const effectivePen =
      packet.channel === DamageChannel.Siege
        ? clamp(packet.armorPenetration01 + 0.4, 0, 1)
        : packet.channel === DamageChannel.Pierce
          ? clamp(packet.armorPenetration01 + 0.2, 0, 1)
          : packet.channel === DamageChannel.Blunt
            ? clamp(packet.armorPenetration01 + 0.12, 0, 1)
            : packet.armorPenetration01;

    const rawDamage = Math.max(0, packet.baseDamage) * sectorMult * stanceVuln * chargeScale;
    let guardAbsorbed = 0;
    let wasGuarded = false;

    if (sector === GuardSector.Front && defense.staggerRemainingSeconds <= 0) {
      const stanceBonus = defense.isShieldWall ? 0.35 : defense.isBraced ? 0.22 : 0.05;
      const channelGuardFactor =
        packet.channel === DamageChannel.Blunt
          ? 0.35
          : packet.channel === DamageChannel.Siege
            ? 0.2
            : packet.channel === DamageChannel.Pierce
              ? 0.72
              : 0.85;

      const guardRatio = clamp(
        ((partSpec.guardCoverage01 + stanceBonus) *
          channelGuardFactor *
          (1 - effectivePen * 0.65)) /
          Math.max(0.25, weapon.guardBreakMult),
        0,
        0.85,
      );

      guardAbsorbed = rawDamage * guardRatio;
      wasGuarded = guardRatio >= 0.18;
    }

    const postGuardDamage = Math.max(0, rawDamage - guardAbsorbed);
    const currentHp = defender.hp[partIndex];
    const appliedDamage = Math.min(currentHp, postGuardDamage);
    const remainder = Math.max(0, postGuardDamage - currentHp);
    const nextHp = Math.max(0, currentHp - postGuardDamage);
    defender.hp[partIndex] = nextHp;

    const spillover = remainder * clamp(weapon.spilloverRatio01, 0, 0.75);
    if (spillover > 0 && partIndex !== 6 && defender.hp.length > 6) {
      defender.hp[6] = Math.max(0, defender.hp[6] - spillover);
    }

    const sectorPoiseMult =
      sector === GuardSector.Rear ? 1.45 : sector === GuardSector.Flank ? 1.2 : 1.0;
    const poiseGain =
      (weapon.poiseDamage + guardAbsorbed * 0.35) * partSpec.poiseShockMult * sectorPoiseMult;
    let nextPoise = defense.poiseCurrent + poiseGain;
    let nextStagger = defense.staggerRemainingSeconds;
    let triggeredStagger = false;

    if (defense.poiseMax > 0 && nextPoise >= defense.poiseMax) {
      nextPoise = 0;
      nextStagger = Math.max(nextStagger, 1.15);
      triggeredStagger = true;
    }

    let detachedPart = false;
    if (!defender.detached[partIndex] && nextHp <= 0.001) {
      const detachScore = clamp(
        0.45 +
          weapon.detachChanceBonus01 +
          (triggeredStagger ? 0.25 : 0) +
          (sector === GuardSector.Rear ? 0.15 : 0),
        0,
        1,
      );
      const hash = CqcDamageSolver.deterministicHash(defender.unitId, partIndex, effectiveTick);
      const roll01 = (hash & 0xffff) / 65535;
      if (roll01 <= detachScore) {
        defender.detached[partIndex] = 1;
        detachedPart = true;
      }
    }

    const flash01 =
      wasGuarded && !detachedPart
        ? clamp(0.25 + guardAbsorbed * 0.01, 0.25, 0.45)
        : clamp(0.55 + postGuardDamage * 0.02, 0.55, 1.0);

    return {
      partIndex,
      zone: partSpec.zone,
      sector,
      finalPartDamage: appliedDamage,
      spilloverDamage: spillover,
      guardAbsorbed,
      nextPoise,
      nextStaggerSeconds: nextStagger,
      detachedPart,
      triggeredStagger,
      wasGuarded,
      suggestedFlash01: flash01,
    };
  }

  public static deterministicHash(unitId: string, partIndex: number, tick: number): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < unitId.length; i++) {
      h ^= unitId.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= Math.imul(partIndex | 0, 374761393) >>> 0;
    const tLo = tick >>> 0;
    const tHi = Math.floor(tick / 0x100000000) >>> 0;
    h ^= Math.imul((tLo ^ tHi) >>> 0, 668265263) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  private static selectPartIndex(
    defender: SoldierState,
    preferredPartIndex: number,
    tick: number,
  ): number {
    const count = Math.min(AnatomyCqcMap.PART_COUNT, defender.hp.length);
    const clampedPref = clamp(Math.floor(preferredPartIndex), 0, count - 1);
    if (!defender.detached[clampedPref] && defender.hp[clampedPref] > 0) return clampedPref;

    const start = Math.abs(Math.floor(tick)) % count;
    for (let offset = 0; offset < count; offset++) {
      const idx = (start + offset) % count;
      if (!defender.detached[idx] && defender.hp[idx] > 0) return idx;
    }
    return clampedPref;
  }
}
