// Headless fixed-step ARPG-Warband simulation for BreachLedger.
// Single-writer combat loop with:
//   - Camera-relative Hero movement & clean mouse/move aim separation + soft-target swing assist
//   - 3-Phase Axe Swing State Machine (windup -> active strike -> follow-through recovery) + 3-hit combo
//   - Strength-based Hit Momentum (shove, launch airborne, knockdown flat, bounce, get-up recovery)
//   - Instant Formation Gap-Closing on any unit death or reinforcement
//   - Smart AI Enemy Hordes (shield, pike, raider, swarmer, brute, stationary archer, stationary mortar, boss)
//   - Spatial awareness & obstacle avoidance around walls, pubs, and destructible props
//   - Procedural Level Generator integration & Destructible Siege Props with DestructionEvents
//   - Hero XP/Level + Hero & Troop Upgrade Systems

import { ImpactFeedbackBuffer } from './feedbackBuffer';
import { FormationRoleSolver } from './formationSolver';
import { buildHudSnapshot } from './hudSnapshot';
import { clamp } from './mathUtils';
import {
  applyUpgrade,
  buyBonus,
  buyCatalogUpgrade,
  buyOrEquipWeapon,
  computeGearBonuses,
  grantHeroXp,
  hasAspect,
  recomputeLiveStats,
} from './systems/economy';
import { reset, spawnAllLegions, spawnEnemyGroup, spawnExtraAllies, spawnWave } from './systems/spawning';
import {
  applyKnockbackPhysics,
  findSoftTarget,
  performCommanderConeAttack,
  performRadiusAttack,
  updateCommander,
} from './systems/commander';
import { updateBoss, updateSoldiers } from './systems/soldiers';
import {
  alertCamp,
  damageGate,
  damageProp,
  drainPendingHits,
  fireProjectile,
  updateProjectiles,
} from './systems/combat';
import {
  addCallout,
  computeStoryProgress,
  recallWoundedToPub,
  spawnRing,
  updateLootDrops,
  updateMatchState,
  updateRestoreOrbs,
  updateTelegraphs,
  updateVisuals,
} from './systems/world';

import { LedgerKernel } from './ledger';
import { createRng, Rng } from './rng';
import { SpatialGrid } from './spatialGrid';
import { generateLevel } from './levelGenerator';
import { CatalogSaveState, createDefaultCatalogState } from './catalog';
import { createDefaultStoryState, getActSpec, StoryProgressState } from './storyline';
import {
  CombatStance,
  CommanderClassId,
  DamageChannel,
  DestructiblePropState,
  DestructionEvent,
  EnemyArchetype,
  FlankPressureState,
  FloatingCallout,
  FormationRole,
  FormationShape,
  FormationSlotAssignment,
  GameHudSnapshot,
  GearSlot,
  GeneratedLevel,
  HitPacket,
  ImpactFeedbackEvent,
  LootItem,
  RestoreOrbState,
  ShardId,
  SoldierBehaviorState,
  SoldierState,
  SquadArchetypeId,
  SwingPhase,
  TeamId,
  TelegraphZoneState,
  UpgradeId,
  UpgradeState,
  WorldLootDrop,
} from './types';
import { createDefaultUpgradeState } from './upgrades';

export interface SimSoldier {
  state: SoldierState;
  team: TeamId;
  archetype: EnemyArchetype;
  role: FormationRole;
  x: number;
  y: number; // Airborne vertical elevation for launches!
  z: number;
  vx: number;
  vy: number;
  vz: number;
  knockVx: number;
  knockVz: number;
  knockdownTimer: number; // >0 lying flat on ground recovering
  yaw: number;
  hp: number;
  maxHp: number;
  strength: number;
  mass: number;
  poise: number;
  poiseMax: number;
  stagger: number;
  guardArcDeg: number;
  reach: number;
  damage: number;
  poiseDamage: number;
  siegeMult: number;
  channel: DamageChannel;
  attackCd: number;
  attackTimer: number;
  swingProgress: number; // 0..1 visual blend
  swingPhase: SwingPhase;
  swingTimer: number;
  swingDuration: number;
  swingStrikeDone: boolean;
  swingCombo: number; // 0, 1, 2
  hitFlash: number;
  walkPhase: number;
  koTimer: number; // 0 alive, >0 dying topple animation
  removed: boolean;
  bannerBearer: boolean;
  stationary: boolean;
  legionId?: string;
  homeX: number;
  homeZ: number;
  behavior: SoldierBehaviorState;
  rechargePubId?: string;
  // Aim & telegraph state (boss cleave, brute smash, archer aim glint)
  telegraphTimer: number;
  telegraphDuration: number;
  telegraphYaw: number;
  telegraphRadius: number;
  aimTargetX: number;
  aimTargetZ: number;
}

export interface ProjectileState {
  id: number;
  team: TeamId;
  kind: 'boulder' | 'bolt' | 'mortar';
  x: number;
  y: number;
  z: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  progress: number;
  duration: number;
  damage: number;
  strength: number;
  radius: number;
  active: boolean;
}

export interface CleaveVisual {
  id: number;
  x: number;
  z: number;
  yaw: number;
  radius: number;
  arcRad: number;
  color: string;
  age: number;
  duration: number;
}

export interface ShockRingVisual {
  id: number;
  x: number;
  z: number;
  maxRadius: number;
  color: string;
  age: number;
  duration: number;
}

export interface SimConfig {
  playerTeam: TeamId;
  commanderClass: CommanderClassId;
  squadArchetype: SquadArchetypeId;
  equippedAspects: string[];
  equippedGear: Partial<Record<GearSlot, LootItem>>;
  riftTier: number;
  lowGoreMode: boolean;
  bestScore: number;
  initialScrap?: number;
  initialHeroLevel?: number;
  initialHeroXp?: number;
  initialUpgrades?: UpgradeState;
  initialCatalog?: CatalogSaveState;
  initialStory?: StoryProgressState;
  levelSeed?: number;
}

export interface SimAudioCue {
  kind:
    | 'parry'
    | 'hit'
    | 'detach'
    | 'siege'
    | 'swing'
    | 'rally'
    | 'loot'
    | 'bossTelegraph'
    | 'victory'
    | 'defeat'
    | 'destroy'
    | 'upgrade';
  intensity?: number;
}

export interface SimInputState {
  moveX: number; // Camera-relative world XZ movement already projected by engine
  moveZ: number;
  aimX: number;
  aimZ: number;
  hasAim: boolean;
  wantCleave: boolean;
  wantSlam: boolean;
  wantRally: boolean;
  wantVolley: boolean;
  wantDodge: boolean;
  wantBraceHeld: boolean;
  // Right thumbstick directional charge-swing system
  chargeHeld?: boolean;
  chargeDirX?: number; // world XZ unit vector
  chargeDirZ?: number;
  chargeRelease?: boolean;
}

// Members are public so the system modules in ./systems can use them; treat
// anything not documented as public API as internal to the simulation.
export class BreachLedgerSimulation {
  public readonly ledger = new LedgerKernel();
  public readonly feedback = new ImpactFeedbackBuffer(512);
  public readonly drainedEvents: ImpactFeedbackEvent[] = [];
  public readonly destructionEvents: DestructionEvent[] = [];
  public readonly audioCues: SimAudioCue[] = [];
  public readonly callouts: FloatingCallout[] = [];
  public readonly cleaves: CleaveVisual[] = [];
  public readonly rings: ShockRingVisual[] = [];
  public readonly projectiles: ProjectileState[] = [];
  public readonly lootDrops: WorldLootDrop[] = [];
  public readonly restoreOrbs: RestoreOrbState[] = [];
  public readonly telegraphs: TelegraphZoneState[] = [];
  public readonly pendingHits: HitPacket[] = [];

  public level: GeneratedLevel;
  public phase: 'title' | 'playing' | 'paused' | 'victory' | 'defeat' = 'title';
  public tick = 0;
  public elapsedSeconds = 0;
  public hitstopTimer = 0;
  public trauma = 0;
  public wave = 1;
  public readonly maxWaves = 5;

  public config: SimConfig;
  public activeFormation: FormationShape = FormationShape.ShieldWall;
  public activeStance: CombatStance = CombatStance.Advance;
  public squadAnchorX = 0;
  public squadAnchorZ = 8;

  public commander!: SimSoldier;
  public commanderGhostHp = 500;
  public commanderFury = 60;
  public commanderMaxFury = 100;
  public dodgeTimer = 0;
  public dodgeDirX = 0;
  public dodgeDirZ = -1;
  public rallyBuffTimer = 0;

  // Charge-swing state (longer hold => stronger directional hit!)
  public charge01 = 0;
  public isCharging = false;
  public chargeDirX = 0;
  public chargeDirZ = -1;
  cmdSwingCharge = 0;

  // Starting base full recharge
  public inStartingBase = false;
  baseReviveTimer = 0;
  public lastRestoreText = '';

  // Pending attack parameters for Commander's active strike frame
  cmdSwingKind: 'cleave' | 'slam' = 'cleave';
  cmdSwingCombo = 0;

  // Hero & troop progression / 50-item catalog / 5-Act storyline
  public heroLevel = 1;
  public heroXp = 0;
  public upgrades: UpgradeState = createDefaultUpgradeState();
  public catalog: CatalogSaveState = createDefaultCatalogState();
  public story: StoryProgressState = createDefaultStoryState();
  public scrap = 0;

  public skillCd = {
    cleave: 0,
    slam: 0,
    rally: 0,
    volley: 0,
    dodge: 0,
  };

  public gateHp = 1850;
  public gateMaxHp = 1850;
  public gateBreached = false;
  public gateHitFlash = 0;

  public soldiers: SimSoldier[] = [];
  public squadSlots: FormationSlotAssignment[] = [];
  public squadMorale01 = 1.0;

  public kills = 0;
  public partsDetached = 0;
  public score = 0;
  public lootCounter = 1;
  public visualIdCounter = 1;
  public drainedLastFrame = 0;
  public lastEventText = 'Warband deployed. Breach the Outer Gate.';

  /** @internal read by hudSnapshot.ts */
  public frontHits = 0;
  /** @internal read by hudSnapshot.ts */
  public flankHits = 0;
  /** @internal read by hudSnapshot.ts */
  public rearHits = 0;
  /** @internal read by hudSnapshot.ts */
  public guardedHits = 0;
  /** @internal read by hudSnapshot.ts */
  public flankWrapPressure = 0;
  /** @internal read by hudSnapshot.ts */
  public pressureState: FlankPressureState = FlankPressureState.Clear;
  enemyVolleyCd = 11.5;
  /** @internal read by hudSnapshot.ts */
  public commanderRecharging = false;
  formationDirty = false;
  alertedCamps = new Set<string>();
  readonly shard: ShardId = { x: 0, y: 0, epoch: 1 };
  allySpawnSeq = 0;

  public collectedItems: LootItem[] = [];
  /** Every random draw in the simulation comes from here, seeded per match. */
  rng: Rng = createRng(1);
  /** Alive soldiers bucketed by position, rebuilt each step for neighbour checks. */
  readonly soldierGrid = new SpatialGrid<SimSoldier>(4);

  constructor(config: SimConfig) {
    this.config = { ...config };
    this.scrap = config.initialScrap ?? 0;
    this.heroLevel = config.initialHeroLevel ?? 1;
    this.heroXp = config.initialHeroXp ?? 0;
    this.upgrades = config.initialUpgrades ? { ...config.initialUpgrades } : createDefaultUpgradeState();
    this.catalog = config.initialCatalog
      ? {
          unlockedWeapons: [...config.initialCatalog.unlockedWeapons],
          equippedWeaponId: config.initialCatalog.equippedWeaponId,
          ownedBonuses: [...config.initialCatalog.ownedBonuses],
          upgradeRanks: { ...config.initialCatalog.upgradeRanks },
        }
      : createDefaultCatalogState();
    this.story = config.initialStory
      ? {
          currentAct: config.initialStory.currentAct,
          completedActs: [...config.initialStory.completedActs],
          actBannerDismissed: config.initialStory.actBannerDismissed,
          campaignComplete: config.initialStory.campaignComplete,
        }
      : createDefaultStoryState();
    this.level = generateLevel(config.levelSeed ?? 101, config.riftTier);
    this.reset(false);
  }

  public updateConfig(next: Partial<SimConfig>): void {
    this.config = { ...this.config, ...next };
    if (typeof next.initialScrap === 'number') this.scrap = next.initialScrap;
    if (typeof next.initialHeroLevel === 'number') this.heroLevel = next.initialHeroLevel;
    if (typeof next.initialHeroXp === 'number') this.heroXp = next.initialHeroXp;
    if (next.initialUpgrades) this.upgrades = { ...next.initialUpgrades };
    if (next.initialCatalog) {
      this.catalog = {
        unlockedWeapons: [...next.initialCatalog.unlockedWeapons],
        equippedWeaponId: next.initialCatalog.equippedWeaponId,
        ownedBonuses: [...next.initialCatalog.ownedBonuses],
        upgradeRanks: { ...next.initialCatalog.upgradeRanks },
      };
    }
    if (next.initialStory) {
      this.story = {
        currentAct: next.initialStory.currentAct,
        completedActs: [...next.initialStory.completedActs],
        actBannerDismissed: next.initialStory.actBannerDismissed,
        campaignComplete: next.initialStory.campaignComplete,
      };
    }
    if (typeof next.levelSeed === 'number' && next.levelSeed !== this.level.seed) {
      this.level = generateLevel(next.levelSeed, this.config.riftTier);
    }
  }

  public buyOrEquipWeapon(weaponId: string): { ok: boolean; reason?: string } {
    return buyOrEquipWeapon(this, weaponId);
  }

  public buyBonus(bonusId: string): { ok: boolean; reason?: string } {
    return buyBonus(this, bonusId);
  }

  public buyCatalogUpgrade(upgradeId: string): { ok: boolean; reason?: string } {
    return buyCatalogUpgrade(this, upgradeId);
  }

  public selectStoryAct(act: number): void {
    const clamped = Math.max(1, Math.min(5, act));
    this.story.currentAct = clamped;
    this.story.actBannerDismissed = 0;
    const spec = getActSpec(clamped);
    this.lastEventText = `${spec.title}: ${spec.objectiveLabel}`;
  }

  public dismissActBanner(): void {
    this.story.actBannerDismissed = this.story.currentAct;
  }

  public loadNewLevel(seed: number, startPlaying = true): GeneratedLevel {
    this.config.levelSeed = seed;
    this.level = generateLevel(seed, this.config.riftTier);
    this.reset(startPlaying);
    this.lastEventText = `Entered ${this.level.name} (${this.level.theme.name})!`;
    return this.level;
  }

  public applyUpgrade(id: UpgradeId): { ok: boolean; reason?: string } {
    return applyUpgrade(this, id);
  }

  recomputeLiveStats(triggerId?: UpgradeId): void {
    return recomputeLiveStats(this, triggerId);
  }

  grantHeroXp(amount: number, x: number, z: number): void {
    return grantHeroXp(this, amount, x, z);
  }

  public reset(startPlaying = false): void {
    return reset(this, startPlaying);
  }

  spawnExtraAllies(count: number): void {
    return spawnExtraAllies(this, count);
  }

  public startGame(): void {
    if (this.phase === 'title') {
      this.phase = 'playing';
      this.lastEventText = `${this.level.name}: Charge the vanguard!`;
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    } else if (this.phase === 'victory' || this.phase === 'defeat') {
      this.reset(true);
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  public setFormation(shape: FormationShape): void {
    this.activeFormation = shape;
    this.solvePlayerFormation();
    this.audioCues.push({ kind: 'rally', intensity: 0.45 });
    this.lastEventText = `Formation shifted to ${FormationShape[shape]}.`;
  }

  public setStance(stance: CombatStance): void {
    this.activeStance = stance;
    this.solvePlayerFormation();
    if (stance === CombatStance.Rally) {
      this.rallyBuffTimer = Math.max(this.rallyBuffTimer, 2.5);
    }
    this.lastEventText = `Stance ordered: ${CombatStance[stance]}.`;
  }

  public setSquadAnchor(x: number, z: number): void {
    this.squadAnchorX = clamp(x, -this.level.mapHalfW + 4, this.level.mapHalfW - 4);
    this.squadAnchorZ = clamp(z, this.level.mapMinZ + 4, this.level.mapMaxZ - 3);
    this.spawnRing(this.squadAnchorX, this.squadAnchorZ, 2.2, '#e0a751', 0.45);
  }

  public findNearestPub(x: number, z: number) {
    let best = this.level.pubs[0];
    let bestDist = Infinity;
    for (const p of this.level.pubs) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  /** @internal used by hudSnapshot.ts */
  public resolveDistrictName(x: number, z: number): string {
    for (const pub of this.level.pubs) {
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

  clampToLevel(x: number, z: number, prevZ: number, radius = 0.55): [number, number] {
    let cx = clamp(x, -this.level.mapHalfW + 2, this.level.mapHalfW - 2);
    let cz = clamp(z, this.level.mapMinZ + 2, this.level.mapMaxZ - 2);

    // Main curtain wall blocks [-wallMaxX..wallMaxX] at gateZ (open flanks beyond!)
    const inWallX = Math.abs(cx) < this.level.wallMaxX + 0.6;
    const inGateOpening = Math.abs(cx) < this.level.gateHalfOpening - 0.6;
    if (inWallX && (!inGateOpening || !this.gateBreached)) {
      if (Math.abs(cz - this.level.gateZ) < 2.0 + radius * 0.4) {
        cz = prevZ >= this.level.gateZ ? this.level.gateZ + 2.0 + radius * 0.4 : this.level.gateZ - 2.0 - radius * 0.4;
      }
    }

    // Spatial awareness around intact destructible props (gentle push-out so units don't walk through solid barrels/barricades)
    for (const p of this.level.props) {
      if (p.destroyed) continue;
      const minD = p.radius + radius;
      const dx = cx - p.x;
      const dz = cz - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.0001 && dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        cx = p.x + (dx / d) * minD;
        cz = p.z + (dz / d) * minD;
      }
    }

    // Spatial awareness around Pub cottages (behind hearth ring center at pub.z - 5.8)
    for (const pub of this.level.pubs) {
      const hx = pub.x;
      const hz = pub.z - 5.8;
      if (Math.abs(cx - hx) < 5.0 + radius && Math.abs(cz - hz) < 3.1 + radius) {
        const penX = 5.0 + radius - Math.abs(cx - hx);
        const penZ = 3.1 + radius - Math.abs(cz - hz);
        if (penZ < penX) {
          cz = cz >= hz ? hz + 3.1 + radius : hz - 3.1 - radius;
        } else {
          cx = cx >= hx ? hx + 5.0 + radius : hx - 5.0 - radius;
        }
      }
    }

    return [cx, cz];
  }

  public spawnAllLegions(): void {
    return spawnAllLegions(this);
  }

  public spawnWave(waveNum: number): void {
    return spawnWave(this, waveNum);
  }

  spawnEnemyGroup(
    team: TeamId,
    count: number,
    archetype: EnemyArchetype,
    cx: number,
    cz: number,
    scale: number,
    withBanner: boolean,
    legionId?: string,
  ): void {
    return spawnEnemyGroup(this, team, count, archetype, cx, cz, scale, withBanner, legionId);
  }

  public computeGearBonuses() {
    return computeGearBonuses(this);
  }

  hasAspect(id: string): boolean {
    return hasAspect(this, id);
  }

  public solvePlayerFormation(): void {
    const aliveAllies = this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive);
    const hasEnemyContact = this.soldiers.some((s) => s.team !== this.config.playerTeam && s.state.isAlive);
    FormationRoleSolver.solve(
      {
        formation: this.activeFormation,
        stance: this.activeStance,
        headcount: aliveAllies.length,
        spacingMeters: 1.8, // Slightly wider for 20% taller soldiers!
        rowDepthMeters: 1.95,
        morale01: this.squadMorale01,
        hasEnemyContact,
        enemyFrontWidthMeters: 10.0,
      },
      this.squadSlots,
    );
    for (let i = 0; i < aliveAllies.length; i++) {
      if (this.squadSlots[i]) {
        aliveAllies[i].role = this.squadSlots[i].role;
      }
    }
    this.formationDirty = false;
  }

  public step(rawDt: number, input: SimInputState): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.trauma = Math.max(0, this.trauma - dt * 2.1);
    this.updateVisuals(dt);

    if (this.phase === 'title') {
      this.elapsedSeconds += dt;
      for (const s of this.soldiers) {
        s.walkPhase += dt * 1.8;
      }
      this.commander.walkPhase += dt * 1.5;
      return;
    }

    if (this.phase !== 'playing') return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.tick++;
    this.elapsedSeconds += dt;
    this.gateHitFlash = Math.max(0, this.gateHitFlash - dt * 4.0);
    this.rallyBuffTimer = Math.max(0, this.rallyBuffTimer - dt);

    for (const p of this.level.props) {
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 6);
    }

    this.skillCd.cleave = Math.max(0, this.skillCd.cleave - dt);
    this.skillCd.slam = Math.max(0, this.skillCd.slam - dt);
    this.skillCd.rally = Math.max(0, this.skillCd.rally - dt);
    this.skillCd.volley = Math.max(0, this.skillCd.volley - dt);
    this.skillCd.dodge = Math.max(0, this.skillCd.dodge - dt);
    this.commanderFury = Math.min(this.commanderMaxFury, this.commanderFury + dt * 5.6);
    this.commanderGhostHp += (this.commander.hp - this.commanderGhostHp) * (1 - Math.exp(-3.8 * dt));

    // Step 1 & 2: Commander Input, 3-Phase Swing & Skills
    this.updateCommander(dt, input);

    // Step 3: Instant formation gap-closing whenever a unit dies or joins!
    if (this.formationDirty || this.tick % 18 === 0) {
      this.solvePlayerFormation();
    }

    // Step 4: Steering, Spatial Awareness, Physics Knockback & Smart AI
    this.updateSoldiers(dt, input.wantBraceHeld);

    // Step 5: Projectiles (Boulder / Mortar / Flaming Bolts / Archer Bolts)
    this.updateProjectiles(dt);

    // Occasional distant enemy siege volley before gate breach
    this.enemyVolleyCd -= dt;
    if (this.enemyVolleyCd <= 0 && !this.gateBreached) {
      this.enemyVolleyCd = 12.0;
      this.fireProjectile(
        this.config.playerTeam === TeamId.IronDawn ? TeamId.AbyssalCrown : TeamId.IronDawn,
        'mortar',
        0,
        -24,
        this.commander.x + Math.sin(this.tick) * 3.0,
        this.commander.z + Math.cos(this.tick) * 2.5,
        1.55,
        24,
        24,
        3.2,
      );
      this.audioCues.push({ kind: 'siege', intensity: 0.4 });
    }

    // Step 6: Single-Writer HitPacket Drain (combat + strength knockback/launch/knockdown)
    this.drainPendingHits();

    this.drainedEvents.length = 0;
    this.drainedLastFrame = this.feedback.drainBatch(64, this.drainedEvents);

    this.updateLootDrops(dt);
    this.updateRestoreOrbs(dt);
    this.updateTelegraphs(dt);
    this.updateMatchState();
  }

  applyKnockbackPhysics(u: SimSoldier, dt: number): boolean {
    return applyKnockbackPhysics(this, u, dt);
  }

  findSoftTarget(cmd: SimSoldier, range: number): SimSoldier | null {
    return findSoftTarget(this, cmd, range);
  }

  updateCommander(dt: number, input: SimInputState): void {
    return updateCommander(this, dt, input);
  }

  damageProp(prop: DestructiblePropState, amount: number, hitX: number, hitZ: number): void {
    return damageProp(this, prop, amount, hitX, hitZ);
  }

  performCommanderConeAttack(
    range: number,
    arcDeg: number,
    damage: number,
    channel: DamageChannel,
    poiseDamage: number,
    armorPen: number,
    color: string,
    attackStrength: number,
    isFinisher: boolean,
  ): void {
    return performCommanderConeAttack(this, range, arcDeg, damage, channel, poiseDamage, armorPen, color, attackStrength, isFinisher);
  }

  performRadiusAttack(
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    channel: DamageChannel,
    _poise: number,
    armorPen: number,
    attackStrength: number,
    launchUp: boolean,
  ): void {
    return performRadiusAttack(this, cx, cz, radius, damage, channel, _poise, armorPen, attackStrength, launchUp);
  }

  alertCamp(legionId?: string): void {
    return alertCamp(this, legionId);
  }

  damageGate(amount: number, hitX: number, hitZ: number): void {
    return damageGate(this, amount, hitX, hitZ);
  }

  updateSoldiers(dt: number, braceHeld: boolean): void {
    return updateSoldiers(this, dt, braceHeld);
  }

  updateBoss(boss: SimSoldier, dt: number): void {
    return updateBoss(this, boss, dt);
  }

  drainPendingHits(): void {
    return drainPendingHits(this);
  }

  fireProjectile(
    team: TeamId,
    kind: 'boulder' | 'bolt' | 'mortar',
    startX: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    duration: number,
    damage: number,
    strength: number,
    radius: number,
  ): void {
    return fireProjectile(this, team, kind, startX, startZ, targetX, targetZ, duration, damage, strength, radius);
  }

  updateProjectiles(dt: number): void {
    return updateProjectiles(this, dt);
  }

  updateLootDrops(dt: number): void {
    return updateLootDrops(this, dt);
  }

  updateVisuals(dt: number): void {
    return updateVisuals(this, dt);
  }

  updateRestoreOrbs(dt: number): void {
    return updateRestoreOrbs(this, dt);
  }

  updateTelegraphs(dt: number): void {
    return updateTelegraphs(this, dt);
  }

  /** @internal used by hudSnapshot.ts */
  public computeStoryProgress(): { progress: number; target: number } {
    return computeStoryProgress(this);
  }

  updateMatchState(): void {
    return updateMatchState(this);
  }

  public recallWoundedToPub(): void {
    return recallWoundedToPub(this);
  }

  spawnRing(x: number, z: number, maxRadius: number, color: string, duration: number): void {
    return spawnRing(this, x, z, maxRadius, color, duration);
  }

  addCallout(x: number, y: number, z: number, text: string, color: string): void {
    return addCallout(this, x, y, z, text, color);
  }

  /** Built in hudSnapshot.ts; the minimap part refreshes twice a second. */
  public getHudSnapshot(): GameHudSnapshot {
    return buildHudSnapshot(this);
  }
}
