// HUD snapshot for BreachLedgerSimulation, split out of simulation.ts.
// The engine asks for a snapshot ten times a second. The minimap list, the
// largest part of it, is rebuilt at most twice a second of game time.

import { AnatomyCqcMap } from './anatomy';
import { getWeaponDef } from './catalog';
import type { BreachLedgerSimulation } from './simulation';
import { getActSpec } from './storyline';
import {
  CqcTelemetrySnapshot,
  FormationRole,
  GameHudSnapshot,
  SkillCooldownSnapshot,
} from './types';
import { xpRequiredForLevel } from './upgrades';

type MinimapEntities = GameHudSnapshot['minimapEntities'];
type Soldier = BreachLedgerSimulation['soldiers'][number];

const MINIMAP_REFRESH_SECONDS = 0.5;
const minimapCache = new WeakMap<BreachLedgerSimulation, { at: number; phase: string; entities: MinimapEntities }>();

function cachedMinimap(sim: BreachLedgerSimulation, build: () => MinimapEntities): MinimapEntities {
  const hit = minimapCache.get(sim);
  const t = sim.elapsedSeconds;
  if (hit && hit.phase === sim.phase && t >= hit.at && t - hit.at < MINIMAP_REFRESH_SECONDS) {
    return hit.entities;
  }
  const entities = build();
  minimapCache.set(sim, { at: t, phase: sim.phase, entities });
  return entities;
}

function buildMinimap(
  sim: BreachLedgerSimulation,
  legions: GameHudSnapshot['legions'],
  aliveAllies: Soldier[],
  aliveEnemies: Soldier[],
): MinimapEntities {
  return [
    { x: sim.level.startingBase.x, z: sim.level.startingBase.z, kind: 'pub' as const, label: 'Base Sanctum' },
    ...sim.level.pubs.map((p) => ({ x: p.x, z: p.z, kind: 'pub' as const, label: p.name })),
    ...legions
      .filter((l) => !l.defeated)
      .slice(0, 40)
      .map((l) => ({ x: l.x, z: l.z, kind: 'legion' as const, label: l.name })),
    ...aliveAllies.map((s) => ({ x: s.x, z: s.z, kind: 'ally' as const })),
    ...aliveEnemies.slice(0, 80).map((s) => ({
      x: s.x,
      z: s.z,
      kind: s.archetype === 'boss' || s.archetype === 'monster' ? ('boss' as const) : ('enemy' as const),
    })),
    ...sim.lootDrops.map((d) => ({ x: d.x, z: d.z, kind: 'loot' as const })),
  ];
}

export function buildHudSnapshot(sim: BreachLedgerSimulation): GameHudSnapshot {
  const aliveAllies = sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive);
  const totalAllies = sim.soldiers.filter((s) => s.team === sim.config.playerTeam).length;
  const aliveEnemies = sim.soldiers.filter((s) => s.team !== sim.config.playerTeam && s.state.isAlive);
  const totalEnemies = sim.soldiers.filter((s) => s.team !== sim.config.playerTeam).length;
  const boss = sim.soldiers.find((s) => s.archetype === 'boss' && s.state.isAlive);

  const frontCount = aliveAllies.filter((s) => s.role === FormationRole.Frontliner).length;
  const reachCount = aliveAllies.filter((s) => s.role === FormationRole.ReachSupport).length;
  const flankCount = aliveAllies.filter((s) => s.role === FormationRole.Flanker).length;

  const cqc: CqcTelemetrySnapshot = {
    squadId: sim.config.squadArchetype,
    aliveCount: aliveAllies.length,
    frontCount,
    reachCount,
    flankCount,
    frontHits: sim.frontHits,
    flankHits: sim.flankHits,
    rearHits: sim.rearHits,
    guardedHits: sim.guardedHits,
    flankWrapPressure01: sim.flankWrapPressure,
    pressureState: sim.pressureState,
  };

  const skills: SkillCooldownSnapshot[] = [
    {
      key: 'Q',
      name: 'Cleave',
      roleHint: '3-Hit Combo · +10 Fury',
      cooldownRemaining: sim.skillCd.cleave,
      cooldownMax: 0.42,
      cost: 0,
      canCast: sim.skillCd.cleave <= 0,
    },
    {
      key: 'E',
      name: 'Breach Slam',
      roleHint: 'Launch & Break · 25 Fury',
      cooldownRemaining: sim.skillCd.slam,
      cooldownMax: 4.2,
      cost: 25,
      canCast: sim.skillCd.slam <= 0 && sim.commanderFury >= 25,
    },
    {
      key: 'R',
      name: 'Banner Rally',
      roleHint: 'Heal & Morale · 20 Fury',
      cooldownRemaining: sim.skillCd.rally,
      cooldownMax: 7.5,
      cost: 20,
      canCast: sim.skillCd.rally <= 0 && sim.commanderFury >= 20,
    },
    {
      key: 'F',
      name: 'Siege Volley',
      roleHint: 'Trebuchet · 35 Fury',
      cooldownRemaining: sim.skillCd.volley,
      cooldownMax: 9.0,
      cost: 35,
      canCast: sim.skillCd.volley <= 0 && sim.commanderFury >= 35,
    },
    {
      key: 'Space',
      name: 'Dodge',
      roleHint: 'Roll · i-Frames',
      cooldownRemaining: sim.skillCd.dodge,
      cooldownMax: 1.35,
      cost: 0,
      canCast: sim.skillCd.dodge <= 0,
    },
  ];

  const anatPreview = [0, 1, 2, 3, 4, 5].map((z) => {
    const [start, end] = AnatomyCqcMap.zoneRange(z);
    let intact = 0;
    const total = end - start + 1;
    for (let i = start; i <= end; i++) {
      if (!sim.commander.state.detached[i]) intact++;
    }
    return intact / total;
  });

  const detachedCmd = Array.from(sim.commander.state.detached).filter((v) => v > 0).length;

  const legions = sim.level.camps.map((camp) => {
    const members = sim.soldiers.filter((s) => s.legionId === camp.id);
    const alive = members.filter((s) => s.state.isAlive).length;
    return {
      id: camp.id,
      name: camp.name,
      x: camp.x,
      z: camp.z,
      alive,
      total: members.length,
      defeated: members.length > 0 && alive === 0,
    };
  });
  const enemyGroups = sim.level.camps.filter((c) => c.groupKind !== 'monster_group');
  const legionsDefeated = legions.filter(
    (l) => enemyGroups.some((e) => e.id === l.id) && l.defeated,
  ).length;
  const squadRecharging = aliveAllies.filter((s) => s.behavior === 'recharge' || s.behavior === 'resting').length;
  const destructiblesRemaining = sim.level.props.filter((p) => !p.destroyed).length;

  const monsterGroupsDefeated = sim.level.camps
    .filter((c) => c.groupKind === 'monster_group')
    .filter((c) => {
      const members = sim.soldiers.filter((s) => s.legionId === c.id);
      return members.length > 0 && members.every((s) => !s.state.isAlive);
    }).length;
  const monsterGroupsTotal = sim.level.camps.filter((c) => c.groupKind === 'monster_group').length;
  const scatteredAlive = aliveEnemies.filter((s) => (s.legionId ?? '').startsWith('scattered_')).length;
  const scatteredTotal = sim.level.scatteredMonsters.length;
  const actSpec = getActSpec(sim.story.currentAct);
  const storyProg = sim.computeStoryProgress();
  const wpnDef = getWeaponDef(sim.catalog.equippedWeaponId);

  const objectiveText = sim.inStartingBase
    ? `${sim.level.startingBase.name} · FULL RECHARGE ACTIVE`
    : `${actSpec.title} · ${storyProg.progress}/${storyProg.target} · ${actSpec.subtitle}`;

  return {
    phase: sim.phase,
    wave: sim.story.currentAct,
    maxWaves: sim.maxWaves,
    riftTier: sim.config.riftTier,
    elapsedSeconds: sim.elapsedSeconds,
    commanderHp: Math.round(sim.commander.hp),
    commanderMaxHp: Math.round(sim.commander.maxHp),
    commanderGhostHp: Math.round(sim.commanderGhostHp),
    commanderFury: Math.round(sim.commanderFury),
    commanderMaxFury: sim.commanderMaxFury,
    commanderX: sim.commander.x,
    commanderZ: sim.commander.z,
    commanderYaw: sim.commander.yaw,
    commanderStrength: Math.round(sim.commander.strength),
    commanderRecharging: sim.commanderRecharging,
    commanderStaggered: sim.commander.stagger > 0,
    commanderDetachedParts: detachedCmd,
    commanderAnatomyPreview: anatPreview,
    commanderModifiers: AnatomyCqcMap.computeModifiers(sim.commander.state.detached),
    heroLevel: sim.heroLevel,
    heroXp: Math.round(sim.heroXp),
    heroXpNext: xpRequiredForLevel(sim.heroLevel),
    upgrades: { ...sim.upgrades },
    levelSeed: sim.level.seed,
    levelName: sim.level.name,
    biomeName: sim.level.theme.name,
    wallMaxX: sim.level.wallMaxX,
    gateZ: sim.level.gateZ,
    gateHalfOpening: sim.level.gateHalfOpening,
    destructiblesRemaining,
    destructiblesTotal: sim.level.props.length,
    gateHp: Math.round(sim.gateHp),
    gateMaxHp: sim.gateMaxHp,
    gateBreached: sim.gateBreached,
    bossHp: boss ? Math.round(boss.hp) : 0,
    bossMaxHp: boss ? Math.round(boss.maxHp) : 0,
    bossName: 'Rift Warden Malakor',
    bossActive: Boolean(boss),
    playerTeam: sim.config.playerTeam,
    activeFormation: sim.activeFormation,
    activeStance: sim.activeStance,
    squadMorale01: sim.squadMorale01,
    squadAlive: aliveAllies.length,
    squadMax: totalAllies,
    squadRecharging,
    enemyAlive: aliveEnemies.length,
    enemyMax: totalEnemies,
    kills: sim.kills,
    partsDetached: sim.partsDetached,
    scrap: Math.round(sim.scrap),
    score: sim.score,
    bestScore: Math.max(sim.config.bestScore, sim.score),
    objectiveText,
    legionsDefeated,
    legionsTotal: enemyGroups.length,
    legions,
    pubs: sim.level.pubs,
    activeZoneName: sim.inStartingBase
      ? `${sim.level.startingBase.name} (Full Recharge)`
      : sim.resolveDistrictName(sim.commander.x, sim.commander.z),
    ledgerCount: sim.ledger.count,
    ledgerHeadHash: sim.ledger.headHash,
    cqc,
    skills,
    nearbyLootCount: sim.lootDrops.length,
    inventoryCount: sim.collectedItems.length,
    lastEventText: sim.lastEventText,
    lowGoreMode: sim.config.lowGoreMode,
    drainedBatchLastFrame: sim.drainedLastFrame,
    pendingFeedbackCount: sim.feedback.count,
    minimapEntities: cachedMinimap(sim, () => buildMinimap(sim, legions, aliveAllies, aliveEnemies)),
    charge01: sim.charge01,
    isCharging: sim.isCharging,
    chargeDirX: sim.chargeDirX,
    chargeDirZ: sim.chargeDirZ,
    inStartingBase: sim.inStartingBase,
    startingBase: sim.level.startingBase,
    monsterGroupsDefeated,
    monsterGroupsTotal,
    scatteredAlive,
    scatteredTotal,
    restoreOrbsCount: sim.restoreOrbs.length,
    telegraphCount: sim.telegraphs.length,
    equippedWeaponId: sim.catalog.equippedWeaponId,
    equippedWeaponName: wpnDef.name,
    unlockedWeapons: [...sim.catalog.unlockedWeapons],
    ownedBonuses: [...sim.catalog.ownedBonuses],
    catalogUpgradeRanks: { ...sim.catalog.upgradeRanks },
    storyAct: sim.story.currentAct,
    storyTitle: actSpec.title,
    storySubtitle: actSpec.subtitle,
    storySpeaker: actSpec.speaker,
    storyDialogue: actSpec.dialogue,
    storyObjective: actSpec.objectiveLabel,
    storyProgress: storyProg.progress,
    storyTarget: storyProg.target,
    storyCompletedActs: [...sim.story.completedActs],
    storyCampaignComplete: sim.story.campaignComplete,
    showActBanner: sim.story.actBannerDismissed < sim.story.currentAct,
    lastRestoreText: sim.lastRestoreText,
  };
}
