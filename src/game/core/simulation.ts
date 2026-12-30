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

import { AnatomyCqcMap } from './anatomy';
import {
  generateDeterministicLoot,
  getAspectById,
  getCommanderClass,
  getSquadArchetype,
  RARITY_COLOR,
} from './content';
import { CqcDamageSolver } from './cqcSolver';
import { ImpactFeedbackBuffer } from './feedbackBuffer';
import { FormationRoleSolver } from './formationSolver';
import { LedgerKernel } from './ledger';
import { generateLevel } from './levelGenerator';
import {
  CATALOG_BONUSES,
  CATALOG_UPGRADES,
  CATALOG_WEAPONS,
  CatalogSaveState,
  computeCatalogStats,
  createDefaultCatalogState,
  getCatalogUpgradeCost,
  getWeaponDef,
} from './catalog';
import {
  createDefaultStoryState,
  getActSpec,
  StoryProgressState,
} from './storyline';
import {
  CombatStance,
  CommanderClassId,
  CqcTelemetrySnapshot,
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
  GuardSector,
  HitPacket,
  HitZone,
  ImpactFeedbackEvent,
  LedgerEventType,
  LootItem,
  LootRarity,
  RestoreOrbKind,
  RestoreOrbState,
  ShardId,
  SkillCooldownSnapshot,
  SoldierBehaviorState,
  SoldierState,
  SquadArchetypeId,
  SwingPhase,
  TeamId,
  TelegraphZoneState,
  UpgradeId,
  UpgradeState,
  WorldLootDrop,
  createSoldierState,
} from './types';
import {
  computeUpgradeBonuses,
  createDefaultUpgradeState,
  purchaseUpgrade,
  xpRequiredForLevel,
} from './upgrades';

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

const GRAVITY = 26;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(rad: number): number {
  while (rad > Math.PI) rad -= Math.PI * 2;
  while (rad < -Math.PI) rad += Math.PI * 2;
  return rad;
}

function lerpAngle(current: number, target: number, t: number): number {
  return current + normalizeAngle(target - current) * Math.min(1, t);
}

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
  private cmdSwingCharge = 0;

  // Starting base full recharge
  public inStartingBase = false;
  private baseReviveTimer = 0;
  public lastRestoreText = '';

  // Pending attack parameters for Commander's active strike frame
  private cmdSwingKind: 'cleave' | 'slam' = 'cleave';
  private cmdSwingCombo = 0;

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

  private frontHits = 0;
  private flankHits = 0;
  private rearHits = 0;
  private guardedHits = 0;
  private flankWrapPressure = 0;
  private pressureState: FlankPressureState = FlankPressureState.Clear;
  private enemyVolleyCd = 11.5;
  private commanderRecharging = false;
  private formationDirty = false;
  private alertedCamps = new Set<string>();
  private readonly shard: ShardId = { x: 0, y: 0, epoch: 1 };
  private allySpawnSeq = 0;

  public collectedItems: LootItem[] = [];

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
    const def = CATALOG_WEAPONS.find((w) => w.id === weaponId);
    if (!def) return { ok: false, reason: 'Weapon not found.' };
    if (this.catalog.unlockedWeapons.includes(weaponId)) {
      this.catalog.equippedWeaponId = weaponId;
      this.recomputeLiveStats();
      this.addCallout(this.commander.x, 3.0, this.commander.z, `EQUIPPED ${def.name.toUpperCase()}`, def.bladeHex);
      this.audioCues.push({ kind: 'upgrade', intensity: 0.7 });
      return { ok: true };
    }
    if (this.scrap < def.cost) return { ok: false, reason: `Need ${def.cost} Scrap.` };
    this.scrap -= def.cost;
    this.catalog.unlockedWeapons.push(weaponId);
    this.catalog.equippedWeaponId = weaponId;
    this.recomputeLiveStats();
    this.addCallout(this.commander.x, 3.2, this.commander.z, `FORGED ${def.name.toUpperCase()}!`, '#fde047');
    this.audioCues.push({ kind: 'upgrade', intensity: 1.0 });
    this.lastEventText = `Forged & equipped ${def.name}!`;
    return { ok: true };
  }

  public buyBonus(bonusId: string): { ok: boolean; reason?: string } {
    const def = CATALOG_BONUSES.find((b) => b.id === bonusId);
    if (!def) return { ok: false, reason: 'Bonus not found.' };
    if (this.catalog.ownedBonuses.includes(bonusId)) return { ok: false, reason: 'Already owned.' };
    if (this.scrap < def.cost) return { ok: false, reason: `Need ${def.cost} Scrap.` };
    this.scrap -= def.cost;
    this.catalog.ownedBonuses.push(bonusId);
    if (def.stats.troopReinforceFlat) {
      this.spawnExtraAllies(def.stats.troopReinforceFlat);
      this.solvePlayerFormation();
    }
    this.recomputeLiveStats();
    this.addCallout(this.commander.x, 3.1, this.commander.z, `+ ${def.name.toUpperCase()}`, '#38bdf8');
    this.audioCues.push({ kind: 'upgrade', intensity: 0.9 });
    this.lastEventText = `Bonus activated: ${def.name}.`;
    return { ok: true };
  }

  public buyCatalogUpgrade(upgradeId: string): { ok: boolean; reason?: string } {
    const def = CATALOG_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'Upgrade not found.' };
    const rank = this.catalog.upgradeRanks[upgradeId] ?? 0;
    if (rank >= def.maxRank) return { ok: false, reason: 'Already at max rank.' };
    const cost = getCatalogUpgradeCost(def, rank);
    if (this.scrap < cost) return { ok: false, reason: `Need ${cost} Scrap.` };
    this.scrap -= cost;
    this.catalog.upgradeRanks[upgradeId] = rank + 1;
    if (def.statsPerRank.troopReinforce) {
      this.spawnExtraAllies(def.statsPerRank.troopReinforce);
      this.solvePlayerFormation();
    }
    this.recomputeLiveStats();
    if (def.statsPerRank.heroHpFlat) {
      this.commander.hp = Math.min(this.commander.maxHp, this.commander.hp + def.statsPerRank.heroHpFlat);
    }
    this.addCallout(this.commander.x, 3.0, this.commander.z, `${def.name.toUpperCase()} R${rank + 1}`, '#fde047');
    this.audioCues.push({ kind: 'upgrade', intensity: 0.9 });
    return { ok: true };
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
    const res = purchaseUpgrade(this.upgrades, this.scrap, id);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.upgrades = res.nextState;
    this.scrap = res.nextScrap;
    this.audioCues.push({ kind: 'upgrade', intensity: 0.9 });

    // Apply immediately to live Commander & Squad!
    this.recomputeLiveStats(id);

    if (id === 'troop_reinforce') {
      this.spawnExtraAllies(2);
      this.solvePlayerFormation();
      this.addCallout(this.commander.x, 3.0, this.commander.z, '+2 REINFORCEMENTS', '#86efac');
    } else if (id === 'hero_vitality') {
      this.commander.hp = Math.min(this.commander.maxHp, this.commander.hp + 135);
      this.addCallout(this.commander.x, 3.0, this.commander.z, '+95 MAX HP', '#86efac');
    } else {
      this.addCallout(this.commander.x, 3.0, this.commander.z, 'UPGRADED!', '#fde047');
    }
    this.lastEventText = `Upgrade acquired: ${id.replace('_', ' ').toUpperCase()}.`;
    return { ok: true };
  }

  private recomputeLiveStats(triggerId?: UpgradeId): void {
    const cls = getCommanderClass(this.config.commanderClass);
    const sqSpec = getSquadArchetype(this.config.squadArchetype);
    const gearBonus = this.computeGearBonuses();
    const upg = computeUpgradeBonuses(this.upgrades, this.heroLevel);
    const cat = computeCatalogStats(this.catalog, this.heroLevel);

    const prevCmdMax = this.commander.maxHp;
    const nextCmdMax = Math.round(
      cls.baseHp * (1 + gearBonus.squadHpPct * 0.005) + upg.heroMaxHpBonus + cat.heroMaxHpFlat,
    );
    this.commander.maxHp = nextCmdMax;
    if (nextCmdMax > prevCmdMax) {
      this.commander.hp = Math.min(nextCmdMax, this.commander.hp + (nextCmdMax - prevCmdMax));
    }
    this.commander.damage = cls.cleaveDamage * (1 + gearBonus.damagePct / 100) * upg.heroDmgMult * cat.heroDmgMult;
    this.commander.strength = 54 + upg.heroStrengthBonus + cat.heroStrengthBonus;
    this.commander.poiseMax = 165 + upg.heroPoiseBonus + cat.heroPoiseBonus;
    this.commander.guardArcDeg = cls.guardArcDeg + gearBonus.guardArcDeg + upg.heroGuardArcBonus + cat.heroGuardArcBonus;
    this.commander.reach = cls.cleaveRange + gearBonus.reachMeters + cat.weapon.reachBonus + 0.85;
    this.commander.channel = cat.weapon.channel;

    const playerHpScale = (1 + gearBonus.squadHpPct / 100) * upg.troopHpMult * cat.troopHpMult;
    const playerDmgScale = (1 + gearBonus.damagePct / 100) * upg.troopDmgMult * cat.troopDmgMult;
    for (const s of this.soldiers) {
      if (s.team !== this.config.playerTeam || !s.state.isAlive) continue;
      const oldMax = s.maxHp;
      s.maxHp = Math.round(sqSpec.partHp * 1.65 * playerHpScale);
      if (s.maxHp > oldMax) s.hp = Math.min(s.maxHp, s.hp + (s.maxHp - oldMax));
      else if (triggerId === 'troop_armor') s.hp = Math.min(s.maxHp, s.hp + 30);
      s.damage = sqSpec.damage * playerDmgScale;
      s.strength = (s.archetype === 'siege' ? 32 : 24) + upg.troopStrengthBonus + cat.troopStrengthBonus;
      s.guardArcDeg =
        sqSpec.guardArcDeg + gearBonus.guardArcDeg * 0.6 + upg.troopGuardArcBonus + cat.troopGuardArcBonus;
    }
  }

  private grantHeroXp(amount: number, x: number, z: number): void {
    this.heroXp += amount;
    let needed = xpRequiredForLevel(this.heroLevel);
    while (this.heroXp >= needed) {
      this.heroXp -= needed;
      this.heroLevel++;
      this.scrap += 25;
      this.recomputeLiveStats();
      this.commander.hp = this.commander.maxHp;
      this.spawnRing(this.commander.x, this.commander.z, 6.2, '#fde047', 0.7);
      this.addCallout(x, 3.6, z, `LEVEL ${this.heroLevel}!`, '#fef08a');
      this.audioCues.push({ kind: 'rally', intensity: 1.0 });
      this.lastEventText = `Hero reached Level ${this.heroLevel}! +25 Scrap & stats boosted.`;
      needed = xpRequiredForLevel(this.heroLevel);
    }
  }

  public reset(startPlaying = false): void {
    this.level = generateLevel(this.level.seed, this.config.riftTier);
    this.tick = 0;
    this.elapsedSeconds = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.wave = 1;
    this.kills = 0;
    this.partsDetached = 0;
    this.score = 0;
    this.frontHits = 0;
    this.flankHits = 0;
    this.rearHits = 0;
    this.guardedHits = 0;
    this.flankWrapPressure = 0;
    this.pressureState = FlankPressureState.Clear;
    this.drainedLastFrame = 0;
    this.rallyBuffTimer = 0;
    this.dodgeTimer = 0;
    this.enemyVolleyCd = 11.5;
    this.formationDirty = false;
    this.alertedCamps.clear();
    this.collectedItems = [];
    this.allySpawnSeq = 0;

    this.skillCd = { cleave: 0, slam: 0, rally: 0, volley: 0, dodge: 0 };

    this.feedback.clear();
    this.drainedEvents.length = 0;
    this.destructionEvents.length = 0;
    this.audioCues.length = 0;
    this.callouts.length = 0;
    this.cleaves.length = 0;
    this.rings.length = 0;
    this.projectiles.length = 0;
    this.lootDrops.length = 0;
    this.restoreOrbs.length = 0;
    this.telegraphs.length = 0;
    this.pendingHits.length = 0;
    this.soldiers = [];
    this.charge01 = 0;
    this.isCharging = false;
    this.baseReviveTimer = 0;
    this.lastRestoreText = '';

    this.ledger.reset();
    this.ledger.append(
      this.shard,
      0,
      LedgerEventType.CheckpointSaved,
      JSON.stringify({
        class: this.config.commanderClass,
        squad: this.config.squadArchetype,
        team: this.config.playerTeam,
        rift: this.config.riftTier,
        seed: this.level.seed,
      }),
    );

    const cls = getCommanderClass(this.config.commanderClass);
    const sqSpec = getSquadArchetype(this.config.squadArchetype);
    const gearBonus = this.computeGearBonuses();
    const upg = computeUpgradeBonuses(this.upgrades, this.heroLevel);
    const cat = computeCatalogStats(this.catalog, this.heroLevel);
    const riftScale = 1 + (this.config.riftTier - 1) * 0.18;

    this.activeFormation = sqSpec.preferredFormation;
    this.activeStance = CombatStance.Advance;
    // 3x tougher gate for longer, deeper siege fights!
    this.gateMaxHp = Math.round(1850 * riftScale);
    this.gateHp = this.gateMaxHp;
    this.gateBreached = false;
    this.gateHitFlash = 0;

    // Commander spawns ahead of the Starting Base Sanctum facing North (-Z)
    const cmdMaxHp = Math.round(
      cls.baseHp * (1 + gearBonus.squadHpPct * 0.005) + upg.heroMaxHpBonus + cat.heroMaxHpFlat,
    );
    this.commander = {
      state: createSoldierState('cmd_player', cls.id, this.shard, 180),
      team: this.config.playerTeam,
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
    this.commanderRecharging = false;
    this.commanderGhostHp = cmdMaxHp;
    this.commanderMaxFury = cls.baseFury;
    this.commanderFury = Math.round(cls.baseFury * 0.72);

    this.squadAnchorX = -1.2;
    this.squadAnchorZ = 11.4;
    this.squadMorale01 = 1.0;

    // Spawn player warband (base headcount + reinforce upgrades!)
    const totalAllies = sqSpec.headcount + upg.troopExtraHeadcount;
    this.spawnExtraAllies(totalAllies);

    this.solvePlayerFormation();
    let allyIdx = 0;
    for (const s of this.soldiers) {
      if (s.team !== this.config.playerTeam) continue;
      const slot = this.squadSlots[allyIdx++];
      if (slot) {
        s.x = this.squadAnchorX - slot.localOffset.x;
        s.z = this.squadAnchorZ - slot.localOffset.z;
      }
    }

    // Populate all procedurally generated enemy legions
    this.spawnAllLegions();
    this.phase = startPlaying ? 'playing' : 'title';
    this.lastEventText = startPlaying
      ? `${this.level.name}: Smash enemies, shatter barricades & clear all Legions!`
      : 'Warband arrayed before the citadel.';
  }

  private spawnExtraAllies(count: number): void {
    const sqSpec = getSquadArchetype(this.config.squadArchetype);
    const gearBonus = this.computeGearBonuses();
    const upg = computeUpgradeBonuses(this.upgrades, this.heroLevel);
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
      const idx = this.allySpawnSeq++;
      const hp = Math.round(sqSpec.partHp * 1.45 * playerHpScale);
      this.soldiers.push({
        state: createSoldierState(`ally_${idx}`, sqSpec.id, this.shard, sqSpec.partHp * playerHpScale),
        team: this.config.playerTeam,
        archetype: visualRole,
        role: FormationRole.Frontliner,
        x: this.squadAnchorX + ((idx % 5) - 2) * 1.5,
        y: 0,
        z: this.squadAnchorZ + Math.floor(idx / 5) * 1.4,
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
        homeX: this.squadAnchorX,
        homeZ: this.squadAnchorZ,
        behavior: 'form',
        telegraphTimer: 0,
        telegraphDuration: 0,
        telegraphYaw: Math.PI,
        telegraphRadius: 0,
        aimTargetX: 0,
        aimTargetZ: 0,
      });
    }
    this.formationDirty = true;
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

  private resolveDistrictName(x: number, z: number): string {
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

  private clampToLevel(x: number, z: number, prevZ: number, radius = 0.55): [number, number] {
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
    const enemyTeam = this.config.playerTeam === TeamId.IronDawn ? TeamId.AbyssalCrown : TeamId.IronDawn;
    const baseScale = 1 + (this.config.riftTier - 1) * 0.18;

    for (let cIdx = 0; cIdx < this.level.camps.length; cIdx++) {
      const camp = this.level.camps[cIdx];
      const scale = baseScale * (1 + cIdx * 0.05);
      if (camp.shields > 0) this.spawnEnemyGroup(enemyTeam, camp.shields, 'shield', camp.x, camp.z, scale, true, camp.id);
      if (camp.pikes > 0) this.spawnEnemyGroup(enemyTeam, camp.pikes, 'pike', camp.x, camp.z - 3.2, scale, false, camp.id);
      if (camp.raiders > 0) this.spawnEnemyGroup(enemyTeam, camp.raiders, 'raider', camp.x - 4.2, camp.z + 2.0, scale, false, camp.id);
      if (camp.swarmers > 0) this.spawnEnemyGroup(enemyTeam, camp.swarmers, 'swarmer', camp.x + 5.2, camp.z + 1.8, scale, false, camp.id);
      if (camp.brutes > 0) this.spawnEnemyGroup(enemyTeam, camp.brutes, 'brute', camp.x, camp.z + 2.6, scale, false, camp.id);
      if (camp.archers > 0) this.spawnEnemyGroup(enemyTeam, camp.archers, 'archer', camp.x - 6.8, camp.z - 4.6, scale, false, camp.id);
      if (camp.mortars > 0) this.spawnEnemyGroup(enemyTeam, camp.mortars, 'mortar', camp.x + 6.5, camp.z - 6.0, scale, false, camp.id);

      if (camp.monsters && camp.monsters > 0) {
        this.spawnEnemyGroup(enemyTeam, camp.monsters, 'monster', camp.x, camp.z - 1.2, scale, true, camp.id);
      }
      if (camp.hasBoss) {
        const bossHp = Math.round(4200 * scale);
        this.soldiers.push({
          state: createSoldierState('boss_warden', 'rift_warden', this.shard, 480 * scale),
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
    for (let i = 0; i < this.level.scatteredMonsters.length; i++) {
      const sm = this.level.scatteredMonsters[i];
      const arch: EnemyArchetype =
        sm.variant === 'brute' ? 'brute' : sm.variant === 'stalker' ? 'raider' : 'swarmer';
      this.spawnEnemyGroup(enemyTeam, 1, arch, sm.x, sm.z, baseScale * 1.15, false, `scattered_${sm.id}`);
    }
    this.wave = 1;
  }

  public spawnWave(waveNum: number): void {
    this.wave = waveNum;
  }

  private spawnEnemyGroup(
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
      this.soldiers.push({
        state: createSoldierState(
          `enemy_${this.tick}_${this.soldiers.length}_${i}`,
          `tmpl_${archetype}`,
          this.shard,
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

  public computeGearBonuses() {
    let damagePct = 0;
    let flankCritPct = 0;
    let poiseBreakPct = 0;
    let guardArcDeg = 0;
    let reachMeters = 0;
    let spilloverPct = 0;
    let squadHpPct = 0;
    let siegeMultPct = 0;

    for (const item of Object.values(this.config.equippedGear)) {
      if (!item) continue;
      for (const a of item.affixes) {
        if (a.statKey === 'damagePct') damagePct += a.value;
        else if (a.statKey === 'flankCritPct') flankCritPct += a.value;
        else if (a.statKey === 'poiseBreakPct') poiseBreakPct += a.value;
        else if (a.statKey === 'guardArcDeg') guardArcDeg += a.value;
        else if (a.statKey === 'reachMeters') reachMeters += a.value;
        else if (a.statKey === 'spilloverPct') spilloverPct += a.value;
        else if (a.statKey === 'squadHpPct') squadHpPct += a.value;
        else if (a.statKey === 'siegeMultPct') siegeMultPct += a.value;
      }
    }
    return {
      damagePct,
      flankCritPct,
      poiseBreakPct,
      guardArcDeg,
      reachMeters,
      spilloverPct,
      squadHpPct,
      siegeMultPct,
    };
  }

  private hasAspect(id: string): boolean {
    return this.config.equippedAspects.includes(id);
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

  private applyKnockbackPhysics(u: SimSoldier, dt: number): boolean {
    let displaced = false;

    // Horizontal momentum slide + flying collision with destructible props!
    if (Math.abs(u.knockVx) > 0.08 || Math.abs(u.knockVz) > 0.08) {
      const prevZ = u.z;
      const nextX = u.x + u.knockVx * dt;
      const nextZ = u.z + u.knockVz * dt;
      const speed = Math.hypot(u.knockVx, u.knockVz);

      // Flying body slams into destructible crates/barrels/barricades and shatters them!
      if (speed > 4.2 && u !== this.commander) {
        for (const p of this.level.props) {
          if (p.destroyed) continue;
          if (Math.hypot(nextX - p.x, nextZ - p.z) < p.radius + 0.9) {
            this.damageProp(p, speed * 9.5, u.x, u.z);
          }
        }
      }

      const [cx, cz] = this.clampToLevel(nextX, nextZ, prevZ, u.archetype === 'boss' ? 1.4 : 0.55);
      u.x = cx;
      u.z = cz;
      const drag = u.y > 0.05 ? 2.4 : 7.5;
      const damp = Math.exp(-drag * dt);
      u.knockVx *= damp;
      u.knockVz *= damp;
      displaced = true;
    } else {
      u.knockVx = 0;
      u.knockVz = 0;
    }

    // Airborne vertical trajectory (launches & ground bounce!)
    if (u.y > 0 || u.vy !== 0) {
      u.vy -= GRAVITY * dt;
      u.y += u.vy * dt;
      if (u.y <= 0) {
        u.y = 0;
        if (Math.abs(u.vy) > 4.8) {
          // Ground slam bounce + dust/sparks!
          u.vy = -u.vy * 0.28;
          this.spawnRing(u.x, u.z, 1.8, '#d6c7b2', 0.28);
          this.trauma = Math.min(1, this.trauma + 0.08);
        } else {
          u.vy = 0;
        }
      }
      displaced = true;
    }

    if (u.knockdownTimer > 0) {
      u.knockdownTimer = Math.max(0, u.knockdownTimer - dt);
    }

    return displaced;
  }

  private findSoftTarget(cmd: SimSoldier, range: number): SimSoldier | null {
    const fx = Math.sin(cmd.yaw);
    const fz = Math.cos(cmd.yaw);
    let best: SimSoldier | null = null;
    let bestScore = Infinity;

    for (const s of this.soldiers) {
      if (s.team === cmd.team || !s.state.isAlive) continue;
      const dx = s.x - cmd.x;
      const dz = s.z - cmd.z;
      const d = Math.hypot(dx, dz);
      if (d > range + 3.2) continue;
      const dot = d > 0.01 ? (dx / d) * fx + (dz / d) * fz : 1;
      if (dot < -0.25 && d > 2.6) continue;
      const score = d - dot * 1.4;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  private updateCommander(dt: number, input: SimInputState): void {
    const cmd = this.commander;
    const upg = computeUpgradeBonuses(this.upgrades, this.heroLevel);
    const cat = computeCatalogStats(this.catalog, this.heroLevel);

    cmd.hitFlash = Math.max(0, cmd.hitFlash - dt * 5.0);
    cmd.stagger = Math.max(0, cmd.stagger - dt);

    // Apply physical knockback/airborne momentum on Commander too
    this.applyKnockbackPhysics(cmd, dt);

    // Right thumbstick charge-swing aim & hold duration buildup!
    const hasChargeDir =
      typeof input.chargeDirX === 'number' &&
      typeof input.chargeDirZ === 'number' &&
      Math.hypot(input.chargeDirX, input.chargeDirZ) > 0.08;
    if (hasChargeDir) {
      const dl = Math.hypot(input.chargeDirX!, input.chargeDirZ!);
      this.chargeDirX = input.chargeDirX! / dl;
      this.chargeDirZ = input.chargeDirZ! / dl;
    }

    if (input.chargeHeld && cmd.knockdownTimer <= 0 && cmd.stagger <= 0) {
      this.isCharging = true;
      this.charge01 = clamp(this.charge01 + dt * 0.78 * cat.chargeSpeedMult, 0, 1);
      if (hasChargeDir) {
        cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(this.chargeDirX, this.chargeDirZ), dt * 22);
      }
    } else if (input.chargeRelease && this.isCharging) {
      // Release charged directional hit strictly along chargeDir!
      const releasedCharge = this.charge01;
      this.isCharging = false;
      this.charge01 = 0;
      if (cmd.knockdownTimer <= 0 && cmd.stagger <= 0 && (cmd.swingPhase === 'none' || cmd.swingPhase === 'recover')) {
        if (hasChargeDir) {
          cmd.yaw = Math.atan2(this.chargeDirX, this.chargeDirZ);
        }
        this.cmdSwingKind = 'cleave';
        this.cmdSwingCharge = releasedCharge;
        this.cmdSwingCombo = releasedCharge >= 0.55 ? 2 : (this.cmdSwingCombo + 1) % 3;
        cmd.swingCombo = this.cmdSwingCombo;
        cmd.swingPhase = 'windup';
        cmd.swingTimer = 0;
        cmd.swingDuration = releasedCharge >= 0.55 ? 0.36 : 0.28;
        cmd.swingStrikeDone = false;
        this.skillCd.cleave = 0.28 / (upg.heroSwingSpeedMult * cat.heroSwingSpeedMult);
        this.commanderFury = Math.min(this.commanderMaxFury, this.commanderFury + 10 + Math.round(releasedCharge * 18));
        this.audioCues.push({ kind: 'swing', intensity: 0.75 + releasedCharge * 0.25 });
        if (releasedCharge >= 0.6) {
          this.addCallout(cmd.x, 3.2, cmd.z, `CHARGED ${Math.round(releasedCharge * 100)}%!`, '#fde047');
        }
      }
    } else if (!input.chargeHeld) {
      this.isCharging = false;
      this.charge01 = Math.max(0, this.charge01 - dt * 2.5);
    }

    // Clean Aim Priority: right stick > mouse aim > movement facing
    const hasMove = Math.abs(input.moveX) > 0.08 || Math.abs(input.moveZ) > 0.08;
    if (!this.isCharging && (cmd.swingPhase === 'none' || cmd.swingPhase === 'windup')) {
      if (input.hasAim) {
        const dx = input.aimX - cmd.x;
        const dz = input.aimZ - cmd.z;
        if (dx * dx + dz * dz > 0.04) {
          cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(dx, dz), dt * 16);
        }
      } else if (hasMove) {
        cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(input.moveX, input.moveZ), dt * 14);
      }
    }

    const anatMods = AnatomyCqcMap.computeModifiers(cmd.state.detached);
    const cls = getCommanderClass(this.config.commanderClass);
    const rallyHaste = this.rallyBuffTimer > 0 ? 1.24 + (this.hasAspect('dawn_trumpet') ? 0.12 : 0) : 1;
    const moveSpeed =
      cls.moveSpeed * upg.heroMoveMult * cat.heroMoveMult * (1 - anatMods.speedPenaltyPerDetach01 * 0.45) * rallyHaste;

    // Dodge roll cancels swing recovery!
    if (input.wantDodge && this.skillCd.dodge <= 0 && cmd.knockdownTimer <= 0) {
      this.dodgeTimer = 0.25;
      this.skillCd.dodge = 1.35;
      cmd.swingPhase = 'none';
      cmd.swingProgress = 0;
      this.isCharging = false;
      this.charge01 = 0;
      const mx = hasMove ? input.moveX : Math.sin(cmd.yaw);
      const mz = hasMove ? input.moveZ : Math.cos(cmd.yaw);
      const len = Math.max(0.001, Math.hypot(mx, mz));
      this.dodgeDirX = mx / len;
      this.dodgeDirZ = mz / len;
      cmd.yaw = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
      this.audioCues.push({ kind: 'swing', intensity: 0.65 });
    }

    // Movement
    const prevCmdZ = cmd.z;
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      cmd.x += this.dodgeDirX * moveSpeed * 2.55 * dt;
      cmd.z += this.dodgeDirZ * moveSpeed * 2.55 * dt;
      cmd.walkPhase += dt * 16;
    } else if (cmd.stagger <= 0 && cmd.knockdownTimer <= 0) {
      const mLen = Math.hypot(input.moveX, input.moveZ);
      if (mLen > 0.05) {
        const nx = input.moveX / Math.max(1, mLen);
        const nz = input.moveZ / Math.max(1, mLen);
        const braceMult = input.wantBraceHeld ? 0.55 : 1.0;
        const chargeSlow = this.isCharging ? 0.72 : 1.0;
        const swingSlow = cmd.swingPhase === 'strike' ? 0.45 : cmd.swingPhase === 'windup' ? 0.7 : 1.0;
        cmd.x += nx * moveSpeed * braceMult * swingSlow * chargeSlow * dt;
        cmd.z += nz * moveSpeed * braceMult * swingSlow * chargeSlow * dt;
        cmd.walkPhase += dt * moveSpeed * 1.45;
      }
    }

    const [ncx, ncz] = this.clampToLevel(cmd.x, cmd.z, prevCmdZ, 0.72);
    cmd.x = ncx;
    cmd.z = ncz;

    // Starting Base Sanctum: FULL RECHARGE for Hero, Fury, Armor, Squad HP & fallen troops!
    const base = this.level.startingBase;
    const distBase = Math.hypot(cmd.x - base.x, cmd.z - base.z);
    const inBase = distBase <= base.radius;
    this.inStartingBase = inBase;

    if (inBase) {
      this.commanderRecharging = true;
      const healRate = 175 * upg.troopHealMult * cat.troopHealMult;
      cmd.hp = Math.min(cmd.maxHp, cmd.hp + dt * healRate);
      this.commanderFury = Math.min(this.commanderMaxFury, this.commanderFury + dt * 42);
      this.squadMorale01 = 1.0;
      cmd.poise = 0;
      cmd.stagger = 0;
      // Restore detached armor parts rapidly in Base!
      for (let i = 0; i < 50; i++) {
        cmd.state.detached[i] = 0;
        cmd.state.hp[i] = Math.max(cmd.state.hp[i], 140);
      }
      // Heal all nearby troops rapidly
      for (const s of this.soldiers) {
        if (s.team === this.config.playerTeam && s.state.isAlive) {
          s.hp = Math.min(s.maxHp, s.hp + dt * 110 * cat.troopHealMult);
          s.stagger = 0;
          s.knockdownTimer = 0;
        }
      }
      // Steadily replace fallen squad members up to full headcount!
      const sqSpec = getSquadArchetype(this.config.squadArchetype);
      const targetAllies = sqSpec.headcount + upg.troopExtraHeadcount + cat.troopExtraHeadcount;
      const aliveCount = this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive).length;
      if (aliveCount < targetAllies) {
        this.baseReviveTimer += dt;
        if (this.baseReviveTimer >= 2.2) {
          this.baseReviveTimer = 0;
          this.spawnExtraAllies(1);
          this.solvePlayerFormation();
          this.addCallout(base.x, 3.2, base.z, '+1 TROOP RECRUITED', '#86efac');
        }
      } else {
        this.baseReviveTimer = 0;
      }
      if (this.tick % 90 === 0 && cmd.hp < cmd.maxHp * 0.99) {
        this.addCallout(cmd.x, 3.3, cmd.z, 'SANCTUM RECHARGING', '#fde047');
      }
    } else {
      // Secondary Recharge Pubs / Homes
      const nearPub = this.findNearestPub(cmd.x, cmd.z);
      if (Math.hypot(cmd.x - nearPub.x, cmd.z - nearPub.z) <= nearPub.radius) {
        this.commanderRecharging = true;
        const healHp = Math.min(cmd.maxHp, cmd.hp + dt * 42 * upg.troopHealMult * cat.troopHealMult);
        if (healHp > cmd.hp && this.tick % 40 === 0) {
          this.addCallout(cmd.x, 3.1, cmd.z, `+HEAL (${nearPub.name})`, '#86efac');
        }
        cmd.hp = healHp;
        this.commanderFury = Math.min(this.commanderMaxFury, this.commanderFury + dt * 18);
        this.squadMorale01 = Math.min(1, this.squadMorale01 + dt * 0.1);
        if (this.tick % 60 === 0) {
          for (let i = 0; i < 50; i++) {
            if (cmd.state.detached[i]) {
              cmd.state.detached[i] = 0;
              cmd.state.hp[i] = Math.max(cmd.state.hp[i], 85);
              break;
            }
          }
        }
      } else {
        this.commanderRecharging = false;
      }
    }

    // Smoothly guide squad anchor behind Commander relative to facing
    this.squadAnchorX += (cmd.x - this.squadAnchorX) * (1 - Math.exp(-2.4 * dt));
    const desiredAnchorZ =
      this.activeStance === CombatStance.Charging
        ? cmd.z - 2.2
        : this.activeStance === CombatStance.Braced
          ? cmd.z + 2.2
          : cmd.z + 3.2;
    this.squadAnchorZ += (desiredAnchorZ - this.squadAnchorZ) * (1 - Math.exp(-2.4 * dt));
    this.squadAnchorZ = clamp(this.squadAnchorZ, this.level.mapMinZ + 4, this.level.mapMaxZ - 2.5);

    // 3-PHASE AXE SWING STATE MACHINE (charge-scaled!)
    if (cmd.swingPhase !== 'none') {
      cmd.swingTimer += dt * upg.heroSwingSpeedMult * cat.heroSwingSpeedMult;
      const p = clamp(cmd.swingTimer / Math.max(0.08, cmd.swingDuration), 0, 1);
      cmd.swingProgress = p;

      if (p < 0.28) {
        cmd.swingPhase = 'windup';
      } else if (p < 0.56) {
        cmd.swingPhase = 'strike';
        if (!cmd.swingStrikeDone) {
          cmd.swingStrikeDone = true;
          const chg = this.cmdSwingCharge;
          const lunge =
            (this.cmdSwingKind === 'slam' ? 1.15 : this.cmdSwingCombo === 2 ? 0.9 : 0.48) + chg * 0.95;
          const [lx, lz] = this.clampToLevel(
            cmd.x + Math.sin(cmd.yaw) * lunge,
            cmd.z + Math.cos(cmd.yaw) * lunge,
            cmd.z,
            0.72,
          );
          cmd.x = lx;
          cmd.z = lz;

          if (this.cmdSwingKind === 'slam') {
            const sx = cmd.x + Math.sin(cmd.yaw) * 2.6;
            const sz = cmd.z + Math.cos(cmd.yaw) * 2.6;
            const siegeBonus = this.hasAspect('siege_catechism') ? 1.45 : 1.0;
            this.spawnRing(sx, sz, 6.6 + chg * 1.6, '#f97316', 0.55);
            this.trauma = Math.min(1, this.trauma + 0.52);
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
            this.audioCues.push({ kind: 'siege', intensity: 1.0 });
            this.performRadiusAttack(
              sx,
              sz,
              6.2 + chg * 1.4,
              cmd.damage * 2.15 * siegeBonus * (1 + chg * 0.9),
              DamageChannel.Siege,
              72 * cat.sunderMult,
              0.55,
              cmd.strength * 2.0 * (1 + chg * 0.7),
              true,
            );
            this.lastEventText = 'Breach Slam shatters shields, stone & launches foes!';
          } else {
            const isFinisher = this.cmdSwingCombo === 2 || chg >= 0.55;
            const chargeDmgScale = 1 + chg * 2.2 * cat.chargeDmgMult;
            const chargeStrScale = 1 + chg * 1.45;
            const reach = Math.max(
              3.0,
              cmd.reach - anatMods.reachPenaltyPerDetachMeters * 0.35 + (isFinisher ? 0.8 : 0) + chg * 1.85,
            );
            const dmg = cmd.damage * (1 - anatMods.damagePenaltyPerDetach01 * 0.3) * (isFinisher ? 1.38 : 1.0) * chargeDmgScale;
            const arc = chg >= 0.65 ? 185 : isFinisher ? 165 : 145;
            const color = chg >= 0.65 ? '#ff3b1f' : isFinisher ? '#ff7b29' : '#ffd06b';
            if (chg >= 0.65) {
              this.spawnRing(cmd.x + Math.sin(cmd.yaw) * 2.1, cmd.z + Math.cos(cmd.yaw) * 2.1, 5.2, '#ff4d24', 0.44);
              this.trauma = Math.min(1, this.trauma + 0.45);
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
            }
            this.performCommanderConeAttack(
              reach,
              arc,
              dmg,
              cmd.channel,
              cmd.poiseDamage * (isFinisher ? 1.55 : 1) * (1 + chg * 1.6),
              0.25 + chg * 0.42,
              color,
              cmd.strength * (isFinisher ? 1.55 : 1.08) * chargeStrScale,
              isFinisher,
            );
          }
          this.cmdSwingCharge = 0;
        }
      } else if (p < 1.0) {
        cmd.swingPhase = 'recover';
      } else {
        cmd.swingPhase = 'none';
        cmd.swingProgress = 0;
        cmd.swingTimer = 0;
      }
    }

    // Skill Q / LMB: Start 3-Phase Axe Swing (Combo 0 -> 1 -> 2 Finisher!)
    if (
      input.wantCleave &&
      this.skillCd.cleave <= 0 &&
      cmd.stagger <= 0 &&
      cmd.knockdownTimer <= 0 &&
      (cmd.swingPhase === 'none' || cmd.swingPhase === 'recover')
    ) {
      this.cmdSwingKind = 'cleave';
      this.cmdSwingCharge = 0;
      this.cmdSwingCombo = (this.cmdSwingCombo + 1) % 3;
      cmd.swingCombo = this.cmdSwingCombo;
      cmd.swingPhase = 'windup';
      cmd.swingTimer = 0;
      cmd.swingDuration = this.cmdSwingCombo === 2 ? 0.42 : 0.32;
      cmd.swingStrikeDone = false;
      this.skillCd.cleave = (this.cmdSwingCombo === 2 ? 0.46 : 0.34) / (upg.heroSwingSpeedMult * cat.heroSwingSpeedMult);

      if (!input.hasAim) {
        const snap = this.findSoftTarget(cmd, cmd.reach + 1.8);
        if (snap) {
          cmd.yaw = Math.atan2(snap.x - cmd.x, snap.z - cmd.z);
        }
      }

      this.commanderFury = Math.min(this.commanderMaxFury, this.commanderFury + 10);
      this.audioCues.push({ kind: 'swing', intensity: this.cmdSwingCombo === 2 ? 1.0 : 0.85 });
    }

    // Skill E: Breach Slam
    if (input.wantSlam && this.skillCd.slam <= 0 && this.commanderFury >= 25 && cmd.knockdownTimer <= 0) {
      this.skillCd.slam = 4.2;
      this.commanderFury -= 25;
      this.cmdSwingKind = 'slam';
      this.cmdSwingCharge = this.charge01;
      cmd.swingCombo = 2;
      cmd.swingPhase = 'windup';
      cmd.swingTimer = 0;
      cmd.swingDuration = 0.42;
      cmd.swingStrikeDone = false;
      this.isCharging = false;
      this.charge01 = 0;
      if (!input.hasAim) {
        const snap = this.findSoftTarget(cmd, 6.8);
        if (snap) cmd.yaw = Math.atan2(snap.x - cmd.x, snap.z - cmd.z);
      }
      this.audioCues.push({ kind: 'swing', intensity: 1.0 });
    }

    // Skill R: Banner Rally
    if (input.wantRally && this.skillCd.rally <= 0 && this.commanderFury >= 20) {
      this.skillCd.rally = 7.5;
      this.commanderFury -= 20;
      this.rallyBuffTimer = 5.5;
      const healMult = 1 + (getAspectById('banner_mender')?.statBonus.bannerHealBonus ?? 0) * (this.hasAspect('banner_mender') ? 1 : 0);
      this.commander.hp = Math.min(this.commander.maxHp, this.commander.hp + 135 * healMult);
      this.squadMorale01 = Math.min(1, this.squadMorale01 + 0.35);
      for (const s of this.soldiers) {
        if (s.team === this.config.playerTeam && s.state.isAlive) {
          s.hp = Math.min(s.maxHp, s.hp + 60 * healMult);
          s.stagger = 0;
          s.knockdownTimer = 0;
        }
      }
      this.spawnRing(cmd.x, cmd.z, 9.5, '#eab308', 0.65);
      this.audioCues.push({ kind: 'rally', intensity: 1.0 });
      this.addCallout(cmd.x, 3.2, cmd.z, 'RALLY +MORALE', '#fde047');
      this.lastEventText = 'Banner Rally restores squad morale and vitality.';
    }

    // Skill F: Artillery Volley
    if (input.wantVolley && this.skillCd.volley <= 0 && this.commanderFury >= 35) {
      this.skillCd.volley = 9.0;
      this.commanderFury -= 35;
      let tx = input.hasAim ? input.aimX : cmd.x + Math.sin(cmd.yaw) * 11;
      let tz = input.hasAim ? input.aimZ : !this.gateBreached ? this.level.gateZ : cmd.z - 11;
      tx = clamp(tx, -this.level.mapHalfW + 4, this.level.mapHalfW - 4);
      tz = clamp(tz, this.level.mapMinZ + 4, this.level.mapMaxZ - 4);
      const dmgBoost = this.hasAspect('black_powder_sigil') ? 1.3 : 1.0;
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 2.8;
        const oz = i % 2 === 0 ? 0.8 : -0.8;
        this.fireProjectile(
          this.config.playerTeam,
          'boulder',
          cmd.x + ox * 1.4,
          cmd.z + 20,
          tx + ox,
          tz + oz,
          0.95 + i * 0.18,
          76 * dmgBoost,
          cmd.strength * 1.85,
          4.8,
        );
      }
      for (let a = 0; a < 9; a++) {
        const ax = (a - 4) * 1.65;
        const az = ((a % 3) - 1) * 1.9;
        this.fireProjectile(
          this.config.playerTeam,
          'bolt',
          tx + ax - 7.5,
          tz + az + 14,
          tx + ax,
          tz + az,
          0.52 + (a % 4) * 0.12,
          28 * dmgBoost,
          cmd.strength * 0.7,
          2.0,
        );
      }
      this.audioCues.push({ kind: 'siege', intensity: 0.9 });
      this.lastEventText = 'Trebuchet & flaming arrow battery fires Siege Volley!';
    }
  }

  private damageProp(prop: DestructiblePropState, amount: number, hitX: number, hitZ: number): void {
    if (prop.destroyed) return;
    prop.hp -= amount;
    prop.hitFlash = 1.0;
    this.destructionEvents.push({
      id: this.visualIdCounter++,
      kind: prop.kind,
      x: prop.x,
      y: 0.8,
      z: prop.z,
      intensity: prop.hp <= 0 ? 1.35 : 0.45,
    });
    if (prop.hp <= 0) {
      prop.destroyed = true;
      const scrapGain = prop.kind === 'tent' ? 14 : prop.kind === 'barricade' ? 12 : 8;
      this.scrap += scrapGain;
      this.score += 40;
      this.grantHeroXp(14, prop.x, prop.z);
      this.trauma = Math.min(1, this.trauma + 0.18);
      this.audioCues.push({ kind: 'destroy', intensity: 0.9 });
      this.spawnRing(prop.x, prop.z, prop.radius + 1.8, '#d99b52', 0.35);
      this.addCallout(prop.x, 2.2, prop.z, `DESTROYED +${scrapGain} SCR`, '#fbbf24');
      void hitX;
      void hitZ;
      if (Math.random() < 0.18) {
        const item = generateDeterministicLoot(this.lootCounter++ * 97 + this.tick, this.config.riftTier);
        this.lootDrops.push({ id: item.id, x: prop.x, z: prop.z, item, age: 0 });
      }
    }
  }

  private performCommanderConeAttack(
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
    const cmd = this.commander;
    this.cleaves.push({
      id: this.visualIdCounter++,
      x: cmd.x,
      z: cmd.z,
      yaw: cmd.yaw,
      radius: range,
      arcRad: (arcDeg * Math.PI) / 180,
      color,
      age: 0,
      duration: isFinisher ? 0.32 : 0.24,
    });

    const fx = Math.sin(cmd.yaw);
    const fz = Math.cos(cmd.yaw);
    const cosHalf = Math.cos(((arcDeg * 0.5) * Math.PI) / 180);

    // Hit gate if in front
    if (
      !this.gateBreached &&
      Math.abs(cmd.z - this.level.gateZ) < range + 2.0 &&
      Math.abs(cmd.x) < this.level.gateHalfOpening + 2.4
    ) {
      if (fz < -0.1) {
        this.damageGate(damage * cmd.siegeMult, cmd.x, this.level.gateZ);
      }
    }

    // Hit destructible siege props inside swing arc!
    for (const p of this.level.props) {
      if (p.destroyed) continue;
      const dx = p.x - cmd.x;
      const dz = p.z - cmd.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + p.radius + 0.4) continue;
      const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
      if (dot < cosHalf - 0.12 && dist > 1.8) continue;
      this.damageProp(p, damage * (isFinisher ? 1.8 : 1.25), cmd.x, cmd.z);
    }

    let hitCount = 0;
    for (const target of this.soldiers) {
      if (target.team === cmd.team || !target.state.isAlive) continue;
      const dx = target.x - cmd.x;
      const dz = target.z - cmd.z;
      const dist = Math.hypot(dx, dz);
      const hitRadius = target.archetype === 'boss' ? 2.0 : target.archetype === 'brute' ? 1.4 : 1.05;
      if (dist > range + hitRadius) continue;
      const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
      if (dot < cosHalf && dist > 1.8) continue;

      this.alertCamp(target.legionId);
      const inv = 1 / Math.max(0.01, dist);
      this.pendingHits.push({
        attackerId: cmd.state.unitId,
        targetUnitId: target.state.unitId,
        shard: this.shard,
        hitZone: target.archetype === 'boss' ? HitZone.Torso : HitZone.Arms,
        channel,
        baseDamage: damage,
        armorPenetration01: armorPen,
        impulseStrength: attackStrength,
        impulseDir: { x: dx * inv * 0.6 + fx * 0.4, y: isFinisher ? 0.65 : 0.25, z: dz * inv * 0.6 + fz * 0.4 },
        tick: this.tick,
      });
      hitCount++;
    }

    if (hitCount > 0) {
      this.trauma = Math.min(1, this.trauma + Math.min(0.36, hitCount * (isFinisher ? 0.12 : 0.07)));
      this.hitstopTimer = Math.max(this.hitstopTimer, isFinisher ? 0.048 : hitCount >= 2 ? 0.032 : 0.02);
    }
    void poiseDamage;
  }

  private performRadiusAttack(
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
    if (
      !this.gateBreached &&
      Math.abs(cz - this.level.gateZ) < radius + 1.8 &&
      Math.abs(cx) < this.level.gateHalfOpening + radius
    ) {
      this.damageGate(damage * 2.2, cx, this.level.gateZ);
    }

    // Shatter nearby destructible props!
    for (const p of this.level.props) {
      if (p.destroyed) continue;
      if (Math.hypot(p.x - cx, p.z - cz) <= radius + p.radius) {
        this.damageProp(p, damage * 2.2, cx, cz);
      }
    }

    for (const target of this.soldiers) {
      if (target.team === this.config.playerTeam || !target.state.isAlive) continue;
      const dist = Math.hypot(target.x - cx, target.z - cz);
      if (dist > radius + (target.archetype === 'boss' ? 1.6 : 0.9)) continue;
      this.alertCamp(target.legionId);
      const inv = 1 / Math.max(0.01, dist);
      this.pendingHits.push({
        attackerId: this.commander.state.unitId,
        targetUnitId: target.state.unitId,
        shard: this.shard,
        hitZone: HitZone.Torso,
        channel,
        baseDamage: damage,
        armorPenetration01: armorPen,
        impulseStrength: attackStrength,
        impulseDir: {
          x: (target.x - cx) * inv,
          y: launchUp ? 0.85 : 0.38,
          z: (target.z - cz) * inv,
        },
        tick: this.tick,
      });
    }
  }

  private alertCamp(legionId?: string): void {
    if (!legionId) return;
    this.alertedCamps.add(legionId);
  }

  private damageGate(amount: number, hitX: number, hitZ: number): void {
    if (this.gateBreached) return;
    const dmg = Math.max(1, amount);
    this.gateHp = Math.max(0, this.gateHp - dmg);
    this.gateHitFlash = 1.0;
    this.destructionEvents.push({
      id: this.visualIdCounter++,
      kind: 'gate',
      x: hitX,
      y: 2.2,
      z: hitZ + 0.5,
      intensity: this.gateHp <= 0 ? 2.2 : 0.65,
    });
    this.feedback.record(
      {
        partIndex: 6,
        zone: 1,
        sector: GuardSector.Front,
        finalPartDamage: dmg,
        spilloverDamage: 0,
        guardAbsorbed: 0,
        nextPoise: 0,
        nextStaggerSeconds: 0,
        detachedPart: false,
        triggeredStagger: false,
        wasGuarded: false,
        suggestedFlash01: 0.7,
      },
      {
        attackerId: 'siege',
        targetUnitId: 'outer_gate',
        shard: this.shard,
        hitZone: HitZone.Torso,
        channel: DamageChannel.Siege,
        baseDamage: dmg,
        armorPenetration01: 0.5,
        impulseStrength: 10,
        impulseDir: { x: 0, y: 0.3, z: -1 },
        tick: this.tick,
      },
      this.shard,
      { x: hitX, y: 1.5, z: hitZ + 0.6 },
      { x: hitX, y: 1.5, z: hitZ + 3.0 },
      this.config.playerTeam === TeamId.IronDawn ? TeamId.AbyssalCrown : TeamId.IronDawn,
      this.tick,
    );

    if (this.gateHp <= 0) {
      this.gateBreached = true;
      this.trauma = 0.85;
      this.hitstopTimer = 0.075;
      this.score += 350;
      this.scrap += 45;
      this.grantHeroXp(80, 0, this.level.gateZ);
      this.spawnRing(0, this.level.gateZ, 10.5, '#f97316', 0.85);
      this.addCallout(0, 4.5, this.level.gateZ, 'OUTER GATE BREACHED!', '#f97316');
      this.audioCues.push({ kind: 'siege', intensity: 1.0 });
      this.ledger.append(
        this.shard,
        this.tick,
        LedgerEventType.GateBreached,
        JSON.stringify({ wave: this.wave }),
      );
      this.lastEventText = 'Outer Gate shattered! Push into the courtyard!';
    }
  }

  private updateSoldiers(dt: number, braceHeld: boolean): void {
    const aliveAllies = this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive);
    const aliveEnemies = this.soldiers.filter((s) => s.team !== this.config.playerTeam && s.state.isAlive);
    const upg = computeUpgradeBonuses(this.upgrades, this.heroLevel);

    let wrapL = 0;
    let wrapR = 0;
    for (const e of aliveEnemies) {
      const dx = e.x - this.squadAnchorX;
      const dz = e.z - this.squadAnchorZ;
      if (dx * dx + dz * dz < 14 * 14 && dz > -1.5) {
        if (dx < -2.2) wrapL++;
        else if (dx > 2.2) wrapR++;
      }
    }
    const pressureRaw = clamp((wrapL + wrapR) / Math.max(4, aliveAllies.length * 0.55), 0, 1);
    this.flankWrapPressure += (pressureRaw - this.flankWrapPressure) * (1 - Math.exp(-3.0 * dt));
    if (wrapL >= 2 && wrapR >= 2) this.pressureState = FlankPressureState.Surrounded;
    else if (wrapL >= 2) this.pressureState = FlankPressureState.WrapLeft;
    else if (wrapR >= 2) this.pressureState = FlankPressureState.WrapRight;
    else this.pressureState = FlankPressureState.Clear;

    let allyIdx = 0;
    for (const s of this.soldiers) {
      if (s.removed) continue;
      if (!s.state.isAlive) {
        this.applyKnockbackPhysics(s, dt);
        s.koTimer += dt;
        if (s.koTimer > 2.6) s.removed = true;
        continue;
      }

      s.hitFlash = Math.max(0, s.hitFlash - dt * 5.0);
      s.stagger = Math.max(0, s.stagger - dt);
      s.attackCd = Math.max(0, s.attackCd - dt);
      this.applyKnockbackPhysics(s, dt);

      // Multi-phase swing timer decay for soldiers
      if (s.swingPhase !== 'none') {
        s.swingTimer += dt;
        const p = clamp(s.swingTimer / Math.max(0.1, s.swingDuration), 0, 1);
        s.swingProgress = p;
        s.swingPhase = p < 0.3 ? 'windup' : p < 0.62 ? 'strike' : p < 1.0 ? 'recover' : 'none';
        if (p >= 1.0) {
          s.swingProgress = 0;
          s.swingTimer = 0;
        }
      }

      // Skip steering while airborne or knocked down flat!
      if (s.y > 0.1 || s.knockdownTimer > 0) {
        continue;
      }

      if (s.archetype === 'boss') {
        this.updateBoss(s, dt);
        continue;
      }

      const isAlly = s.team === this.config.playerTeam;
      // Performance LOD: idle far-away enemy squads & scattered monsters stay alert-ready without heavy per-tick loops
      if (!isAlly && Math.hypot(s.x - this.commander.x, s.z - this.commander.z) > 48 && !this.alertedCamps.has(s.legionId ?? '')) {
        continue;
      }

      const foes = isAlly ? aliveEnemies : [this.commander, ...aliveAllies];
      let nearestFoe: SimSoldier | null = null;
      let nearestDist = Infinity;
      for (const f of foes) {
        if (!f.state.isAlive) continue;
        const d = Math.hypot(f.x - s.x, f.z - s.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestFoe = f;
        }
      }

      // Large Monster Behemoth AI: telegraphed AoE ground slam!
      if (s.archetype === 'monster' && !isAlly && nearestFoe && nearestDist < 9.5 && s.attackCd <= 0 && s.stagger <= 0) {
        s.attackCd = 4.4;
        this.telegraphs.push({
          id: this.visualIdCounter++,
          x: nearestFoe.x,
          z: nearestFoe.z,
          radius: 4.4,
          timer: 0,
          duration: 1.05,
          damage: s.damage * 1.45,
          kind: 'slam',
          sourceTeam: s.team,
        });
        this.spawnRing(nearestFoe.x, nearestFoe.z, 4.4, '#dc2626', 1.05);
        this.audioCues.push({ kind: 'bossTelegraph', intensity: 0.7 });
      }

      // Stationary smart AI: Archers & Mortars hold ground, telegraph, and fire lead-targeted shots!
      if (s.stationary && !isAlly) {
        s.behavior = 'stationary';
        s.vx = 0;
        s.vz = 0;
        const campAggro = this.alertedCamps.has(s.legionId ?? '') || (nearestFoe && nearestDist <= s.reach);
        if (campAggro && nearestFoe && nearestDist <= s.reach + 4 && s.stagger <= 0) {
          const leadX = nearestFoe.x + nearestFoe.vx * 0.45;
          const leadZ = nearestFoe.z + nearestFoe.vz * 0.45;
          s.yaw = lerpAngle(s.yaw, Math.atan2(leadX - s.x, leadZ - s.z), dt * 8);
          s.aimTargetX = leadX;
          s.aimTargetZ = leadZ;

          if (s.telegraphTimer > 0) {
            s.telegraphTimer -= dt;
            if (s.telegraphTimer <= 0) {
              s.swingPhase = 'strike';
              s.swingTimer = 0.16;
              if (s.archetype === 'mortar') {
                s.attackCd = 4.6;
                this.fireProjectile(s.team, 'mortar', s.x, s.z, leadX, leadZ, 1.45, s.damage, 38, 3.4);
                this.audioCues.push({ kind: 'siege', intensity: 0.4 });
              } else {
                s.attackCd = 2.4;
                this.fireProjectile(s.team, 'bolt', s.x, s.z, leadX, leadZ, 0.58, s.damage, 14, 1.4);
                this.audioCues.push({ kind: 'swing', intensity: 0.25 });
              }
            }
          } else if (s.attackCd <= 0 && nearestDist <= s.reach) {
            s.telegraphDuration = s.archetype === 'mortar' ? 0.85 : 0.48;
            s.telegraphTimer = s.telegraphDuration;
          }
        } else {
          s.telegraphTimer = 0;
        }
        continue;
      }

      const mods = AnatomyCqcMap.computeModifiers(s.state.detached);
      let targetX = s.x;
      let targetZ = s.z;
      let moveSpeed =
        (s.archetype === 'swarmer'
          ? 7.2
          : s.archetype === 'raider'
            ? 5.9
            : s.archetype === 'brute'
              ? 3.7
              : s.archetype === 'pike'
                ? 4.6
                : 4.5) *
        (1 - mods.speedPenaltyPerDetach01 * 0.4);
      if (isAlly) {
        moveSpeed *= upg.troopMoveMult;
        if (this.rallyBuffTimer > 0) moveSpeed *= 1.18 + (this.hasAspect('banner_mender') ? 0.12 : 0);
      }

      if (isAlly) {
        const slot = this.squadSlots[allyIdx++];
        const slotOffsetX = slot ? -slot.localOffset.x : 0;
        const slotOffsetZ = slot ? -slot.localOffset.z : 0;
        const hpRatio = s.hp / Math.max(1, s.maxHp);

        if (s.behavior === 'recharge' || s.behavior === 'resting') {
          const pub = this.level.pubs.find((p) => p.id === s.rechargePubId) ?? this.findNearestPub(s.x, s.z);
          s.rechargePubId = pub.id;
          const distPub = Math.hypot(s.x - pub.x, s.z - pub.z);
          if (hpRatio >= 0.96) {
            s.behavior = 'follow';
            s.rechargePubId = undefined;
          } else if (distPub <= pub.radius * 0.72) {
            s.behavior = 'resting';
            s.hp = Math.min(s.maxHp, s.hp + dt * 28 * upg.troopHealMult);
            s.poise = 0;
            s.stagger = 0;
            targetX = pub.x + Math.sin(allyIdx * 1.7) * 2.6;
            targetZ = pub.z + Math.cos(allyIdx * 1.7) * 2.6;
            moveSpeed *= 0.65;
          } else {
            targetX = pub.x;
            targetZ = pub.z;
            moveSpeed *= 1.2;
          }
        } else if (hpRatio < 0.42 && this.activeStance !== CombatStance.Charging) {
          const pub = this.findNearestPub(s.x, s.z);
          s.behavior = 'recharge';
          s.rechargePubId = pub.id;
          targetX = pub.x;
          targetZ = pub.z;
          moveSpeed *= 1.15;
        } else {
          const wantEngage =
            this.activeStance === CombatStance.Charging ||
            (nearestFoe && nearestDist < 10.5 && this.activeStance !== CombatStance.Braced);

          if (wantEngage && nearestFoe && (this.gateBreached || Math.abs(s.x) > this.level.wallMaxX || nearestFoe.z > this.level.gateZ - 0.5)) {
            s.behavior = 'fight';
            if (s.role === FormationRole.Flanker && nearestDist > 2.4) {
              const side = s.x < nearestFoe.x ? -1 : 1;
              targetX = nearestFoe.x + side * 2.2;
              targetZ = nearestFoe.z - 0.6;
            } else {
              targetX = nearestFoe.x;
              targetZ = nearestFoe.z;
            }
            if (this.activeStance === CombatStance.Charging) moveSpeed *= 1.25;
          } else if (!this.gateBreached && s.archetype === 'siege' && aliveEnemies.length < 10) {
            s.behavior = 'fight';
            targetX = clamp(slotOffsetX * 0.5, -3.0, 3.0);
            targetZ = this.level.gateZ + 1.6;
          } else {
            const formX = this.squadAnchorX + slotOffsetX;
            const formZ = this.squadAnchorZ + slotOffsetZ;
            s.behavior = Math.hypot(formX - s.x, formZ - s.z) > 2.4 ? 'follow' : 'form';
            targetX = formX;
            targetZ = formZ;
          }
        }

        if (braceHeld || this.activeStance === CombatStance.Braced) moveSpeed *= 0.45;
      } else {
        // Smart AI enemy camps with alert propagation
        const camp = this.level.camps.find((c) => c.id === s.legionId);
        const aggroDist = camp ? camp.aggroRadius : 24;
        const distCmdToHome = Math.hypot(this.commander.x - s.homeX, this.commander.z - s.homeZ);
        const campAlerted = s.legionId ? this.alertedCamps.has(s.legionId) : false;
        const canAggro = campAlerted || (nearestFoe && nearestDist < 18) || distCmdToHome < aggroDist;
        if (canAggro && nearestFoe) {
          s.behavior = 'fight';
          if (s.archetype === 'swarmer' || s.archetype === 'raider') {
            const side = s.x <= nearestFoe.x ? -1 : 1;
            targetX = nearestFoe.x + side * (nearestDist > 2.8 ? 2.8 : 0.3);
            targetZ = nearestFoe.z + (nearestDist > 2.8 ? 1.8 : 0.2);
          } else if (s.archetype === 'pike') {
            const dirX = s.x - nearestFoe.x;
            const dirZ = s.z - nearestFoe.z;
            const dLen = Math.max(0.01, Math.hypot(dirX, dirZ));
            targetX = nearestFoe.x + (dirX / dLen) * 2.9;
            targetZ = nearestFoe.z + (dirZ / dLen) * 2.9;
          } else {
            targetX = nearestFoe.x;
            targetZ = nearestFoe.z;
          }
        } else {
          s.behavior = 'form';
          targetX = s.homeX;
          targetZ = s.homeZ;
          moveSpeed *= 0.65;
        }
      }

      // Soft separation steering scaled for 20% taller units
      let sepX = 0;
      let sepZ = 0;
      const sepRadius = s.archetype === 'brute' ? 2.2 : 1.55;
      for (const other of this.soldiers) {
        if (other === s || !other.state.isAlive) continue;
        const dx = s.x - other.x;
        const dz = s.z - other.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.001 && dSq < sepRadius * sepRadius) {
          const d = Math.sqrt(dSq);
          const push = (sepRadius - d) * 2.4;
          sepX += (dx / d) * push;
          sepZ += (dz / d) * push;
        }
      }

      if (s.stagger <= 0) {
        const dx = targetX - s.x;
        const dz = targetZ - s.z;
        const distToTarget = Math.hypot(dx, dz);
        const stopDist = nearestFoe && targetX === nearestFoe.x ? s.reach * 0.72 : 0.35;
        let vx = sepX;
        let vz = sepZ;
        if (distToTarget > stopDist) {
          vx += (dx / distToTarget) * moveSpeed;
          vz += (dz / distToTarget) * moveSpeed;
        }
        const vLen = Math.hypot(vx, vz);
        if (vLen > 0.15) {
          const cap = Math.min(vLen, moveSpeed * 1.25);
          s.vx = (vx / vLen) * cap;
          s.vz = (vz / vLen) * cap;
          s.x += s.vx * dt;
          s.z += s.vz * dt;
          s.walkPhase += dt * cap * 1.9;
        } else {
          s.vx = 0;
          s.vz = 0;
        }

        if (nearestFoe && nearestDist < 9.5) {
          s.yaw = lerpAngle(s.yaw, Math.atan2(nearestFoe.x - s.x, nearestFoe.z - s.z), dt * 12);
        } else if (vLen > 0.4) {
          s.yaw = lerpAngle(s.yaw, Math.atan2(s.vx, s.vz), dt * 10);
        } else if (isAlly) {
          s.yaw = lerpAngle(s.yaw, Math.PI, dt * 6);
        }
      }

      const [nsx, nsz] = this.clampToLevel(s.x, s.z, s.z - s.vz * dt, s.archetype === 'brute' ? 0.9 : 0.55);
      s.x = nsx;
      s.z = nsz;

      // Brute telegraphed heavy smash cone
      if (s.archetype === 'brute' && s.telegraphTimer > 0) {
        s.telegraphTimer -= dt;
        if (s.telegraphTimer <= 0 && nearestFoe && nearestDist <= s.reach + 1.4) {
          s.attackCd = 2.4;
          s.swingPhase = 'strike';
          s.swingTimer = 0.2;
          const inv = 1 / Math.max(0.01, nearestDist);
          this.pendingHits.push({
            attackerId: s.state.unitId,
            targetUnitId: nearestFoe.state.unitId,
            shard: this.shard,
            hitZone: HitZone.Torso,
            channel: DamageChannel.Blunt,
            baseDamage: s.damage,
            armorPenetration01: 0.25,
            impulseStrength: s.strength * 1.45,
            impulseDir: { x: (nearestFoe.x - s.x) * inv, y: 0.55, z: (nearestFoe.z - s.z) * inv },
            tick: this.tick,
          });
        }
        continue;
      }

      // Melee attacks
      if (s.stagger <= 0 && s.attackCd <= 0) {
        if (
          isAlly &&
          !this.gateBreached &&
          Math.abs(s.z - this.level.gateZ) < s.reach + 1.6 &&
          Math.abs(s.x) < this.level.gateHalfOpening + 2.2
        ) {
          s.attackCd = 1.15;
          s.swingPhase = 'windup';
          s.swingTimer = 0;
          this.damageGate(s.damage * s.siegeMult, s.x, this.level.gateZ);
        } else if (nearestFoe && nearestDist <= s.reach + (nearestFoe.archetype === 'boss' ? 1.6 : 0.5)) {
          if (s.archetype === 'brute') {
            s.telegraphTimer = s.telegraphDuration;
            s.telegraphYaw = Math.atan2(nearestFoe.x - s.x, nearestFoe.z - s.z);
            this.addCallout(s.x, 3.2, s.z, 'SMASH!', '#fb923c');
          } else {
            s.attackCd =
              s.archetype === 'swarmer'
                ? 0.68
                : s.archetype === 'raider'
                  ? 0.85
                  : s.archetype === 'pike'
                    ? 1.15
                    : 1.05;
            s.swingPhase = 'windup';
            s.swingTimer = 0;
            const inv = 1 / Math.max(0.01, nearestDist);
            this.pendingHits.push({
              attackerId: s.state.unitId,
              targetUnitId: nearestFoe.state.unitId,
              shard: this.shard,
              hitZone: HitZone.Torso,
              channel: s.channel,
              baseDamage: s.damage * (1 - mods.damagePenaltyPerDetach01 * 0.35),
              armorPenetration01:
                (s.role === FormationRole.ReachSupport && this.hasAspect('long_iron') ? 0.35 : 0.12) +
                (isAlly && this.activeStance === CombatStance.Charging && this.hasAspect('ashen_wedge') ? 0.22 : 0),
              impulseStrength: s.strength,
              impulseDir: {
                x: (nearestFoe.x - s.x) * inv,
                y: 0.2,
                z: (nearestFoe.z - s.z) * inv,
              },
              tick: this.tick,
            });
          }
        }
      }
    }
  }

  private updateBoss(boss: SimSoldier, dt: number): void {
    const cmd = this.commander;
    const dx = cmd.x - boss.x;
    const dz = cmd.z - boss.z;
    const dist = Math.hypot(dx, dz);

    if (boss.stagger > 0 || boss.knockdownTimer > 0) {
      boss.telegraphTimer = 0;
      return;
    }

    if (boss.telegraphTimer > 0) {
      boss.telegraphTimer -= dt;
      if (boss.telegraphTimer <= 0) {
        boss.swingPhase = 'strike';
        boss.swingTimer = 0.25;
        boss.attackCd = 2.6;
        this.trauma = Math.min(1, this.trauma + 0.48);
        this.audioCues.push({ kind: 'siege', intensity: 0.95 });
        this.cleaves.push({
          id: this.visualIdCounter++,
          x: boss.x,
          z: boss.z,
          yaw: boss.telegraphYaw,
          radius: boss.telegraphRadius,
          arcRad: (130 * Math.PI) / 180,
          color: '#a855f7',
          age: 0,
          duration: 0.32,
        });

        const fx = Math.sin(boss.telegraphYaw);
        const fz = Math.cos(boss.telegraphYaw);
        const targets = [cmd, ...this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive)];
        for (const t of targets) {
          const tx = t.x - boss.x;
          const tz = t.z - boss.z;
          const td = Math.hypot(tx, tz);
          if (td > boss.telegraphRadius) continue;
          const dot = td > 0.01 ? (tx / td) * fx + (tz / td) * fz : 1;
          if (dot < 0.35 && td > 1.8) continue;
          this.pendingHits.push({
            attackerId: boss.state.unitId,
            targetUnitId: t.state.unitId,
            shard: this.shard,
            hitZone: HitZone.Torso,
            channel: DamageChannel.Blunt,
            baseDamage: t === cmd ? boss.damage * 1.35 : boss.damage * 0.9,
            armorPenetration01: 0.28,
            impulseStrength: boss.strength * 1.35,
            impulseDir: { x: fx, y: 0.6, z: fz },
            tick: this.tick,
          });
        }
      }
      return;
    }

    const distHome = Math.hypot(cmd.x - boss.homeX, cmd.z - boss.homeZ);
    if (distHome > 34 && boss.hp >= boss.maxHp * 0.99 && !this.alertedCamps.has(boss.legionId ?? '')) {
      boss.behavior = 'form';
      return;
    }

    if (dist > 4.0) {
      const spd = 3.55;
      boss.vx = (dx / dist) * spd;
      boss.vz = (dz / dist) * spd;
      const [bx, bz] = this.clampToLevel(boss.x + boss.vx * dt, boss.z + boss.vz * dt, boss.z, 1.4);
      boss.x = bx;
      boss.z = bz;
      boss.yaw = lerpAngle(boss.yaw, Math.atan2(dx, dz), dt * 8);
      boss.walkPhase += dt * spd * 1.2;
    } else if (boss.attackCd <= 0) {
      boss.telegraphTimer = boss.telegraphDuration;
      boss.telegraphYaw = Math.atan2(dx, dz);
      this.audioCues.push({ kind: 'bossTelegraph', intensity: 0.8 });
      this.addCallout(boss.x, 4.8, boss.z, 'WARDEN CLEAVE!', '#d8b4fe');
    }
  }

  private drainPendingHits(): void {
    if (this.pendingHits.length === 0) return;

    const unitMap = new Map<string, SimSoldier>();
    unitMap.set(this.commander.state.unitId, this.commander);
    for (const s of this.soldiers) {
      unitMap.set(s.state.unitId, s);
    }

    const gearBonus = this.computeGearBonuses();
    const hits = this.pendingHits.splice(0, this.pendingHits.length);

    for (const pkt of hits) {
      const defender = unitMap.get(pkt.targetUnitId);
      const attacker = unitMap.get(pkt.attackerId);
      if (!defender || !defender.state.isAlive) continue;
      if (defender === this.commander && this.dodgeTimer > 0) continue;

      const isDefenderAlly = defender.team === this.config.playerTeam;
      const isBraced =
        defender === this.commander
          ? this.activeStance === CombatStance.Braced
          : isDefenderAlly && this.activeStance === CombatStance.Braced;
      const isShieldWall = isDefenderAlly && this.activeFormation === FormationShape.ShieldWall;

      const flankMultBase =
        attacker === this.commander
          ? getCommanderClass(this.config.commanderClass).weaponSpec.flankMult + gearBonus.flankCritPct / 100
          : 1.4;
      const aspectFlank = attacker?.team === this.config.playerTeam && this.hasAspect('reaper_flank') ? 0.28 : 0;
      const crescentBonus =
        attacker?.team === this.config.playerTeam &&
        this.activeFormation === FormationShape.Crescent &&
        this.hasAspect('crescent_jaws')
          ? 0.25
          : 0;
      const ringPoiseBonus =
        isDefenderAlly && this.activeFormation === FormationShape.Ring && this.hasAspect('ring_bulwark') ? 35 : 0;

      const res = CqcDamageSolver.resolve(
        pkt,
        {
          minRangeMeters: 0.4,
          maxRangeMeters: attacker?.reach ?? 3.0,
          arcDegrees: 140,
          poiseDamage: attacker?.poiseDamage ?? 16,
          guardBreakMult: attacker?.team === this.config.playerTeam ? 1 + gearBonus.poiseBreakPct / 100 : 1.0,
          flankMult: flankMultBase + aspectFlank + crescentBonus,
          chargeMomentumBonus:
            attacker?.team === this.config.playerTeam && this.activeStance === CombatStance.Charging ? 0.55 : 0.1,
          detachChanceBonus01: attacker === this.commander ? 0.38 : 0.18,
          spilloverRatio01: 0.3 + gearBonus.spilloverPct / 100,
        },
        {
          defenderYawRad: defender.yaw,
          guardArcDegrees: defender.guardArcDeg,
          isBraced,
          isShieldWall,
          poiseCurrent: defender.poise,
          poiseMax: defender.poiseMax + ringPoiseBonus,
          staggerRemainingSeconds: defender.stagger,
        },
        defender.state,
        attacker ? { x: attacker.x, y: 0, z: attacker.z } : { x: defender.x, y: 0, z: defender.z + 2 },
        { x: defender.x, y: 0, z: defender.z },
        pkt.hitZone === HitZone.Head ? 0 : pkt.hitZone === HitZone.Arms ? 18 : 6 + (this.tick % 10),
        this.tick,
      );

      defender.poise = res.nextPoise;
      defender.stagger = res.nextStaggerSeconds;
      defender.hitFlash = Math.max(defender.hitFlash, res.suggestedFlash01);

      // STRENGTH-BASED HIT MOMENTUM: shove, launch airborne, or knock flat!
      const atkStr = Math.max(8, pkt.impulseStrength || attacker?.strength || 16);
      const braceDefMult = (isBraced ? 1.55 : 1.0) * (isShieldWall ? 1.3 : 1.0) * (res.wasGuarded ? 1.35 : 1.0);
      const defResist = Math.max(8, defender.strength * defender.mass * braceDefMult);
      const ratio = atkStr / defResist;

      if (ratio >= 0.45 && defender.archetype !== 'mortar') {
        const dirLen = Math.max(0.01, Math.hypot(pkt.impulseDir.x, pkt.impulseDir.z));
        const dx = pkt.impulseDir.x / dirLen;
        const dz = pkt.impulseDir.z / dirLen;
        const knockSpeed = clamp(ratio * (res.wasGuarded ? 4.2 : 9.8), 1.5, defender === this.commander ? 10 : 22);
        defender.knockVx += dx * knockSpeed;
        defender.knockVz += dz * knockSpeed;

        // Airborne launch & knockdown when attacker significantly outmatches defender!
        const canLaunch = defender.archetype !== 'boss' && (ratio >= 1.25 || (pkt.impulseDir.y > 0.55 && ratio >= 0.85));
        if (canLaunch && !res.wasGuarded) {
          defender.vy = Math.max(defender.vy, clamp(4.8 + ratio * 2.5, 5.2, 10.6));
          defender.knockdownTimer = Math.max(defender.knockdownTimer, clamp(0.65 + ratio * 0.35, 0.7, 1.55));
          if (attacker === this.commander) {
            this.destructionEvents.push({
              id: this.visualIdCounter++,
              kind: 'launch',
              x: defender.x,
              y: 1.0,
              z: defender.z,
              intensity: 0.75,
            });
            if (defender.vy > 7.2) {
              this.addCallout(defender.x, 2.8, defender.z, 'LAUNCHED!', '#38bdf8');
            } else {
              this.addCallout(defender.x, 2.5, defender.z, 'KNOCKDOWN!', '#fb923c');
            }
          }
        }
      }

      if (res.wasGuarded && isDefenderAlly && attacker && attacker.state.isAlive) {
        if (this.hasAspect('aegis_rebound') || this.hasAspect('thunder_brace')) {
          const thorn = this.hasAspect('thunder_brace') ? 18 : 12;
          attacker.hp = Math.max(0, attacker.hp - thorn);
          attacker.poise += 14;
          if (attacker.poise >= attacker.poiseMax) {
            attacker.poise = 0;
            attacker.stagger = 1.1;
          }
        }
      }

      if (attacker?.team === this.config.playerTeam) {
        if (res.wasGuarded) this.guardedHits++;
        if (res.sector === GuardSector.Front) this.frontHits++;
        else if (res.sector === GuardSector.Flank) this.flankHits++;
        else this.rearHits++;
      }

      const appliedTotal = Math.max(1, res.finalPartDamage + res.spilloverDamage);
      defender.hp = Math.max(0, defender.hp - appliedTotal);

      const isFlankCrit = res.sector !== GuardSector.Front && !res.wasGuarded;
      if (
        defender.team !== this.config.playerTeam &&
        (attacker === this.commander || isFlankCrit || (this.tick % 12 === 0 && appliedTotal > 10))
      ) {
        const displayDmg = Math.round(appliedTotal * (attacker === this.commander ? 16 : 9));
        const label = isFlankCrit ? `${displayDmg.toLocaleString()} CRIT` : displayDmg.toLocaleString();
        this.addCallout(
          defender.x + ((this.tick % 5) - 2) * 0.25,
          defender.archetype === 'boss' ? 3.8 : 2.5,
          defender.z,
          label,
          isFlankCrit ? '#ff5f2e' : '#ffb84d',
        );
      }

      this.feedback.record(
        res,
        pkt,
        this.shard,
        { x: defender.x, y: (defender.archetype === 'boss' ? 2.1 : 1.35) + defender.y, z: defender.z },
        attacker ? { x: attacker.x, y: 1.3, z: attacker.z } : { x: defender.x, y: 1.3, z: defender.z + 2 },
        defender.team,
        this.tick,
      );

      if (res.detachedPart) {
        this.partsDetached++;
        this.score += 25;
        this.audioCues.push({ kind: 'detach', intensity: 0.9 });
        this.ledger.append(
          this.shard,
          this.tick,
          LedgerEventType.PartDetached,
          JSON.stringify({ unit: defender.state.unitId, part: res.partIndex }),
        );
        if (isDefenderAlly) {
          this.squadMorale01 = Math.max(0.15, this.squadMorale01 - 0.035);
        }
      } else if (res.wasGuarded && Math.random() < 0.35) {
        this.audioCues.push({ kind: 'parry', intensity: 0.6 });
      } else if (attacker === this.commander) {
        this.audioCues.push({ kind: 'hit', intensity: 0.85 });
      }

      const cat = computeCatalogStats(this.catalog, this.heroLevel);
      if (attacker === this.commander && cat.heroLifestealPct > 0 && defender.team !== this.config.playerTeam) {
        const healAmt = Math.min(28, appliedTotal * cat.heroLifestealPct * 2.5);
        this.commander.hp = Math.min(this.commander.maxHp, this.commander.hp + healAmt);
      }

      if (defender.hp <= 0 && defender.state.isAlive) {
        defender.state.isAlive = false;
        defender.koTimer = 0.01;
        // Immediate formation gap-closing whenever ANY allied soldier falls!
        if (isDefenderAlly && defender !== this.commander) {
          this.formationDirty = true;
          this.squadMorale01 = Math.max(cat.moraleFloor, this.squadMorale01 - 0.05);
        }

        if (defender !== this.commander && defender.team !== this.config.playerTeam) {
          this.kills++;
          const isMonster = defender.archetype === 'monster';
          const pts =
            defender.archetype === 'boss'
              ? 2400
              : isMonster
                ? 420
                : defender.archetype === 'brute'
                  ? 190
                  : defender.archetype === 'mortar'
                    ? 150
                    : 85;
          const baseScrap =
            defender.archetype === 'boss'
              ? 180
              : isMonster
                ? 36
                : defender.archetype === 'brute'
                  ? 20
                  : defender.archetype === 'mortar'
                    ? 16
                    : 10;
          const baseXp =
            defender.archetype === 'boss'
              ? 420
              : isMonster
                ? 95
                : defender.archetype === 'brute'
                  ? 48
                  : defender.archetype === 'mortar'
                    ? 36
                    : 24;

          this.score += pts;
          this.scrap += Math.round(baseScrap * cat.scrapGainMult);
          this.grantHeroXp(Math.round(baseXp * cat.xpGainMult), defender.x, defender.z);

          // POST-KILL BONUS ORBS: restore Hero HP, Unit HP, or Unit Count!
          const dropRoll = Math.random();
          const dropChance =
            (defender.archetype === 'boss' || isMonster ? 1.0 : defender.archetype === 'brute' ? 0.65 : 0.36) *
            cat.postKillOrbRateMult;
          if (dropRoll < dropChance) {
            const pickRoll = (this.kills * 37 + this.tick) % 10;
            const kind: RestoreOrbKind =
              isMonster || defender.archetype === 'boss' || pickRoll >= 7
                ? 'unit_count'
                : pickRoll >= 3
                  ? 'unit_heal'
                  : 'hero_heal';
            const amount =
              kind === 'unit_count'
                ? isMonster || defender.archetype === 'boss'
                  ? 2
                  : 1
                : kind === 'unit_heal'
                  ? Math.round(75 * cat.orbPotencyMult)
                  : Math.round(135 * cat.orbPotencyMult);
            this.restoreOrbs.push({
              id: this.visualIdCounter++,
              kind,
              x: defender.x,
              z: defender.z,
              amount,
              age: 0,
              maxAge: 18,
            });
          }

          // Morale shock wave when a giant monster or boss falls!
          if (isMonster || defender.archetype === 'boss') {
            this.spawnRing(defender.x, defender.z, 8.5, '#f59e0b', 0.65);
            for (const other of this.soldiers) {
              if (other.team !== this.config.playerTeam && other.state.isAlive && Math.hypot(other.x - defender.x, other.z - defender.z) < 12) {
                other.stagger = Math.max(other.stagger, 1.15);
              }
            }
          }

          this.ledger.append(
            this.shard,
            this.tick,
            LedgerEventType.UnitKilled,
            JSON.stringify({ unit: defender.state.unitId, boss: defender.archetype === 'boss', monster: isMonster }),
          );

          if (defender.archetype === 'boss' || this.kills === 1 || this.kills % 6 === 0) {
            const force =
              defender.archetype === 'boss'
                ? LootRarity.Mythic
                : this.kills === 1
                  ? LootRarity.Legendary
                  : undefined;
            const baseItem = generateDeterministicLoot(this.lootCounter++ * 73 + this.tick, this.config.riftTier, force);
            const item: LootItem =
              this.kills === 1
                ? { ...baseItem, name: 'Worn Halberd of the Breach', slot: GearSlot.Weapon, rarity: LootRarity.Legendary }
                : baseItem;
            this.lootDrops.push({ id: item.id, x: defender.x, z: defender.z, item, age: 0 });
            this.audioCues.push({ kind: 'loot', intensity: 0.9 });
          }

          if (defender.archetype === 'boss') {
            this.hitstopTimer = 0.085;
            this.trauma = 0.9;
            this.addCallout(defender.x, 4.4, defender.z, 'WARDEN SLAIN!', '#fde047');
          }
        }
      }
    }
  }

  private fireProjectile(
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
    this.projectiles.push({
      id: this.visualIdCounter++,
      team,
      kind,
      x: startX,
      y: 2,
      z: startZ,
      startX,
      startZ,
      targetX,
      targetZ,
      progress: 0,
      duration,
      damage,
      strength,
      radius,
      active: true,
    });
    if (kind === 'mortar') {
      this.spawnRing(targetX, targetZ, radius, team === this.config.playerTeam ? '#fb923c' : '#ef4444', duration);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      const t = Math.min(1, p.progress);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.z = p.startZ + (p.targetZ - p.startZ) * t;
      p.y = Math.sin(t * Math.PI) * (p.kind === 'boulder' ? 14 : p.kind === 'mortar' ? 11 : 3.2);

      if (p.progress >= 1) {
        if (p.kind !== 'bolt') {
          this.spawnRing(p.targetX, p.targetZ, p.radius, p.team === this.config.playerTeam ? '#f97316' : '#ef4444', 0.52);
          this.trauma = Math.min(1, this.trauma + 0.22);
          this.audioCues.push({ kind: 'siege', intensity: 0.7 });
        }

        if (p.team === this.config.playerTeam) {
          this.performRadiusAttack(p.targetX, p.targetZ, p.radius, p.damage, DamageChannel.Siege, 45, 0.5, p.strength, p.kind === 'boulder');
        } else {
          const targets = [this.commander, ...this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive)];
          for (const tgt of targets) {
            if (Math.hypot(tgt.x - p.targetX, tgt.z - p.targetZ) <= p.radius) {
              const inv = 1 / Math.max(0.01, Math.hypot(tgt.x - p.targetX, tgt.z - p.targetZ));
              this.pendingHits.push({
                attackerId: 'enemy_artillery',
                targetUnitId: tgt.state.unitId,
                shard: this.shard,
                hitZone: HitZone.Torso,
                channel: p.kind === 'bolt' ? DamageChannel.Pierce : DamageChannel.Siege,
                baseDamage: p.damage,
                armorPenetration01: 0.3,
                impulseStrength: p.strength,
                impulseDir: { x: (tgt.x - p.targetX) * inv, y: p.kind === 'mortar' ? 0.55 : 0.1, z: (tgt.z - p.targetZ) * inv },
                tick: this.tick,
              });
            }
          }
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateLootDrops(dt: number): void {
    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      const drop = this.lootDrops[i];
      drop.age += dt;
      const dist = Math.hypot(drop.x - this.commander.x, drop.z - this.commander.z);
      if (dist < 3.0) {
        this.collectedItems.push(drop.item);
        this.score += 110;
        this.scrap += 18;
        this.grantHeroXp(30, drop.x, drop.z);
        this.addCallout(drop.x, 2.5, drop.z, `+ ${drop.item.name}`, RARITY_COLOR[drop.item.rarity]);
        this.audioCues.push({ kind: 'loot', intensity: 0.95 });
        this.ledger.append(
          this.shard,
          this.tick,
          LedgerEventType.LootBanked,
          JSON.stringify({ id: drop.item.id, rarity: drop.item.rarity }),
        );
        this.lootDrops.splice(i, 1);
      }
    }
  }

  private updateVisuals(dt: number): void {
    for (let i = this.cleaves.length - 1; i >= 0; i--) {
      this.cleaves[i].age += dt;
      if (this.cleaves[i].age >= this.cleaves[i].duration) this.cleaves.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age >= this.rings[i].duration) this.rings.splice(i, 1);
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].age += dt;
      this.callouts[i].y += dt * 1.4;
      if (this.callouts[i].age >= this.callouts[i].duration) this.callouts.splice(i, 1);
    }
  }

  private updateRestoreOrbs(dt: number): void {
    const cmd = this.commander;
    for (let i = this.restoreOrbs.length - 1; i >= 0; i--) {
      const orb = this.restoreOrbs[i];
      orb.age += dt;
      if (orb.age >= orb.maxAge) {
        this.restoreOrbs.splice(i, 1);
        continue;
      }
      const dx = cmd.x - orb.x;
      const dz = cmd.z - orb.z;
      const dist = Math.hypot(dx, dz);
      // Gentle magnetic pull within 7m
      if (dist < 7.0 && dist > 0.1) {
        orb.x += (dx / dist) * dt * 8.5;
        orb.z += (dz / dist) * dt * 8.5;
      }
      if (dist < 2.6) {
        if (orb.kind === 'hero_heal') {
          cmd.hp = Math.min(cmd.maxHp, cmd.hp + orb.amount);
          this.lastRestoreText = `+${orb.amount} HERO HP`;
          this.addCallout(cmd.x, 3.1, cmd.z, `+${orb.amount} HERO HP`, '#f87171');
        } else if (orb.kind === 'unit_heal') {
          for (const s of this.soldiers) {
            if (s.team === this.config.playerTeam && s.state.isAlive) {
              s.hp = Math.min(s.maxHp, s.hp + orb.amount);
              s.stagger = 0;
            }
          }
          this.squadMorale01 = Math.min(1, this.squadMorale01 + 0.15);
          this.lastRestoreText = `+${orb.amount} UNIT HP`;
          this.addCallout(cmd.x, 3.2, cmd.z, `+${orb.amount} UNIT HP`, '#4ade80');
        } else {
          this.spawnExtraAllies(orb.amount);
          this.solvePlayerFormation();
          this.lastRestoreText = `+${orb.amount} REINFORCEMENTS`;
          this.addCallout(cmd.x, 3.4, cmd.z, `+${orb.amount} UNIT${orb.amount > 1 ? 'S' : ''}!`, '#fde047');
        }
        this.audioCues.push({ kind: 'loot', intensity: 0.85 });
        this.restoreOrbs.splice(i, 1);
      }
    }
  }

  private updateTelegraphs(dt: number): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tz = this.telegraphs[i];
      tz.timer += dt;
      if (tz.timer >= tz.duration) {
        this.spawnRing(tz.x, tz.z, tz.radius + 0.5, '#ef4444', 0.45);
        this.trauma = Math.min(1, this.trauma + 0.34);
        this.audioCues.push({ kind: 'siege', intensity: 0.8 });
        const targets = [this.commander, ...this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive)];
        for (const tgt of targets) {
          const d = Math.hypot(tgt.x - tz.x, tgt.z - tz.z);
          if (d <= tz.radius) {
            const inv = 1 / Math.max(0.05, d);
            this.pendingHits.push({
              attackerId: 'monster_slam',
              targetUnitId: tgt.state.unitId,
              shard: this.shard,
              hitZone: HitZone.Torso,
              channel: DamageChannel.Blunt,
              baseDamage: tz.damage,
              armorPenetration01: 0.25,
              impulseStrength: 68,
              impulseDir: { x: (tgt.x - tz.x) * inv, y: 0.55, z: (tgt.z - tz.z) * inv },
              tick: this.tick,
            });
          }
        }
        this.telegraphs.splice(i, 1);
      }
    }
  }

  private computeStoryProgress(): { progress: number; target: number } {
    const spec = getActSpec(this.story.currentAct);
    const enemyGroupsDefeated = this.level.camps
      .filter((c) => c.groupKind !== 'monster_group')
      .filter((c) => {
        const members = this.soldiers.filter((s) => s.legionId === c.id);
        return members.length > 0 && members.every((s) => !s.state.isAlive);
      }).length;
    const monsterGroupsDefeated = this.level.camps
      .filter((c) => c.groupKind === 'monster_group')
      .filter((c) => {
        const members = this.soldiers.filter((s) => s.legionId === c.id);
        return members.length > 0 && members.every((s) => !s.state.isAlive);
      }).length;
    const bossAlive = this.soldiers.some((s) => s.archetype === 'boss' && s.state.isAlive);

    if (spec.targetType === 'kills') return { progress: this.kills, target: spec.targetCount };
    if (spec.targetType === 'groups') return { progress: enemyGroupsDefeated, target: spec.targetCount };
    if (spec.targetType === 'monsters') return { progress: monsterGroupsDefeated, target: spec.targetCount };
    if (spec.targetType === 'gate') return { progress: this.gateBreached ? 1 : 0, target: 1 };
    if (spec.targetType === 'boss') return { progress: bossAlive ? 0 : 1, target: 1 };
    return { progress: this.kills, target: spec.targetCount };
  }

  private updateMatchState(): void {
    if (!this.commander.state.isAlive || this.commander.hp <= 0) {
      this.phase = 'defeat';
      this.lastEventText = 'Commander fallen. Ledger sealed.';
      this.audioCues.push({ kind: 'defeat', intensity: 1 });
      return;
    }

    // Storyline Act advancement & rewards
    if (!this.story.campaignComplete) {
      const { progress, target } = this.computeStoryProgress();
      const spec = getActSpec(this.story.currentAct);
      if (progress >= target && !this.story.completedActs.includes(spec.act)) {
        this.story.completedActs.push(spec.act);
        this.scrap += spec.rewardScrap;
        this.grantHeroXp(spec.rewardXp, this.commander.x, this.commander.z);
        this.addCallout(this.commander.x, 3.8, this.commander.z, `ACT ${spec.act} COMPLETE! +${spec.rewardScrap} SCR`, '#fde047');
        this.audioCues.push({ kind: 'victory', intensity: 0.9 });
        if (spec.act >= 5) {
          this.story.campaignComplete = true;
          this.lastEventText = 'Story Campaign Complete! The Abyssal Crown is sealed!';
        } else {
          this.story.currentAct = spec.act + 1;
          this.story.actBannerDismissed = 0;
          const next = getActSpec(this.story.currentAct);
          this.lastEventText = `${next.title}: ${next.objectiveLabel}`;
        }
      }
    }

    const enemiesAlive = this.soldiers.filter((s) => s.team !== this.config.playerTeam && s.state.isAlive).length;
    if (enemiesAlive === 0) {
      this.phase = 'victory';
      this.score += 2400 * this.config.riftTier;
      this.scrap += 320;
      this.lastEventText = `All ${this.level.camps.length} Groups & 100 Monsters defeated in ${this.level.name}!`;
      this.audioCues.push({ kind: 'victory', intensity: 1 });
    }
  }

  public recallWoundedToPub(): void {
    const pub = this.findNearestPub(this.commander.x, this.commander.z);
    let sent = 0;
    for (const s of this.soldiers) {
      if (s.team === this.config.playerTeam && s.state.isAlive && s.hp < s.maxHp * 0.92) {
        s.behavior = 'recharge';
        s.rechargePubId = pub.id;
        sent++;
      }
    }
    this.spawnRing(pub.x, pub.z, pub.radius, '#86efac', 0.85);
    this.addCallout(
      this.commander.x,
      3.1,
      this.commander.z,
      sent > 0 ? `${sent} TO ${pub.name.toUpperCase()}` : 'SQUAD HEALTHY',
      '#86efac',
    );
    this.audioCues.push({ kind: 'rally', intensity: 0.7 });
  }

  private spawnRing(x: number, z: number, maxRadius: number, color: string, duration: number): void {
    this.rings.push({
      id: this.visualIdCounter++,
      x,
      z,
      maxRadius,
      color,
      age: 0,
      duration,
    });
  }

  private addCallout(x: number, y: number, z: number, text: string, color: string): void {
    this.callouts.push({
      id: this.visualIdCounter++,
      x,
      y,
      z,
      text,
      color,
      age: 0,
      duration: 1.35,
    });
    if (this.callouts.length > 16) this.callouts.shift();
  }

  public getHudSnapshot(): GameHudSnapshot {
    const aliveAllies = this.soldiers.filter((s) => s.team === this.config.playerTeam && s.state.isAlive);
    const totalAllies = this.soldiers.filter((s) => s.team === this.config.playerTeam).length;
    const aliveEnemies = this.soldiers.filter((s) => s.team !== this.config.playerTeam && s.state.isAlive);
    const totalEnemies = this.soldiers.filter((s) => s.team !== this.config.playerTeam).length;
    const boss = this.soldiers.find((s) => s.archetype === 'boss' && s.state.isAlive);

    const frontCount = aliveAllies.filter((s) => s.role === FormationRole.Frontliner).length;
    const reachCount = aliveAllies.filter((s) => s.role === FormationRole.ReachSupport).length;
    const flankCount = aliveAllies.filter((s) => s.role === FormationRole.Flanker).length;

    const cqc: CqcTelemetrySnapshot = {
      squadId: this.config.squadArchetype,
      aliveCount: aliveAllies.length,
      frontCount,
      reachCount,
      flankCount,
      frontHits: this.frontHits,
      flankHits: this.flankHits,
      rearHits: this.rearHits,
      guardedHits: this.guardedHits,
      flankWrapPressure01: this.flankWrapPressure,
      pressureState: this.pressureState,
    };

    const skills: SkillCooldownSnapshot[] = [
      {
        key: 'Q',
        name: 'Cleave',
        roleHint: '3-Hit Combo · +10 Fury',
        cooldownRemaining: this.skillCd.cleave,
        cooldownMax: 0.42,
        cost: 0,
        canCast: this.skillCd.cleave <= 0,
      },
      {
        key: 'E',
        name: 'Breach Slam',
        roleHint: 'Launch & Break · 25 Fury',
        cooldownRemaining: this.skillCd.slam,
        cooldownMax: 4.2,
        cost: 25,
        canCast: this.skillCd.slam <= 0 && this.commanderFury >= 25,
      },
      {
        key: 'R',
        name: 'Banner Rally',
        roleHint: 'Heal & Morale · 20 Fury',
        cooldownRemaining: this.skillCd.rally,
        cooldownMax: 7.5,
        cost: 20,
        canCast: this.skillCd.rally <= 0 && this.commanderFury >= 20,
      },
      {
        key: 'F',
        name: 'Siege Volley',
        roleHint: 'Trebuchet · 35 Fury',
        cooldownRemaining: this.skillCd.volley,
        cooldownMax: 9.0,
        cost: 35,
        canCast: this.skillCd.volley <= 0 && this.commanderFury >= 35,
      },
      {
        key: 'Space',
        name: 'Dodge',
        roleHint: 'Roll · i-Frames',
        cooldownRemaining: this.skillCd.dodge,
        cooldownMax: 1.35,
        cost: 0,
        canCast: this.skillCd.dodge <= 0,
      },
    ];

    const anatPreview = [0, 1, 2, 3, 4, 5].map((z) => {
      const [start, end] = AnatomyCqcMap.zoneRange(z);
      let intact = 0;
      const total = end - start + 1;
      for (let i = start; i <= end; i++) {
        if (!this.commander.state.detached[i]) intact++;
      }
      return intact / total;
    });

    const detachedCmd = Array.from(this.commander.state.detached).filter((v) => v > 0).length;

    const legions = this.level.camps.map((camp) => {
      const members = this.soldiers.filter((s) => s.legionId === camp.id);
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
    const enemyGroups = this.level.camps.filter((c) => c.groupKind !== 'monster_group');
    const legionsDefeated = legions.filter(
      (l) => enemyGroups.some((e) => e.id === l.id) && l.defeated,
    ).length;
    const squadRecharging = aliveAllies.filter((s) => s.behavior === 'recharge' || s.behavior === 'resting').length;
    const destructiblesRemaining = this.level.props.filter((p) => !p.destroyed).length;

    const monsterGroupsDefeated = this.level.camps
      .filter((c) => c.groupKind === 'monster_group')
      .filter((c) => {
        const members = this.soldiers.filter((s) => s.legionId === c.id);
        return members.length > 0 && members.every((s) => !s.state.isAlive);
      }).length;
    const monsterGroupsTotal = this.level.camps.filter((c) => c.groupKind === 'monster_group').length;
    const scatteredAlive = aliveEnemies.filter((s) => (s.legionId ?? '').startsWith('scattered_')).length;
    const scatteredTotal = this.level.scatteredMonsters.length;
    const actSpec = getActSpec(this.story.currentAct);
    const storyProg = this.computeStoryProgress();
    const wpnDef = getWeaponDef(this.catalog.equippedWeaponId);

    const objectiveText = this.inStartingBase
      ? `${this.level.startingBase.name} · FULL RECHARGE ACTIVE`
      : `${actSpec.title} · ${storyProg.progress}/${storyProg.target} · ${actSpec.subtitle}`;

    return {
      phase: this.phase,
      wave: this.story.currentAct,
      maxWaves: this.maxWaves,
      riftTier: this.config.riftTier,
      elapsedSeconds: this.elapsedSeconds,
      commanderHp: Math.round(this.commander.hp),
      commanderMaxHp: Math.round(this.commander.maxHp),
      commanderGhostHp: Math.round(this.commanderGhostHp),
      commanderFury: Math.round(this.commanderFury),
      commanderMaxFury: this.commanderMaxFury,
      commanderX: this.commander.x,
      commanderZ: this.commander.z,
      commanderYaw: this.commander.yaw,
      commanderStrength: Math.round(this.commander.strength),
      commanderRecharging: this.commanderRecharging,
      commanderStaggered: this.commander.stagger > 0,
      commanderDetachedParts: detachedCmd,
      commanderAnatomyPreview: anatPreview,
      commanderModifiers: AnatomyCqcMap.computeModifiers(this.commander.state.detached),
      heroLevel: this.heroLevel,
      heroXp: Math.round(this.heroXp),
      heroXpNext: xpRequiredForLevel(this.heroLevel),
      upgrades: { ...this.upgrades },
      levelSeed: this.level.seed,
      levelName: this.level.name,
      biomeName: this.level.theme.name,
      wallMaxX: this.level.wallMaxX,
      gateZ: this.level.gateZ,
      gateHalfOpening: this.level.gateHalfOpening,
      destructiblesRemaining,
      destructiblesTotal: this.level.props.length,
      gateHp: Math.round(this.gateHp),
      gateMaxHp: this.gateMaxHp,
      gateBreached: this.gateBreached,
      bossHp: boss ? Math.round(boss.hp) : 0,
      bossMaxHp: boss ? Math.round(boss.maxHp) : 0,
      bossName: 'Rift Warden Malakor',
      bossActive: Boolean(boss),
      playerTeam: this.config.playerTeam,
      activeFormation: this.activeFormation,
      activeStance: this.activeStance,
      squadMorale01: this.squadMorale01,
      squadAlive: aliveAllies.length,
      squadMax: totalAllies,
      squadRecharging,
      enemyAlive: aliveEnemies.length,
      enemyMax: totalEnemies,
      kills: this.kills,
      partsDetached: this.partsDetached,
      scrap: Math.round(this.scrap),
      score: this.score,
      bestScore: Math.max(this.config.bestScore, this.score),
      objectiveText,
      legionsDefeated,
      legionsTotal: enemyGroups.length,
      legions,
      pubs: this.level.pubs,
      activeZoneName: this.inStartingBase
        ? `${this.level.startingBase.name} (Full Recharge)`
        : this.resolveDistrictName(this.commander.x, this.commander.z),
      ledgerCount: this.ledger.count,
      ledgerHeadHash: this.ledger.headHash,
      cqc,
      skills,
      nearbyLootCount: this.lootDrops.length,
      inventoryCount: this.collectedItems.length,
      lastEventText: this.lastEventText,
      lowGoreMode: this.config.lowGoreMode,
      drainedBatchLastFrame: this.drainedLastFrame,
      pendingFeedbackCount: this.feedback.count,
      minimapEntities: [
        { x: this.level.startingBase.x, z: this.level.startingBase.z, kind: 'pub' as const, label: 'Base Sanctum' },
        ...this.level.pubs.map((p) => ({ x: p.x, z: p.z, kind: 'pub' as const, label: p.name })),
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
        ...this.lootDrops.map((d) => ({ x: d.x, z: d.z, kind: 'loot' as const })),
      ],
      charge01: this.charge01,
      isCharging: this.isCharging,
      chargeDirX: this.chargeDirX,
      chargeDirZ: this.chargeDirZ,
      inStartingBase: this.inStartingBase,
      startingBase: this.level.startingBase,
      monsterGroupsDefeated,
      monsterGroupsTotal,
      scatteredAlive,
      scatteredTotal,
      restoreOrbsCount: this.restoreOrbs.length,
      telegraphCount: this.telegraphs.length,
      equippedWeaponId: this.catalog.equippedWeaponId,
      equippedWeaponName: wpnDef.name,
      unlockedWeapons: [...this.catalog.unlockedWeapons],
      ownedBonuses: [...this.catalog.ownedBonuses],
      catalogUpgradeRanks: { ...this.catalog.upgradeRanks },
      storyAct: this.story.currentAct,
      storyTitle: actSpec.title,
      storySubtitle: actSpec.subtitle,
      storySpeaker: actSpec.speaker,
      storyDialogue: actSpec.dialogue,
      storyObjective: actSpec.objectiveLabel,
      storyProgress: storyProg.progress,
      storyTarget: storyProg.target,
      storyCompletedActs: [...this.story.completedActs],
      storyCampaignComplete: this.story.campaignComplete,
      showActBanner: this.story.actBannerDismissed < this.story.currentAct,
      lastRestoreText: this.lastRestoreText,
    };
  }
}
