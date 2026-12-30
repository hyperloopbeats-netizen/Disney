// Complete Content Pack & Design Documentation Spec for BreachLedger:
// 3 Commander Classes, 6 Squad Types, 12 Legendary Aspects, Affix Pools,
// Loot Generator, GDD Balancing Sheet, Blueprint & Audio/VFX Cue Sheet.

import {
  CommanderClassId,
  CommanderClassSpec,
  DamageChannel,
  ElementalOverlay,
  FormationShape,
  GearAffix,
  GearSlot,
  LegendaryAspect,
  LootItem,
  LootRarity,
  SquadArchetypeId,
  SquadArchetypeSpec,
} from './types';

export const COMMANDER_CLASSES: CommanderClassSpec[] = [
  {
    id: CommanderClassId.BastionWarden,
    name: 'Bastion Warden',
    role: 'Shield-Wall Anchor · Counter-Shock',
    primaryChannel: DamageChannel.Blunt,
    baseHp: 560,
    baseFury: 100,
    moveSpeed: 6.8,
    cleaveDamage: 46,
    cleaveRange: 3.4,
    guardArcDeg: 165,
    weaponSpec: {
      minRangeMeters: 0.5,
      maxRangeMeters: 3.4,
      arcDegrees: 125,
      poiseDamage: 28,
      guardBreakMult: 1.35,
      flankMult: 1.35,
      chargeMomentumBonus: 0.25,
      detachChanceBonus01: 0.22,
      spilloverRatio01: 0.3,
    },
    defaultSquad: SquadArchetypeId.Shieldbearers,
    summary:
      'Towers behind interlocking iron. Excels at absorbing front arcs, snapping enemy poise, and reflecting shockwaves through ShieldWall retinues.',
  },
  {
    id: CommanderClassId.HalberdVanguard,
    name: 'Halberd Vanguard',
    role: 'Reach Executioner · Flank Harvester',
    primaryChannel: DamageChannel.Pierce,
    baseHp: 460,
    baseFury: 110,
    moveSpeed: 7.7,
    cleaveDamage: 58,
    cleaveRange: 4.5,
    guardArcDeg: 125,
    weaponSpec: {
      minRangeMeters: 0.8,
      maxRangeMeters: 4.5,
      arcDegrees: 145,
      poiseDamage: 22,
      guardBreakMult: 1.15,
      flankMult: 1.75,
      chargeMomentumBonus: 0.55,
      detachChanceBonus01: 0.38,
      spilloverRatio01: 0.42,
    },
    defaultSquad: SquadArchetypeId.PikeRetinue,
    summary:
      'Sweeping polearm arcs punish exposed flanks and sever limbs across multiple ranks. Boosts ReachSupport piercing and Shock Raider momentum.',
  },
  {
    id: CommanderClassId.Siegebreaker,
    name: 'Siegebreaker',
    role: 'Gate Cracker · Sunder Bruiser',
    primaryChannel: DamageChannel.Siege,
    baseHp: 520,
    baseFury: 120,
    moveSpeed: 6.4,
    cleaveDamage: 66,
    cleaveRange: 3.8,
    guardArcDeg: 140,
    weaponSpec: {
      minRangeMeters: 0.6,
      maxRangeMeters: 3.8,
      arcDegrees: 118,
      poiseDamage: 38,
      guardBreakMult: 1.75,
      flankMult: 1.45,
      chargeMomentumBonus: 0.4,
      detachChanceBonus01: 0.46,
      spilloverRatio01: 0.55,
    },
    defaultSquad: SquadArchetypeId.SapperBreachers,
    summary:
      'Wields a furnace-weighted maul forged to crack timber gates, shatter tower shields, and amplify trebuchet and sapper detonations.',
  },
];

export const SQUAD_ARCHETYPES: SquadArchetypeSpec[] = [
  {
    id: SquadArchetypeId.Shieldbearers,
    name: 'Iron Shieldbearers',
    roleLabel: 'Frontliner · Anti-Volley',
    headcount: 16,
    partHp: 95,
    damage: 16,
    poiseDamage: 14,
    guardArcDeg: 155,
    reachMeters: 2.3,
    channel: DamageChannel.Blunt,
    preferredFormation: FormationShape.ShieldWall,
    siegeMult: 0.9,
    summary: 'Heavy tower shields with high front-arc mitigation and brace stability.',
  },
  {
    id: SquadArchetypeId.PikeRetinue,
    name: 'Pike Retinue',
    roleLabel: 'ReachSupport · Anti-Charge',
    headcount: 16,
    partHp: 78,
    damage: 21,
    poiseDamage: 16,
    guardArcDeg: 120,
    reachMeters: 3.6,
    channel: DamageChannel.Pierce,
    preferredFormation: FormationShape.ShieldWall,
    siegeMult: 0.75,
    summary: 'Extended ReachBonusMeters for second-rank poking and anti-charge bracing.',
  },
  {
    id: SquadArchetypeId.ShockRaiders,
    name: 'Shock Raiders',
    roleLabel: 'Flanker · Charge Momentum',
    headcount: 14,
    partHp: 72,
    damage: 24,
    poiseDamage: 18,
    guardArcDeg: 105,
    reachMeters: 2.5,
    channel: DamageChannel.Slash,
    preferredFormation: FormationShape.Wedge,
    siegeMult: 0.95,
    summary: 'Rapid wing wrap units with devastating flank and rear damage multipliers.',
  },
  {
    id: SquadArchetypeId.BatteringRam,
    name: 'Battering Ram Crew',
    roleLabel: 'SiegeCrew · Gate Breaker',
    headcount: 12,
    partHp: 112,
    damage: 20,
    poiseDamage: 30,
    guardArcDeg: 145,
    reachMeters: 2.6,
    channel: DamageChannel.Siege,
    preferredFormation: FormationShape.Wedge,
    siegeMult: 2.6,
    summary: 'Iron-clad siege engineers that shatter outer gates and braced ShieldWalls.',
  },
  {
    id: SquadArchetypeId.BallistaBattery,
    name: 'Ballista Battery',
    roleLabel: 'ReachSupport · Armor Piercing',
    headcount: 12,
    partHp: 68,
    damage: 26,
    poiseDamage: 19,
    guardArcDeg: 95,
    reachMeters: 4.4,
    channel: DamageChannel.Pierce,
    preferredFormation: FormationShape.Crescent,
    siegeMult: 1.55,
    summary: 'Long-reach torsion bolts that puncture front plate and focus banners.',
  },
  {
    id: SquadArchetypeId.SapperBreachers,
    name: 'Sapper Breachers',
    roleLabel: 'SiegeCrew · Demolition',
    headcount: 14,
    partHp: 82,
    damage: 28,
    poiseDamage: 26,
    guardArcDeg: 110,
    reachMeters: 2.8,
    channel: DamageChannel.Siege,
    preferredFormation: FormationShape.Ring,
    siegeMult: 2.2,
    summary: 'Black-powder breaching charges trigger stagger spikes and Scorch trails.',
  },
];

export const LEGENDARY_ASPECTS: LegendaryAspect[] = [
  {
    id: 'aegis_rebound',
    name: 'Aspect of the Iron Echo',
    slot: GearSlot.Armor,
    summary: 'ShieldWall parries reflect a concussive shockwave.',
    squadEffect: 'Frontliners deal +14 poise shock and pulse back when blocking front arcs.',
    accentHex: '#e0a751',
    statBonus: { poiseShockReflect: true, shieldWallThorns: 12 },
  },
  {
    id: 'ashen_wedge',
    name: 'Aspect of the Furnace Wedge',
    slot: GearSlot.Weapon,
    summary: 'Wedge charges leave scorched ember trails.',
    squadEffect: 'Charging units gain +22% armor penetration and ignite ground strikes.',
    accentHex: '#f97316',
    statBonus: { burningWedgeTrail: true, chargeArmorPen: 0.22 },
  },
  {
    id: 'banner_mender',
    name: 'Aspect of the Unbroken Standard',
    slot: GearSlot.Banner,
    summary: 'Banner Rally restores integrity to damaged squads.',
    squadEffect: 'Rally heals +32% more vitality and grants +18% movement speed.',
    accentHex: '#eab308',
    statBonus: { bannerHealBonus: 0.32, rallyHastePct: 18 },
  },
  {
    id: 'long_iron',
    name: 'Aspect of the Third Rank',
    slot: GearSlot.Weapon,
    summary: 'ReachSupport attacks pierce deeper into enemy guards.',
    squadEffect: 'Reach slots gain +0.9m effective reach and +20% penetration.',
    accentHex: '#38bdf8',
    statBonus: { reachPierceBonus: 0.2 },
  },
  {
    id: 'siege_catechism',
    name: 'Aspect of Cracked Bastions',
    slot: GearSlot.Relic,
    summary: 'Siege damage fractures gate beams and tower shields.',
    squadEffect: '+45% Siege damage against gates and braced ShieldWalls.',
    accentHex: '#fb923c',
    statBonus: { siegeDetonationMult: 1.45 },
  },
  {
    id: 'reaper_flank',
    name: 'Aspect of the Crimson Wrap',
    slot: GearSlot.Weapon,
    summary: 'Flank and Rear hits inflict bleeding spillover.',
    squadEffect: '+28% flank damage and extra spillover into Torso core.',
    accentHex: '#ef4444',
    statBonus: { flankBleedPct: 28 },
  },
  {
    id: 'dread_sever',
    name: 'Aspect of the Severed Crest',
    slot: GearSlot.Relic,
    summary: 'Detached enemy anatomy parts shock squad morale.',
    squadEffect: 'Every part detachment drains an additional 6% enemy morale.',
    accentHex: '#c084fc',
    statBonus: { detachMoraleShock: 0.06 },
  },
  {
    id: 'crescent_jaws',
    name: 'Aspect of Closing Jaws',
    slot: GearSlot.Banner,
    summary: 'Crescent formations accelerate flank-wrap encirclement.',
    squadEffect: '+25% flank damage while in Crescent formation.',
    accentHex: '#f59e0b',
    statBonus: { crescentWrapMult: 1.25 },
  },
  {
    id: 'ring_bulwark',
    name: 'Aspect of the Oath Ring',
    slot: GearSlot.Armor,
    summary: 'Ring formations resist stagger from all sectors.',
    squadEffect: 'Sets a minimum poise stability floor (+35 max poise) in Ring.',
    accentHex: '#94a3b8',
    statBonus: { ringPoiseFloor: 35 },
  },
  {
    id: 'thunder_brace',
    name: 'Aspect of the Anvil Brace',
    slot: GearSlot.Armor,
    summary: 'Braced soldiers return blunt trauma to chargers.',
    squadEffect: 'Deals 16 reflected Blunt damage against attackers inside front guard.',
    accentHex: '#cbd5e1',
    statBonus: { shieldWallThorns: 16 },
  },
  {
    id: 'black_powder_sigil',
    name: 'Aspect of Salt & Brimstone',
    slot: GearSlot.Relic,
    summary: 'Artillery volleys drop molten ember clusters.',
    squadEffect: '+30% Volley radius damage and heavy Siege poise break.',
    accentHex: '#ea580c',
    statBonus: { siegeDetonationMult: 1.3 },
  },
  {
    id: 'dawn_trumpet',
    name: 'Aspect of the First Horn',
    slot: GearSlot.Banner,
    summary: 'Charge commands double rally haste briefly.',
    squadEffect: '+22% sprint surge when issuing Charging or Rally orders.',
    accentHex: '#fde047',
    statBonus: { rallyHastePct: 22 },
  },
];

const AFFIX_POOL: Array<Omit<GearAffix, 'id' | 'value'> & { min: number; max: number }> = [
  { label: 'Damage', statKey: 'damagePct', min: 6, max: 22 },
  { label: 'Flank Crit', statKey: 'flankCritPct', min: 8, max: 28 },
  { label: 'Poise Break on Brace', statKey: 'poiseBreakPct', min: 10, max: 30 },
  { label: 'Guard Arc', statKey: 'guardArcDeg', min: 6, max: 18 },
  { label: 'ReachBonus', statKey: 'reachMeters', min: 0.2, max: 0.8 },
  { label: 'Spillover to Core', statKey: 'spilloverPct', min: 8, max: 24 },
  { label: 'Warband Vitality', statKey: 'squadHpPct', min: 8, max: 25 },
  { label: 'Siege Lethality', statKey: 'siegeMultPct', min: 12, max: 36 },
];

const ITEM_BASES: Record<GearSlot, string[]> = {
  [GearSlot.Weapon]: ['Halberd of the Breach', 'Siege Maul', 'Sun-Iron Cleaver', 'Pike of Ashes'],
  [GearSlot.Armor]: ['Bastion Cuirass', 'Riveted Rampart Plate', 'Cinder Brigandine', 'Crown-Guard Hauberk'],
  [GearSlot.Relic]: ['Sundered Signet', 'Ember Thurible', 'Iron Oath Tablet', 'Warden Hourglass'],
  [GearSlot.Banner]: ['Standard of Dawn', 'Pennant of the Breach', 'Iron-Threaded Gonfalon', 'Abyssal Fang'],
};

const RARITY_PREFIX: Record<LootRarity, string> = {
  [LootRarity.Common]: 'Worn',
  [LootRarity.Magic]: 'Tempered',
  [LootRarity.Rare]: 'Masterforged',
  [LootRarity.Legendary]: 'Gilded',
  [LootRarity.Mythic]: 'Sovereign',
};

export const RARITY_COLOR: Record<LootRarity, string> = {
  [LootRarity.Common]: '#a3a8b3',
  [LootRarity.Magic]: '#60a5fa',
  [LootRarity.Rare]: '#facc15',
  [LootRarity.Legendary]: '#f59e0b',
  [LootRarity.Mythic]: '#c084fc',
};

function detRand(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0xffffffff;
}

export function generateDeterministicLoot(seed: number, riftTier = 1, forceMinRarity?: LootRarity): LootItem {
  const rRoll = detRand(seed + 11);
  let rarity = LootRarity.Common;
  if (rRoll > 0.94) rarity = LootRarity.Mythic;
  else if (rRoll > 0.78) rarity = LootRarity.Legendary;
  else if (rRoll > 0.50) rarity = LootRarity.Rare;
  else if (rRoll > 0.22) rarity = LootRarity.Magic;

  const order = [
    LootRarity.Common,
    LootRarity.Magic,
    LootRarity.Rare,
    LootRarity.Legendary,
    LootRarity.Mythic,
  ];
  if (forceMinRarity && order.indexOf(rarity) < order.indexOf(forceMinRarity)) {
    rarity = forceMinRarity;
  }

  const slots = [GearSlot.Weapon, GearSlot.Armor, GearSlot.Relic, GearSlot.Banner];
  const slot = slots[Math.floor(detRand(seed + 23) * slots.length)];
  const bases = ITEM_BASES[slot];
  const baseName = bases[Math.floor(detRand(seed + 37) * bases.length)];
  const name = `${RARITY_PREFIX[rarity]} ${baseName}`;

  const channels = [DamageChannel.Slash, DamageChannel.Pierce, DamageChannel.Blunt, DamageChannel.Siege];
  const overlays = [
    ElementalOverlay.None,
    ElementalOverlay.Bleed,
    ElementalOverlay.Scorch,
    ElementalOverlay.Frostbite,
    ElementalOverlay.VoidHex,
  ];

  const rarityMult = 1 + order.indexOf(rarity) * 0.28 + (riftTier - 1) * 0.14;
  const affixCount = Math.min(4, 1 + order.indexOf(rarity));
  const affixes: GearAffix[] = [];
  const used = new Set<number>();
  for (let i = 0; i < affixCount; i++) {
    let idx = Math.floor(detRand(seed + 53 + i * 19) * AFFIX_POOL.length);
    while (used.has(idx)) idx = (idx + 1) % AFFIX_POOL.length;
    used.add(idx);
    const spec = AFFIX_POOL[idx];
    const t = detRand(seed + 97 + i * 31);
    const rawVal = (spec.min + (spec.max - spec.min) * t) * (0.75 + order.indexOf(rarity) * 0.2);
    affixes.push({
      id: `${spec.statKey}_${i}`,
      label: spec.label,
      statKey: spec.statKey,
      value: spec.statKey === 'reachMeters' ? Number(rawVal.toFixed(1)) : Math.round(rawVal),
    });
  }

  let aspectId: string | undefined;
  if (rarity === LootRarity.Legendary || rarity === LootRarity.Mythic) {
    const matching = LEGENDARY_ASPECTS.filter((a) => a.slot === slot);
    const pool = matching.length > 0 ? matching : LEGENDARY_ASPECTS;
    aspectId = pool[Math.floor(detRand(seed + 131) * pool.length)].id;
  }

  return {
    id: `loot_${seed}_${slot}`,
    name,
    slot,
    rarity,
    power: Math.round(42 * rarityMult),
    channel: channels[Math.floor(detRand(seed + 71) * channels.length)],
    overlay:
      rarity === LootRarity.Common
        ? ElementalOverlay.None
        : overlays[1 + Math.floor(detRand(seed + 83) * (overlays.length - 1))],
    affixes,
    aspectId,
  };
}

export function getStarterInventory(): LootItem[] {
  return [
    generateDeterministicLoot(101, 1, LootRarity.Legendary),
    generateDeterministicLoot(202, 1, LootRarity.Rare),
    generateDeterministicLoot(303, 1, LootRarity.Mythic),
  ];
}

export function getCommanderClass(id: CommanderClassId): CommanderClassSpec {
  return COMMANDER_CLASSES.find((c) => c.id === id) ?? COMMANDER_CLASSES[0];
}

export function getSquadArchetype(id: SquadArchetypeId): SquadArchetypeSpec {
  return SQUAD_ARCHETYPES.find((s) => s.id === id) ?? SQUAD_ARCHETYPES[0];
}

export function getAspectById(id?: string): LegendaryAspect | undefined {
  return id ? LEGENDARY_ASPECTS.find((a) => a.id === id) : undefined;
}

// ============================================================================
// GDD, BALANCING SHEET, ENGINE BLUEPRINT & CUE SHEET DATA
// ============================================================================
export const GDD_FORMULAS = [
  {
    name: 'Raw Sector Damage',
    formula: 'BaseDmg × SectorMult(1.0 / Flank / Flank×1.25) × StaggerVuln(1.28) × ChargeScale',
    notes: 'Rear attacks spike poise damage by 1.45× and bypass front guard arcs completely.',
  },
  {
    name: 'Front Guard Mitigation',
    formula: 'clamp((PartGuard01 + StanceBonus) × ChannelFactor × (1 - EffPen×0.65) / GuardBreak, 0, 0.85)',
    notes: 'ChannelFactor: Slash 0.85 · Pierce 0.72 · Blunt 0.35 · Siege 0.20.',
  },
  {
    name: 'Anatomy Spillover',
    formula: 'Spillover = max(0, PostGuardDmg - PartHp) × clamp(SpilloverRatio01, 0, 0.75)',
    notes: 'Excess limb/shield damage bleeds into Torso Core slot 6.',
  },
  {
    name: 'Deterministic Detach Roll',
    formula: 'Roll01 = (FNV1a(UnitId, PartIndex, Tick) & 0xFFFF) / 65535 <= DetachScore',
    notes: 'Replay-identical across headless tests, checkpoints, and multiplayer verification.',
  },
  {
    name: 'Poise Break & Stagger',
    formula: 'PoiseGain = (WeaponPoise + GuardAbsorbed×0.35) × PartPoiseMult × SectorPoiseMult',
    notes: 'Exceeding PoiseMax resets poise to 0 and forces a 1.15s stagger vulnerability window.',
  },
];

export const TTK_TABLE = [
  { matchup: 'Commander vs. Trash Soldier', targetTtk: '1.2 – 2.0 s', notes: '1 cleave + follow-up or 1 flank thrust' },
  { matchup: 'Commander vs. Braced Shieldbearer', targetTtk: '4.0 – 6.5 s', notes: 'Encourages Blunt, Siege slam, or flanking wrap' },
  { matchup: 'Shock Raiders vs. Flanked Pike', targetTtk: '2.4 – 3.5 s', notes: 'Wrap bonus triggers morale cascade' },
  { matchup: 'Battering Ram / Artillery vs. Gate', targetTtk: '22 – 35 s', notes: 'Siege channel grants +0.40 armor pen & 2.2–2.6× mult' },
  { matchup: 'Warband + Commander vs. Siege Lord', targetTtk: '45 – 70 s', notes: 'Break armor plates to open 1.28× stagger windows' },
];

export const SIEGE_DAMAGE_TABLE = [
  { channel: 'Slash', effectivePen: '+0.00', guardFactor: '0.85', gateMult: '0.50×', bestUse: 'Unarmored flanks, raider cleaves' },
  { channel: 'Pierce', effectivePen: '+0.20', guardFactor: '0.72', gateMult: '0.65×', bestUse: 'Pike reach ranks, anti-charge, armor slits' },
  { channel: 'Blunt', effectivePen: '+0.12', guardFactor: '0.35', gateMult: '1.25×', bestUse: 'Crushing ShieldWall poise and plates' },
  { channel: 'Siege', effectivePen: '+0.40', guardFactor: '0.20', gateMult: '2.60×', bestUse: 'Outer gates, barricades, braced bastions' },
];

export const GODOT_BLUEPRINT = {
  folderTree: `res://breachledger/
├── core/
│   ├── LedgerKernel.cs          # SHA-256 hash chain + checkpoint verification
│   ├── ShardTypes.cs            # ShardId, HitPacket, TeamId, DamageChannel
│   └── FixedTickScheduler.cs    # 60 Hz Input→Buffs→Form→Query→Combat→Rout→Check
├── units/
│   ├── SoldierState.cs          # 50-part HP Float[] + Detached Bool[]
│   └── AnatomyRigBinder.cs      # Visual detach hooks for Head/Arms/Legs/Banner
├── combat/
│   ├── AnatomyCqcMap.cs         # 0–49 guard coverage & cripple modifiers
│   ├── CqcDamageSolver.cs       # Sector, guard, spillover, poise, detach roll
│   └── ImpactFeedbackBuffer.cs  # Bounded ring buffer + DrainBatch(48)
├── nav/
│   └── FormationRoleSolver.cs   # ShieldWall / Wedge / Crescent / Ring quotas
├── vfx/
│   ├── BloodSplatterPool.cs     # MultiMesh ground quads + Decal ring (24)
│   ├── SparkBurstPool.cs        # Velocity-stretched MultiMesh sparks (1024)
│   └── shaders/
│       ├── blood_aging.gdshader # Wet-to-dried roughness & darken over age
│       └── spark_streak.gdshader# Velocity-aligned additive ember streak
├── ui/
│   └── CqcTacticalHudController.cs # Front/Reach/Flank + sector hits + Wrap %
└── tests/
    └── BreachLedgerMasterHarnesses.cs`,
  collisionLayers: [
    { layer: '1', name: 'WorldStatic', masks: 'Ground, citadel masonry, destructible gates, ramps' },
    { layer: '2', name: 'IronDawnBody', masks: 'Player warband hurtboxes & steering separation' },
    { layer: '3', name: 'AbyssalBody', masks: 'Enemy warband hurtboxes & Boss armor plates' },
    { layer: '4', name: 'MeleeSweep', masks: 'Transient weapon arc queries → emit HitPacket' },
    { layer: '5', name: 'SiegeProjectile', masks: 'Trebuchet boulders, ballista bolts, breaching charges' },
    { layer: '6', name: 'LootInteract', masks: 'Dropped ARPG relic beams & banner capture zones' },
  ],
  siegeMapFlow: [
    'Phase 1 — Outer Approach (0–45s): Advance from IronDawn camp along torch-lit causeway, dodge volley telegraphs, crack the Outer Timber Gate with Siege Slam / Artillery / Ram.',
    'Phase 2 — Courtyard Breach (45–95s): Gate shatters into debris. Enemy Flankers attempt left/right wrap on your exposed squad; rotate Crescent/Ring or push Wedge through the choke.',
    'Phase 3 — Siege Lord Confrontation (95–160s): Rift Warden Dreadnought emerges with breakable armor plates, telegraphed cleave cones, and summon banner. Slay the Warden to commit the final SHA-256 ledger checkpoint.',
  ],
};

export const AUDIO_VFX_CUES = [
  { event: 'Shield Steel Parry', vfx: '14 gold-white velocity sparks, 0.25–0.45 flash', audio: 'Metallic bandpass clang (920–1380 Hz ±8%)' },
  { event: 'Armor Plate Crit / Detach', vfx: '10 orange sparks + pooled blood quad + detached debris', audio: 'Low iron crunch + brief 45ms hitstop' },
  { event: 'Siege Stone / Gate Hit', vfx: '16 ember streaks + masonry dust + trauma shake', audio: 'Sub-bass boom (62 Hz sweep) + splinter crack' },
  { event: 'Banner Rally Cast', vfx: 'Expanding golden aura ring around squad centroid', audio: 'Warm brass fifth chord (D3 + A3 + D4)' },
  { event: 'Legendary / Mythic Drop', vfx: 'Tall amber/violet vertical light beam + floor sigil', audio: 'Crystalline harmonic bell chime' },
  { event: 'Boss Cleave Telegraph', vfx: 'Expanding crimson ground sector cone (0.7s windup)', audio: 'Low war-horn drone rising in pitch' },
];
