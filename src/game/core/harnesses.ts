// Deterministic verification harnesses ported from BreachLedger.Tests.BreachLedgerMasterHarnesses.

import { AnatomyCqcMap } from './anatomy';
import { CqcDamageSolver } from './cqcSolver';
import { ImpactFeedbackBuffer } from './feedbackBuffer';
import { FormationRoleSolver } from './formationSolver';
import { LedgerKernel } from './ledger';
import {
  CombatStance,
  createSoldierState,
  DamageChannel,
  FormationRole,
  FormationShape,
  GuardSector,
  HitZone,
  ImpactFeedbackEvent,
  LedgerEventType,
  TeamId,
} from './types';

export interface HarnessResult {
  name: string;
  passed: boolean;
  detail: string;
}

export function verifyCheckpointTamper(): HarnessResult {
  const ledger = new LedgerKernel();
  const shard = { x: 1, y: 1, epoch: 1 };
  ledger.append(shard, 10, LedgerEventType.CheckpointSaved, '{"hp":100}');
  const payload = '{"squad":"iron","morale":0.9}';
  const digest = ledger.computeCheckpointDigest(payload);

  if (!ledger.verifyCheckpoint(payload, digest)) {
    return {
      name: 'VerifyCheckpointTamper',
      passed: false,
      detail: 'Valid checkpoint failed SHA-256 verification.',
    };
  }
  if (ledger.verifyCheckpoint('{"squad":"iron","morale":0.1}', digest)) {
    return {
      name: 'VerifyCheckpointTamper',
      passed: false,
      detail: 'Tampered checkpoint was not detected.',
    };
  }
  return {
    name: 'VerifyCheckpointTamper',
    passed: true,
    detail: `Digest ${digest.slice(0, 12)}… verified valid payload and rejected tampered morale.`,
  };
}

export function verifyShieldWallGuardAndWedgeFlank(): HarnessResult {
  const shard = { x: 2, y: 1, epoch: 1 };
  const defender = createSoldierState('def_0', 'tmpl_wall', shard, 100);
  const weapon = {
    minRangeMeters: 0.5,
    maxRangeMeters: 3.2,
    arcDegrees: 120,
    poiseDamage: 18,
    guardBreakMult: 1.15,
    flankMult: 1.4,
    chargeMomentumBonus: 0.4,
    detachChanceBonus01: 0.25,
    spilloverRatio01: 0.3,
  };
  const defense = {
    defenderYawRad: 0,
    guardArcDegrees: 145,
    isBraced: true,
    isShieldWall: true,
    poiseCurrent: 0,
    poiseMax: 120,
    staggerRemainingSeconds: 0,
  };
  const pkt = {
    attackerId: 'atk_0',
    targetUnitId: defender.unitId,
    shard,
    hitZone: HitZone.Torso,
    channel: DamageChannel.Slash,
    baseDamage: 30,
    armorPenetration01: 0.1,
    impulseStrength: 6,
    impulseDir: { x: 0, y: 0, z: -1 },
    tick: 5,
  };

  const frontRes = CqcDamageSolver.resolve(
    pkt,
    weapon,
    defense,
    defender,
    { x: 0, y: 0, z: 2 },
    { x: 0, y: 0, z: 0 },
    18,
    5,
  );
  if (!frontRes.wasGuarded || frontRes.guardAbsorbed <= 5) {
    return {
      name: 'VerifyShieldWallGuardAndWedgeFlank',
      passed: false,
      detail: `ShieldWall front guard did not mitigate hit (absorbed=${frontRes.guardAbsorbed.toFixed(1)}).`,
    };
  }

  const flankRes = CqcDamageSolver.resolve(
    pkt,
    weapon,
    defense,
    defender,
    { x: 2, y: 0, z: -0.5 },
    { x: 0, y: 0, z: 0 },
    9,
    6,
  );
  if (flankRes.wasGuarded || flankRes.sector === GuardSector.Front) {
    return {
      name: 'VerifyShieldWallGuardAndWedgeFlank',
      passed: false,
      detail: 'Flank attack failed to bypass front guard arc.',
    };
  }

  return {
    name: 'VerifyShieldWallGuardAndWedgeFlank',
    passed: true,
    detail: `Front absorbed ${frontRes.guardAbsorbed.toFixed(1)} dmg; Flank bypassed guard (${GuardSector[flankRes.sector]}).`,
  };
}

export function verifyFeedbackBudgetAndDeterminism(): HarnessResult {
  const shard = { x: 3, y: 1, epoch: 1 };
  const buf = new ImpactFeedbackBuffer(512);
  const defender = createSoldierState('def_batch', 'tmpl_wall', shard, 120);
  const weapon = {
    minRangeMeters: 0.5,
    maxRangeMeters: 3.0,
    arcDegrees: 120,
    poiseDamage: 16,
    guardBreakMult: 1.1,
    flankMult: 1.35,
    chargeMomentumBonus: 0.2,
    detachChanceBonus01: 0.2,
    spilloverRatio01: 0.25,
  };
  const defense = {
    defenderYawRad: 0,
    guardArcDegrees: 130,
    isBraced: false,
    isShieldWall: false,
    poiseCurrent: 0,
    poiseMax: 100,
    staggerRemainingSeconds: 0,
  };
  const pkt = {
    attackerId: 'atk_batch',
    targetUnitId: defender.unitId,
    shard,
    hitZone: HitZone.Torso,
    channel: DamageChannel.Slash,
    baseDamage: 24,
    armorPenetration01: 0.15,
    impulseStrength: 5,
    impulseDir: { x: 0, y: 0, z: -1 },
    tick: 1,
  };

  for (let i = 0; i < 120; i++) {
    const res = CqcDamageSolver.resolve(
      pkt,
      weapon,
      defense,
      defender,
      { x: 1.5, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      18 + (i % 10),
      1,
    );
    buf.record(
      res,
      pkt,
      shard,
      { x: 0, y: 0, z: 0 },
      { x: 1.5, y: 0, z: 0 },
      TeamId.AbyssalCrown,
      1,
    );
  }

  const sink: ImpactFeedbackEvent[] = [];
  const firstFrame = buf.drainBatch(48, sink);
  if (firstFrame !== 48 || buf.count !== 72) {
    return {
      name: 'VerifyFeedbackBudgetAndDeterminism',
      passed: false,
      detail: `Expected 48 drained / 72 remaining, got ${firstFrame} / ${buf.count}.`,
    };
  }

  const hashA = CqcDamageSolver.deterministicHash('unit_42', 19, 128);
  const hashB = CqcDamageSolver.deterministicHash('unit_42', 19, 128);
  if (hashA !== hashB) {
    return {
      name: 'VerifyFeedbackBudgetAndDeterminism',
      passed: false,
      detail: 'Deterministic detach hash diverged on identical inputs.',
    };
  }

  return {
    name: 'VerifyFeedbackBudgetAndDeterminism',
    passed: true,
    detail: `Drained ${firstFrame} / ${buf.count} remaining; hash 0x${hashA.toString(16)} repeatable.`,
  };
}

export function verifyFormationAndAnatomy(): HarnessResult {
  const slots = FormationRoleSolver.solve({
    formation: FormationShape.ShieldWall,
    stance: CombatStance.Braced,
    headcount: 16,
    morale01: 0.9,
    hasEnemyContact: true,
  });
  const frontCount = slots.filter((s) => s.role === FormationRole.Frontliner).length;
  const wedgeSlots = FormationRoleSolver.solve({
    formation: FormationShape.Wedge,
    stance: CombatStance.Charging,
    headcount: 16,
    morale01: 0.9,
    hasEnemyContact: true,
  });
  const flankCount = wedgeSlots.filter((s) => s.role === FormationRole.Flanker).length;

  const detached = new Uint8Array(50);
  detached[29] = 1; // sword arm reach loss
  detached[35] = 1; // leg speed loss
  detached[44] = 1; // banner morale loss
  const mods = AnatomyCqcMap.computeModifiers(detached);

  const ok =
    slots.length === 16 &&
    frontCount >= 8 &&
    flankCount >= 4 &&
    mods.reachPenaltyPerDetachMeters > 0.2 &&
    mods.speedPenaltyPerDetach01 > 0.1 &&
    mods.moralePenaltyPerDetach01 > 0.1;

  return {
    name: 'VerifyFormationAndAnatomy',
    passed: ok,
    detail: ok
      ? `ShieldWall front=${frontCount}, Wedge flank=${flankCount}; cripple reach-${mods.reachPenaltyPerDetachMeters.toFixed(2)}m spd-${Math.round(mods.speedPenaltyPerDetach01 * 100)}%.`
      : 'Formation quotas or anatomy detach penalties out of expected bounds.',
  };
}

export function runAllHarnesses(): HarnessResult[] {
  return [
    verifyCheckpointTamper(),
    verifyShieldWallGuardAndWedgeFlank(),
    verifyFeedbackBudgetAndDeterminism(),
    verifyFormationAndAnatomy(),
  ];
}
