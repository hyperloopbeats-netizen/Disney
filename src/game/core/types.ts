// Core domain types faithfully ported from the BreachLedger Godot 4 / C# master bundle.

export enum TeamId {
  IronDawn = 0,
  AbyssalCrown = 1,
}

export enum DamageChannel {
  Slash = 0,
  Pierce = 1,
  Blunt = 2,
  Siege = 3,
}

export enum ElementalOverlay {
  None = 0,
  Bleed = 1,
  Scorch = 2,
  Frostbite = 3,
  VoidHex = 4,
}

export enum HitZone {
  Head = 0,
  Torso = 1,
  Arms = 2,
  Legs = 3,
  Banner = 4,
}

export enum AnatomyHitZone {
  Head = 0,
  Torso = 1,
  OffHandOrWeaponArm = 2,
  SwordArm = 3,
  Legs = 4,
  BannerRig = 5,
}

export enum GuardSector {
  Front = 0,
  Flank = 1,
  Rear = 2,
}

export enum FormationShape {
  ShieldWall = 0,
  Wedge = 1,
  Crescent = 2,
  Ring = 3,
}

export enum CombatStance {
  Advance = 0,
  Braced = 1,
  Charging = 2,
  Rally = 3,
}

export enum FormationRole {
  Frontliner = 0,
  ReachSupport = 1,
  Flanker = 2,
}

export enum LedgerEventType {
  UnitKilled = 1,
  PartDetached = 2,
  SquadRouted = 3,
  CheckpointSaved = 4,
  GateBreached = 5,
  LootBanked = 6,
}

export enum ImpactSurfaceKind {
  ArmorPlate = 0,
  ShieldSteel = 1,
  Flesh = 2,
  SiegeStone = 3,
}

export enum FlankPressureState {
  Clear = 'Clear',
  WrapLeft = 'WrapLeft',
  WrapRight = 'WrapRight',
  Surrounded = 'Surrounded',
}

export enum LootRarity {
  Common = 'Common',
  Magic = 'Magic',
  Rare = 'Rare',
  Legendary = 'Legendary',
  Mythic = 'Mythic',
}

export enum GearSlot {
  Weapon = 'Weapon',
  Armor = 'Armor',
  Relic = 'Relic',
  Banner = 'Banner',
}

export enum SquadArchetypeId {
  Shieldbearers = 'shieldbearers',
  PikeRetinue = 'pike_retinue',
  ShockRaiders = 'shock_raiders',
  BatteringRam = 'battering_ram',
  BallistaBattery = 'ballista_battery',
  SapperBreachers = 'sapper_breachers',
}

export enum CommanderClassId {
  BastionWarden = 'bastion_warden',
  HalberdVanguard = 'halberd_vanguard',
  Siegebreaker = 'siegebreaker',
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ShardId {
  x: number;
  y: number;
  epoch: number;
}

export function shardToString(s: ShardId): string {
  return `${s.x}:${s.y}@${s.epoch}`;
}

export interface HitPacket {
  attackerId: string;
  targetUnitId: string;
  shard: ShardId;
  hitZone: HitZone;
  channel: DamageChannel;
  baseDamage: number;
  armorPenetration01: number;
  impulseStrength: number;
  impulseDir: Vec3;
  tick: number;
}

export interface AnatomyPartSpec {
  partIndex: number;
  zone: AnatomyHitZone;
  guardCoverage01: number;
  reachPenaltyPerDetachMeters: number;
  speedPenaltyPerDetach01: number;
  damagePenaltyPerDetach01: number;
  moralePenaltyPerDetach01: number;
  poiseShockMult: number;
}

export interface SoldierState {
  unitId: string;
  templateId: string;
  currentShard: ShardId;
  loadoutScale: number;
  isAlive: boolean;
  hp: Float32Array;
  detached: Uint8Array;
}

export function createSoldierState(
  unitId: string,
  templateId: string,
  shard: ShardId,
  basePartHp = 100,
  loadoutScale = 1,
): SoldierState {
  const hp = new Float32Array(50);
  hp.fill(basePartHp);
  return {
    unitId,
    templateId,
    currentShard: shard,
    loadoutScale,
    isAlive: true,
    hp,
    detached: new Uint8Array(50),
  };
}

export interface CqcWeaponSpec {
  minRangeMeters: number;
  maxRangeMeters: number;
  arcDegrees: number;
  poiseDamage: number;
  guardBreakMult: number;
  flankMult: number;
  chargeMomentumBonus: number;
  detachChanceBonus01: number;
  spilloverRatio01: number;
}

export interface CqcDefenseState {
  defenderYawRad: number;
  guardArcDegrees: number;
  isBraced: boolean;
  isShieldWall: boolean;
  poiseCurrent: number;
  poiseMax: number;
  staggerRemainingSeconds: number;
}

export interface CqcResolution {
  partIndex: number;
  zone: AnatomyHitZone;
  sector: GuardSector;
  finalPartDamage: number;
  spilloverDamage: number;
  guardAbsorbed: number;
  nextPoise: number;
  nextStaggerSeconds: number;
  detachedPart: boolean;
  triggeredStagger: boolean;
  wasGuarded: boolean;
  suggestedFlash01: number;
}

export interface FormationSlotAssignment {
  slotIndex: number;
  role: FormationRole;
  localOffset: Vec3;
  yawTrimRad: number;
  guardArcScale: number;
  reachBonusMeters: number;
  flankPriority01: number;
}

export interface FormationSolveOptions {
  formation: FormationShape;
  stance: CombatStance;
  headcount: number;
  spacingMeters?: number;
  rowDepthMeters?: number;
  morale01?: number;
  hasEnemyContact?: boolean;
  enemyFrontWidthMeters?: number;
}

export interface ImpactFeedbackEvent {
  shard: ShardId;
  victimTeam: TeamId;
  worldPos: Vec3;
  normal: Vec3;
  incomingDir: Vec3;
  surface: ImpactSurfaceKind;
  wasGuarded: boolean;
  detachedPart: boolean;
  triggeredStagger: boolean;
  intensity01: number;
  tick: number;
}

export interface CqcTelemetrySnapshot {
  squadId: string;
  aliveCount: number;
  frontCount: number;
  reachCount: number;
  flankCount: number;
  frontHits: number;
  flankHits: number;
  rearHits: number;
  guardedHits: number;
  flankWrapPressure01: number;
  pressureState: FlankPressureState;
}

export interface GearAffix {
  id: string;
  label: string;
  statKey:
    | 'damagePct'
    | 'flankCritPct'
    | 'poiseBreakPct'
    | 'guardArcDeg'
    | 'reachMeters'
    | 'spilloverPct'
    | 'squadHpPct'
    | 'siegeMultPct';
  value: number;
}

export interface LootItem {
  id: string;
  name: string;
  slot: GearSlot;
  rarity: LootRarity;
  power: number;
  channel: DamageChannel;
  overlay: ElementalOverlay;
  affixes: GearAffix[];
  aspectId?: string;
}

export interface LegendaryAspect {
  id: string;
  name: string;
  slot: GearSlot;
  summary: string;
  squadEffect: string;
  accentHex: string;
  statBonus: {
    poiseShockReflect?: boolean;
    burningWedgeTrail?: boolean;
    bannerHealBonus?: number;
    reachPierceBonus?: number;
    siegeDetonationMult?: number;
    flankBleedPct?: number;
    shieldWallThorns?: number;
    rallyHastePct?: number;
    detachMoraleShock?: number;
    chargeArmorPen?: number;
    crescentWrapMult?: number;
    ringPoiseFloor?: number;
  };
}

export interface CommanderClassSpec {
  id: CommanderClassId;
  name: string;
  role: string;
  primaryChannel: DamageChannel;
  baseHp: number;
  baseFury: number;
  moveSpeed: number;
  cleaveDamage: number;
  cleaveRange: number;
  guardArcDeg: number;
  weaponSpec: CqcWeaponSpec;
  defaultSquad: SquadArchetypeId;
  summary: string;
}

export interface SquadArchetypeSpec {
  id: SquadArchetypeId;
  name: string;
  roleLabel: string;
  headcount: number;
  partHp: number;
  damage: number;
  poiseDamage: number;
  guardArcDeg: number;
  reachMeters: number;
  channel: DamageChannel;
  preferredFormation: FormationShape;
  siegeMult: number;
  summary: string;
}

export interface SkillCooldownSnapshot {
  key: string;
  name: string;
  roleHint: string;
  cooldownRemaining: number;
  cooldownMax: number;
  cost: number;
  canCast: boolean;
}

export interface WorldLootDrop {
  id: string;
  x: number;
  z: number;
  item: LootItem;
  age: number;
}

export interface FloatingCallout {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface RechargePub {
  id: string;
  name: string;
  kind: 'pub' | 'home' | 'lodge';
  x: number;
  z: number;
  radius: number;
}

export interface LegionSummary {
  id: string;
  name: string;
  x: number;
  z: number;
  alive: number;
  total: number;
  defeated: boolean;
}

export type SoldierBehaviorState = 'follow' | 'form' | 'fight' | 'recharge' | 'resting' | 'stationary';

export type SwingPhase = 'none' | 'windup' | 'strike' | 'recover';

export type EnemyArchetype =
  | 'shield'
  | 'pike'
  | 'raider'
  | 'siege'
  | 'archer'
  | 'mortar'
  | 'swarmer'
  | 'brute'
  | 'monster'
  | 'boss';

export type RestoreOrbKind = 'hero_heal' | 'unit_heal' | 'unit_count';

export interface RestoreOrbState {
  id: number;
  kind: RestoreOrbKind;
  x: number;
  z: number;
  amount: number;
  age: number;
  maxAge: number;
}

export interface TelegraphZoneState {
  id: number;
  x: number;
  z: number;
  radius: number;
  timer: number;
  duration: number;
  damage: number;
  kind: 'mortar' | 'slam' | 'enrage';
  sourceTeam: TeamId;
}

export interface StartingBaseDef {
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface ScatteredMonsterSpawn {
  id: string;
  x: number;
  z: number;
  variant: 'hound' | 'ghoul' | 'stalker' | 'imp' | 'brute';
}

export type UpgradeId =
  | 'hero_might'
  | 'hero_vitality'
  | 'hero_swiftness'
  | 'hero_poise'
  | 'troop_arms'
  | 'troop_armor'
  | 'troop_discipline'
  | 'troop_reinforce';

export interface UpgradeSpec {
  id: UpgradeId;
  group: 'hero' | 'troop';
  name: string;
  shortDesc: string;
  maxRank: number;
  baseCost: number;
  costStep: number;
}

export type UpgradeState = Record<UpgradeId, number>;

export type DestructiblePropKind = 'barrel' | 'crate' | 'barricade' | 'tent';

export interface DestructiblePropState {
  id: string;
  kind: DestructiblePropKind;
  x: number;
  z: number;
  rotY: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
}

export interface DestructionEvent {
  id: number;
  kind: DestructiblePropKind | 'gate' | 'launch';
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export interface LevelBiomeTheme {
  id: string;
  name: string;
  skyHex: string;
  fogHex: string;
  fogDensity: number;
  groundHex: string;
  roadHex: string;
  wallHex: string;
  capHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
  keyLightHex: string;
  moonLightHex: string;
  fireHex: string;
}

export interface LevelRoadSegment {
  width: number;
  length: number;
  x: number;
  z: number;
  rotY: number;
}

export interface LevelWallSegment {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  kind: 'low' | 'curtain';
}

export interface LevelCampDef {
  id: string;
  name: string;
  x: number;
  z: number;
  aggroRadius: number;
  shields: number;
  pikes: number;
  raiders: number;
  archers: number;
  mortars: number;
  swarmers: number;
  brutes: number;
  monsters?: number;
  groupKind?: 'enemy_group' | 'monster_group';
  hasBoss?: boolean;
}

export interface LevelBrazier {
  x: number;
  z: number;
  isPit: boolean;
  hasLight: boolean;
}

export interface GeneratedLevel {
  seed: number;
  name: string;
  theme: LevelBiomeTheme;
  mapHalfW: number;
  mapMinZ: number;
  mapMaxZ: number;
  gateZ: number;
  gateHalfOpening: number;
  wallMaxX: number;
  startingBase: StartingBaseDef;
  roads: LevelRoadSegment[];
  walls: LevelWallSegment[];
  pubs: RechargePub[];
  camps: LevelCampDef[];
  scatteredMonsters: ScatteredMonsterSpawn[];
  props: DestructiblePropState[];
  braziers: LevelBrazier[];
}

export interface MinimapEntityDto {
  x: number;
  z: number;
  kind: 'ally' | 'enemy' | 'boss' | 'loot' | 'pub' | 'legion';
  label?: string;
}

export interface GameHudSnapshot {
  phase: 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
  wave: number;
  maxWaves: number;
  riftTier: number;
  elapsedSeconds: number;
  commanderHp: number;
  commanderMaxHp: number;
  commanderGhostHp: number;
  commanderFury: number;
  commanderMaxFury: number;
  commanderX: number;
  commanderZ: number;
  commanderYaw: number;
  commanderStrength: number;
  commanderRecharging: boolean;
  commanderStaggered: boolean;
  commanderDetachedParts: number;
  commanderAnatomyPreview: number[]; // 6 zone integrity ratios 0..1
  commanderModifiers: AnatomyPartSpec;
  heroLevel: number;
  heroXp: number;
  heroXpNext: number;
  upgrades: UpgradeState;
  levelSeed: number;
  levelName: string;
  biomeName: string;
  wallMaxX: number;
  gateZ: number;
  gateHalfOpening: number;
  destructiblesRemaining: number;
  destructiblesTotal: number;
  gateHp: number;
  gateMaxHp: number;
  gateBreached: boolean;
  bossHp: number;
  bossMaxHp: number;
  bossName: string;
  bossActive: boolean;
  playerTeam: TeamId;
  activeFormation: FormationShape;
  activeStance: CombatStance;
  squadMorale01: number;
  squadAlive: number;
  squadMax: number;
  squadRecharging: number;
  enemyAlive: number;
  enemyMax: number;
  kills: number;
  partsDetached: number;
  scrap: number;
  score: number;
  bestScore: number;
  objectiveText: string;
  legionsDefeated: number;
  legionsTotal: number;
  legions: LegionSummary[];
  pubs: RechargePub[];
  activeZoneName: string;
  ledgerCount: number;
  ledgerHeadHash: string;
  cqc: CqcTelemetrySnapshot;
  skills: SkillCooldownSnapshot[];
  nearbyLootCount: number;
  inventoryCount: number;
  lastEventText: string;
  lowGoreMode: boolean;
  drainedBatchLastFrame: number;
  pendingFeedbackCount: number;
  minimapEntities: MinimapEntityDto[];
  // New systems: charge-swing, base, population counts, 50-item catalog, storyline
  charge01: number;
  isCharging: boolean;
  chargeDirX: number;
  chargeDirZ: number;
  inStartingBase: boolean;
  startingBase: StartingBaseDef;
  monsterGroupsDefeated: number;
  monsterGroupsTotal: number;
  scatteredAlive: number;
  scatteredTotal: number;
  restoreOrbsCount: number;
  telegraphCount: number;
  equippedWeaponId: string;
  equippedWeaponName: string;
  unlockedWeapons: string[];
  ownedBonuses: string[];
  catalogUpgradeRanks: Record<string, number>;
  storyAct: number;
  storyTitle: string;
  storySubtitle: string;
  storySpeaker: string;
  storyDialogue: string;
  storyObjective: string;
  storyProgress: number;
  storyTarget: number;
  storyCompletedActs: number[];
  storyCampaignComplete: boolean;
  showActBanner: boolean;
  lastRestoreText: string;
}

export interface PersistedLedgerSave {
  version: number;
  playerTeam: TeamId;
  commanderClass: CommanderClassId;
  squadArchetype: SquadArchetypeId;
  equippedAspects: string[];
  equippedGear: Partial<Record<GearSlot, LootItem>>;
  inventory: LootItem[];
  scrap: number;
  heroLevel: number;
  heroXp: number;
  upgrades: UpgradeState;
  catalog?: {
    unlockedWeapons: string[];
    equippedWeaponId: string;
    ownedBonuses: string[];
    upgradeRanks: Record<string, number>;
  };
  story?: {
    currentAct: number;
    completedActs: number[];
    actBannerDismissed: number;
    campaignComplete: boolean;
  };
  levelSeed: number;
  bestScore: number;
  highestRift: number;
  ledgerHeadHash: string;
  ledgerCount: number;
  lastCheckpointPayload: string;
  lastCheckpointDigest: string;
  /** Ledger chain head when the last checkpoint was committed. */
  lastCheckpointHead?: string;
  /** Player settings. Missing on older saves; see storage.ts for defaults. */
  graphicsQuality?: GraphicsQuality;
  volume?: number;
  keyBindings?: Record<string, string>;
  tutorialDone?: boolean;
  updatedAt: string;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';
