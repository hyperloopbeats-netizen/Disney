// Match reset and spawning of the squad, legions and enemy groups.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { computeCatalogStats } from '../catalog';
import { getCommanderClass, getSquadArchetype } from '../content';
import { generateLevel } from '../levelGenerator';
import { createRng, matchSeed } from '../rng';
import { CombatStance, DamageChannel, EnemyArchetype, FlankPressureState, FormationRole, LedgerEventType, SquadArchetypeId, TeamId, createSoldierState } from '../types';
import { computeUpgradeBonuses } from '../upgrades';
import type { BreachLedgerSimulation } from '../simulation';

export function reset(sim: BreachLedgerSimulation, startPlaying = false): void {
  sim.level = generateLevel(sim.level.seed, sim.config.riftTier);
  sim.rng = createRng(matchSeed(sim.level.seed, sim.config.riftTier));
  sim.tick = 0;
  sim.elapsedSeconds = 0;
  sim.hitstopTimer = 0;
  sim.trauma = 0;
  sim.wave = 1;
  sim.kills = 0;
  sim.partsDetached = 0;
  sim.score = 0;
  sim.frontHits = 0;
  sim.flankHits = 0;
  sim.rearHits = 0;
  sim.guardedHits = 0;
  sim.flankWrapPressure = 0;
  sim.pressureState = FlankPressureState.Clear;
  sim.drainedLastFrame = 0;
  sim.rallyBuffTimer = 0;
  sim.dodgeTimer = 0;
  sim.enemyVolleyCd = 11.5;
  sim.formationDirty = false;
  sim.alertedCamps.clear();
  sim.collectedItems = [];
  sim.allySpawnSeq = 0;

  sim.skillCd = { cleave: 0, slam: 0, rally: 0, volley: 0, dodge: 0 };

  sim.feedback.clear();
  sim.drainedEvents.length = 0;
  sim.destructionEvents.length = 0;
  sim.audioCues.length = 0;
  sim.callouts.length = 0;
  sim.cleaves.length = 0;
  sim.rings.length = 0;
  sim.projectiles.length = 0;
  sim.lootDrops.length = 0;
  sim.restoreOrbs.length = 0;
  sim.telegraphs.length = 0;
  sim.pendingHits.length = 0;
  sim.soldiers = [];
  sim.charge01 = 0;
  sim.isCharging = false;
  sim.baseReviveTimer = 0;
  sim.lastRestoreText = '';

  sim.ledger.reset();
  sim.ledger.append(
    sim.shard,
    0,
    LedgerEventType.CheckpointSaved,
    JSON.stringify({
      class: sim.config.commanderClass,
      squad: sim.config.squadArchetype,
      team: sim.config.playerTeam,
      rift: sim.config.riftTier,
      seed: sim.level.seed,
    }),
  );

  const cls = getCommanderClass(sim.config.commanderClass);
  const sqSpec = getSquadArchetype(sim.config.squadArchetype);
  const gearBonus = sim.computeGearBonuses();
  const upg = computeUpgradeBonuses(sim.upgrades, sim.heroLevel);
  const cat = computeCatalogStats(sim.catalog, sim.heroLevel);
  const riftScale = 1 + (sim.config.riftTier - 1) * 0.18;

  sim.activeFormation = sqSpec.preferredFormation;
  sim.activeStance = CombatStance.Advance;
  // 3x tougher gate for longer, deeper siege fights!
  sim.gateMaxHp = Math.round(1850 * riftScale);
  sim.gateHp = sim.gateMaxHp;
  sim.gateBreached = false;
  sim.gateHitFlash = 0;

  // Commander spawns ahead of the Starting Base Sanctum facing North (-Z)
  const cmdMaxHp = Math.round(
    cls.baseHp * (1 + gearBonus.squadHpPct * 0.005) + upg.heroMaxHpBonus + cat.heroMaxHpFlat,
  );
  sim.commander = {
    state: createSoldierState('cmd_player', cls.id, sim.shard, 180),
    team: sim.config.playerTeam,
    archetype: 'shield',
    role: FormationRole.Frontliner,
    x: 0,
    y: 0,
    z: 9.6,
    vx: 0,
    vy: 0,
    vz: 0,
    knockVx: 0,
    knockVz: 0,
    knockdownTimer: 0,
    yaw: Math.PI,
    hp: cmdMaxHp,
    maxHp: cmdMaxHp,
    strength: 54 + upg.heroStrengthBonus + cat.heroStrengthBonus,
    mass: 1.5,
    poise: 0,
    poiseMax: 165 + upg.heroPoiseBonus + cat.heroPoiseBonus,
    stagger: 0,
    guardArcDeg: cls.guardArcDeg + gearBonus.guardArcDeg + upg.heroGuardArcBonus + cat.heroGuardArcBonus,
    reach: cls.cleaveRange + gearBonus.reachMeters + cat.weapon.reachBonus + 0.85,
    damage: cls.cleaveDamage * (1 + gearBonus.damagePct / 100) * upg.heroDmgMult * cat.heroDmgMult,
    poiseDamage: cls.weaponSpec.poiseDamage * (1 + gearBonus.poiseBreakPct / 100) * cat.sunderMult,
    siegeMult: (cls.primaryChannel === DamageChannel.Siege ? 1.8 : 1.25) * (1 + gearBonus.siegeMultPct / 100),
    channel: cat.weapon.channel,
    attackCd: 0,
    attackTimer: 0,
    swingProgress: 0,
    swingPhase: 'none',
    swingTimer: 0,
    swingDuration: 0.34,
    swingStrikeDone: false,
    swingCombo: 0,
    hitFlash: 0,
    walkPhase: 0,
    koTimer: 0,
    removed: false,
    bannerBearer: true,
    stationary: false,
    homeX: 0,
    homeZ: 8.6,
    behavior: 'form',
    telegraphTimer: 0,
    telegraphDuration: 0,
    telegraphYaw: Math.PI,
    telegraphRadius: 0,
    aimTargetX: 0,
    aimTargetZ: -6,
  };
  sim.commanderRecharging = false;
  sim.commanderGhostHp = cmdMaxHp;
  sim.commanderMaxFury = cls.baseFury;
  sim.commanderFury = Math.round(cls.baseFury * 0.72);

  sim.squadAnchorX = -1.2;
  sim.squadAnchorZ = 11.4;
  sim.squadMorale01 = 1.0;

  // Spawn player warband (base headcount + reinforce upgrades!)
  const totalAllies = sqSpec.headcount + upg.troopExtraHeadcount;
  sim.spawnExtraAllies(totalAllies);

  sim.solvePlayerFormation();
  let allyIdx = 0;
  for (const s of sim.soldiers) {
    if (s.team !== sim.config.playerTeam) continue;
    const slot = sim.squadSlots[allyIdx++];
    if (slot) {
      s.x = sim.squadAnchorX - slot.localOffset.x;
      s.z = sim.squadAnchorZ - slot.localOffset.z;
    }
  }

  // Populate all procedurally generated enemy legions
  sim.spawnAllLegions();
  sim.phase = startPlaying ? 'playing' : 'title';
  sim.lastEventText = startPlaying
    ? `${sim.level.name}: Smash enemies, shatter barricades & clear all Legions!`
    : 'Warband arrayed before the citadel.';
}

export function spawnExtraAllies(sim: BreachLedgerSimulation, count: number): void {
  const sqSpec = getSquadArchetype(sim.config.squadArchetype);
  const gearBonus = sim.computeGearBonuses();
  const upg = computeUpgradeBonuses(sim.upgrades, sim.heroLevel);
  const playerHpScale = (1 + gearBonus.squadHpPct / 100) * upg.troopHpMult;
  const playerDmgScale = (1 + gearBonus.damagePct / 100) * upg.troopDmgMult;

  const visualRole: EnemyArchetype =
    sqSpec.id === SquadArchetypeId.PikeRetinue || sqSpec.id === SquadArchetypeId.BallistaBattery
      ? 'pike'
      : sqSpec.id === SquadArchetypeId.ShockRaiders
        ? 'raider'
        : sqSpec.id === SquadArchetypeId.BatteringRam || sqSpec.id === SquadArchetypeId.SapperBreachers
          ? 'siege'
          : 'shield';

  for (let i = 0; i < count; i++) {
    const idx = sim.allySpawnSeq++;
    const hp = Math.round(sqSpec.partHp * 1.45 * playerHpScale);
    sim.soldiers.push({
      state: createSoldierState(`ally_${idx}`, sqSpec.id, sim.shard, sqSpec.partHp * playerHpScale),
      team: sim.config.playerTeam,
      archetype: visualRole,
      role: FormationRole.Frontliner,
      x: sim.squadAnchorX + ((idx % 5) - 2) * 1.5,
      y: 0,
      z: sim.squadAnchorZ + Math.floor(idx / 5) * 1.4,
      vx: 0,
      vy: 0,
      vz: 0,
      knockVx: 0,
      knockVz: 0,
      knockdownTimer: 0,
      yaw: Math.PI,
      hp,
      maxHp: hp,
      strength: (visualRole === 'siege' ? 32 : 24) + upg.troopStrengthBonus,
      mass: visualRole === 'siege' ? 1.2 : 1.0,
      poise: 0,
      poiseMax: 115,
      stagger: 0,
      guardArcDeg: sqSpec.guardArcDeg + gearBonus.guardArcDeg * 0.6 + upg.troopGuardArcBonus,
      reach: sqSpec.reachMeters + gearBonus.reachMeters * 0.5 + 0.35,
      damage: sqSpec.damage * playerDmgScale,
      poiseDamage: sqSpec.poiseDamage * (1 + gearBonus.poiseBreakPct / 100),
      siegeMult: sqSpec.siegeMult * (1 + gearBonus.siegeMultPct / 100),
      channel: sqSpec.channel,
      attackCd: 0.35 + (idx % 5) * 0.12,
      attackTimer: 0,
      swingProgress: 0,
      swingPhase: 'none',
      swingTimer: 0,
      swingDuration: 0.36,
      swingStrikeDone: false,
      swingCombo: 0,
      hitFlash: 0,
      walkPhase: idx * 0.7,
      koTimer: 0,
      removed: false,
      bannerBearer: idx === 0,
      stationary: false,
      homeX: sim.squadAnchorX,
      homeZ: sim.squadAnchorZ,
      behavior: 'form',
      telegraphTimer: 0,
      telegraphDuration: 0,
      telegraphYaw: Math.PI,
      telegraphRadius: 0,
      aimTargetX: 0,
      aimTargetZ: 0,
    });
  }
  sim.formationDirty = true;
}

export function spawnAllLegions(sim: BreachLedgerSimulation): void {
  const enemyTeam = sim.config.playerTeam === TeamId.IronDawn ? TeamId.AbyssalCrown : TeamId.IronDawn;
  const baseScale = 1 + (sim.config.riftTier - 1) * 0.18;

  for (let cIdx = 0; cIdx < sim.level.camps.length; cIdx++) {
    const camp = sim.level.camps[cIdx];
    const scale = baseScale * (1 + cIdx * 0.05);
    if (camp.shields > 0) sim.spawnEnemyGroup(enemyTeam, camp.shields, 'shield', camp.x, camp.z, scale, true, camp.id);
    if (camp.pikes > 0) sim.spawnEnemyGroup(enemyTeam, camp.pikes, 'pike', camp.x, camp.z - 3.2, scale, false, camp.id);
    if (camp.raiders > 0) sim.spawnEnemyGroup(enemyTeam, camp.raiders, 'raider', camp.x - 4.2, camp.z + 2.0, scale, false, camp.id);
    if (camp.swarmers > 0) sim.spawnEnemyGroup(enemyTeam, camp.swarmers, 'swarmer', camp.x + 5.2, camp.z + 1.8, scale, false, camp.id);
    if (camp.brutes > 0) sim.spawnEnemyGroup(enemyTeam, camp.brutes, 'brute', camp.x, camp.z + 2.6, scale, false, camp.id);
    if (camp.archers > 0) sim.spawnEnemyGroup(enemyTeam, camp.archers, 'archer', camp.x - 6.8, camp.z - 4.6, scale, false, camp.id);
    if (camp.mortars > 0) sim.spawnEnemyGroup(enemyTeam, camp.mortars, 'mortar', camp.x + 6.5, camp.z - 6.0, scale, false, camp.id);

    if (camp.monsters && camp.monsters > 0) {
      sim.spawnEnemyGroup(enemyTeam, camp.monsters, 'monster', camp.x, camp.z - 1.2, scale, true, camp.id);
    }
    if (camp.hasBoss) {
      const bossHp = Math.round(4200 * scale);
      sim.soldiers.push({
        state: createSoldierState('boss_warden', 'rift_warden', sim.shard, 480 * scale),
        team: enemyTeam,
        archetype: 'boss',
        role: FormationRole.Frontliner,
        x: camp.x,
        y: 0,
        z: camp.z - 5.0,
        vx: 0,
        vy: 0,
        vz: 0,
        knockVx: 0,
        knockVz: 0,
        knockdownTimer: 0,
        yaw: 0,
        hp: bossHp,
        maxHp: bossHp,
        strength: 108,
        mass: 4.0,
        poise: 0,
        poiseMax: 360,
        stagger: 0,
        guardArcDeg: 145,
        reach: 5.8,
        damage: 52 * scale,
        poiseDamage: 48,
        siegeMult: 1.8,
        channel: DamageChannel.Blunt,
        attackCd: 1.8,
        attackTimer: 0,
        swingProgress: 0,
        swingPhase: 'none',
        swingTimer: 0,
        swingDuration: 0.48,
        swingStrikeDone: false,
        swingCombo: 0,
        hitFlash: 0,
        walkPhase: 0,
        koTimer: 0,
        removed: false,
        bannerBearer: true,
        stationary: false,
        legionId: camp.id,
        homeX: camp.x,
        homeZ: camp.z - 5.0,
        behavior: 'form',
        telegraphTimer: 0,
        telegraphDuration: 0.9,
        telegraphYaw: 0,
        telegraphRadius: 6.4,
        aimTargetX: 0,
        aimTargetZ: 0,
      });
    }
  }

  // Spawn all 100 scattered roaming monsters across the open map!
  for (let i = 0; i < sim.level.scatteredMonsters.length; i++) {
    const sm = sim.level.scatteredMonsters[i];
    const arch: EnemyArchetype =
      sm.variant === 'brute' ? 'brute' : sm.variant === 'stalker' ? 'raider' : 'swarmer';
    sim.spawnEnemyGroup(enemyTeam, 1, arch, sm.x, sm.z, baseScale * 1.15, false, `scattered_${sm.id}`);
  }
  sim.wave = 1;
}

export function spawnWave(sim: BreachLedgerSimulation, waveNum: number): void {
  sim.wave = waveNum;
}

export function spawnEnemyGroup(
  sim: BreachLedgerSimulation,
  team: TeamId,
  count: number,
  archetype: EnemyArchetype,
  cx: number,
  cz: number,
  scale: number,
  withBanner: boolean,
  legionId?: string,
): void {
  const isStationary = archetype === 'archer' || archetype === 'mortar';
  // 3x longer fight HP pools + towering monster behemoths!
  const baseHp =
    archetype === 'monster'
      ? 1150
      : archetype === 'brute'
        ? 640
        : archetype === 'shield'
          ? 310
          : archetype === 'mortar'
            ? 360
            : archetype === 'pike'
              ? 250
              : archetype === 'archer'
                ? 195
                : archetype === 'swarmer'
                  ? 145
                  : 235;
  const baseDmg =
    archetype === 'monster'
      ? 44
      : archetype === 'brute'
        ? 30
        : archetype === 'mortar'
          ? 38
          : archetype === 'raider'
            ? 19
            : archetype === 'archer'
              ? 17
              : archetype === 'pike'
                ? 16
                : archetype === 'swarmer'
                  ? 12
                  : 14;
  const strength =
    archetype === 'monster'
      ? 84
      : archetype === 'brute'
        ? 56
        : archetype === 'shield'
          ? 26
          : archetype === 'pike'
            ? 24
            : archetype === 'raider'
              ? 22
              : archetype === 'swarmer'
                ? 13
                : 16;
  const mass =
    archetype === 'monster'
      ? 3.1
      : archetype === 'brute'
        ? 1.95
        : archetype === 'mortar'
          ? 2.4
          : archetype === 'swarmer'
            ? 0.65
            : 1.0;

  const cols = Math.min(count, archetype === 'archer' ? 4 : 6);
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = (col - (cols - 1) * 0.5) * (archetype === 'brute' ? 2.8 : 2.15);
    const oz = -row * 2.2;
    const hp = Math.round(baseHp * scale);
    sim.soldiers.push({
      state: createSoldierState(
        `enemy_${sim.tick}_${sim.soldiers.length}_${i}`,
        `tmpl_${archetype}`,
        sim.shard,
        Math.round(Math.max(40, baseHp * 0.55) * scale),
      ),
      team,
      archetype,
      role:
        archetype === 'raider' || archetype === 'swarmer'
          ? FormationRole.Flanker
          : archetype === 'pike' || archetype === 'archer' || archetype === 'mortar'
            ? FormationRole.ReachSupport
            : FormationRole.Frontliner,
      x: cx + ox,
      y: 0,
      z: cz + oz,
      vx: 0,
      vy: 0,
      vz: 0,
      knockVx: 0,
      knockVz: 0,
      knockdownTimer: 0,
      yaw: 0,
      hp,
      maxHp: hp,
      strength,
      mass,
      poise: 0,
      poiseMax: archetype === 'brute' ? 160 : archetype === 'shield' ? 115 : 80,
      stagger: 0,
      guardArcDeg: archetype === 'shield' ? 145 : archetype === 'brute' ? 110 : archetype === 'pike' ? 115 : 80,
      reach:
        archetype === 'mortar'
          ? 28
          : archetype === 'archer'
            ? 22
            : archetype === 'pike'
              ? 3.7
              : archetype === 'brute'
                ? 3.1
                : 2.35,
      damage: baseDmg * scale,
      poiseDamage: archetype === 'brute' ? 36 : archetype === 'shield' ? 14 : 15,
      siegeMult: archetype === 'mortar' ? 1.5 : 0.85,
      channel:
        archetype === 'pike' || archetype === 'archer'
          ? DamageChannel.Pierce
          : archetype === 'raider' || archetype === 'swarmer'
            ? DamageChannel.Slash
            : archetype === 'mortar'
              ? DamageChannel.Siege
              : DamageChannel.Blunt,
      attackCd: 0.7 + (i % 5) * 0.25,
      attackTimer: 0,
      swingProgress: 0,
      swingPhase: 'none',
      swingTimer: 0,
      swingDuration: archetype === 'brute' ? 0.56 : 0.36,
      swingStrikeDone: false,
      swingCombo: 0,
      hitFlash: 0,
      walkPhase: i * 0.5,
      koTimer: 0,
      removed: false,
      bannerBearer: withBanner && i === 0,
      stationary: isStationary,
      legionId,
      homeX: cx + ox,
      homeZ: cz + oz,
      behavior: isStationary ? 'stationary' : 'form',
      telegraphTimer: 0,
      telegraphDuration: archetype === 'brute' ? 0.55 : archetype === 'archer' ? 0.45 : 0,
      telegraphYaw: 0,
      telegraphRadius: archetype === 'brute' ? 3.8 : 0,
      aimTargetX: cx + ox,
      aimTargetZ: cz + oz + 10,
    });
  }
}
