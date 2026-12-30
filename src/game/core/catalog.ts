// Complete 50-entry Armory, Bonuses & Upgrades Catalog for BreachLedger.
// 16 Weapons + 17 Passive Bonuses + 17 Ranked Upgrades = 50 distinct, gameplay-wired entries!

import { DamageChannel, ElementalOverlay } from './types';

export type CatalogCategory = 'weapon' | 'bonus' | 'upgrade';

export interface WeaponDef {
  id: string;
  name: string;
  category: 'weapon';
  tier: 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
  cost: number;
  damageMult: number;
  strengthBonus: number;
  reachBonus: number;
  swingSpeedMult: number;
  chargeSpeedMult: number;
  poiseBreakMult: number;
  channel: DamageChannel;
  overlay: ElementalOverlay;
  shortDesc: string;
  bladeHex: string;
}

export interface BonusDef {
  id: string;
  name: string;
  category: 'bonus';
  tier: 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';
  cost: number;
  shortDesc: string;
  stats: {
    heroDmgPct?: number;
    heroHpFlat?: number;
    heroStrength?: number;
    heroMovePct?: number;
    heroLifestealPct?: number;
    chargeDmgPct?: number;
    troopDmgPct?: number;
    troopHpPct?: number;
    troopGuardDeg?: number;
    troopMovePct?: number;
    troopReinforceFlat?: number;
    postKillOrbRatePct?: number;
    sunderBonusPct?: number;
    moraleFloor?: number;
    baseRechargeMult?: number;
    scrapGainPct?: number;
    xpGainPct?: number;
  };
}

export interface CatalogUpgradeDef {
  id: string;
  name: string;
  category: 'upgrade';
  group: 'hero' | 'troop';
  maxRank: number;
  baseCost: number;
  costStep: number;
  shortDesc: string;
  statsPerRank: {
    heroDmgPct?: number;
    heroHpFlat?: number;
    heroStrength?: number;
    heroMovePct?: number;
    heroSwingPct?: number;
    heroPoise?: number;
    heroGuardDeg?: number;
    chargeSpeedPct?: number;
    troopDmgPct?: number;
    troopHpPct?: number;
    troopStrength?: number;
    troopGuardDeg?: number;
    troopMovePct?: number;
    troopHealPct?: number;
    troopReinforce?: number;
    sunderPct?: number;
    orbRestorePct?: number;
  };
}

export const CATALOG_WEAPONS: WeaponDef[] = [
  { id: 'wpn_iron_halberd', name: 'Iron Halberd', category: 'weapon', tier: 'Common', cost: 0, damageMult: 1.0, strengthBonus: 0, reachBonus: 0, swingSpeedMult: 1.0, chargeSpeedMult: 1.0, poiseBreakMult: 1.0, channel: DamageChannel.Slash, overlay: ElementalOverlay.None, shortDesc: 'Balanced militia polearm', bladeHex: '#9aa4b2' },
  { id: 'wpn_breach_axe', name: 'Breach Axe', category: 'weapon', tier: 'Common', cost: 40, damageMult: 1.18, strengthBonus: 14, reachBonus: 0.1, swingSpeedMult: 0.94, chargeSpeedMult: 1.08, poiseBreakMult: 1.25, channel: DamageChannel.Blunt, overlay: ElementalOverlay.None, shortDesc: 'Heavy axe built to shatter shields', bladeHex: '#b4bcc8' },
  { id: 'wpn_ash_pike', name: 'Ashwood Longpike', category: 'weapon', tier: 'Common', cost: 45, damageMult: 1.08, strengthBonus: 8, reachBonus: 0.95, swingSpeedMult: 1.02, chargeSpeedMult: 1.0, poiseBreakMult: 1.05, channel: DamageChannel.Pierce, overlay: ElementalOverlay.None, shortDesc: 'Extended reach thrusts past spear walls', bladeHex: '#cbd5e1' },
  { id: 'wpn_ward_hammer', name: 'Bastion Warhammer', category: 'weapon', tier: 'Rare', cost: 85, damageMult: 1.26, strengthBonus: 26, reachBonus: 0.15, swingSpeedMult: 0.9, chargeSpeedMult: 1.12, poiseBreakMult: 1.55, channel: DamageChannel.Blunt, overlay: ElementalOverlay.None, shortDesc: 'Launches enemies far with crushing knockback', bladeHex: '#94a3b8' },
  { id: 'wpn_crimson_glaive', name: 'Crimson Glaive', category: 'weapon', tier: 'Rare', cost: 95, damageMult: 1.32, strengthBonus: 16, reachBonus: 0.65, swingSpeedMult: 1.1, chargeSpeedMult: 1.1, poiseBreakMult: 1.15, channel: DamageChannel.Slash, overlay: ElementalOverlay.Bleed, shortDesc: 'Fast bleeding arcs across wide crowds', bladeHex: '#dc2626' },
  { id: 'wpn_ember_cleaver', name: 'Ember Cleaver', category: 'weapon', tier: 'Rare', cost: 110, damageMult: 1.36, strengthBonus: 22, reachBonus: 0.35, swingSpeedMult: 1.0, chargeSpeedMult: 1.18, poiseBreakMult: 1.3, channel: DamageChannel.Slash, overlay: ElementalOverlay.Scorch, shortDesc: 'Superheated edge ignites charged blows', bladeHex: '#f97316' },
  { id: 'wpn_frost_bardiche', name: 'Frostbite Bardiche', category: 'weapon', tier: 'Rare', cost: 120, damageMult: 1.38, strengthBonus: 20, reachBonus: 0.5, swingSpeedMult: 0.98, chargeSpeedMult: 1.14, poiseBreakMult: 1.32, channel: DamageChannel.Slash, overlay: ElementalOverlay.Frostbite, shortDesc: 'Chills large monsters and slows charges', bladeHex: '#38bdf8' },
  { id: 'wpn_siege_maul', name: 'Citadel Siege Maul', category: 'weapon', tier: 'Epic', cost: 165, damageMult: 1.52, strengthBonus: 38, reachBonus: 0.3, swingSpeedMult: 0.86, chargeSpeedMult: 1.25, poiseBreakMult: 1.85, channel: DamageChannel.Siege, overlay: ElementalOverlay.Scorch, shortDesc: 'Demolishes gates, barricades, and armor', bladeHex: '#fb923c' },
  { id: 'wpn_sun_partizan', name: 'Sunforged Partizan', category: 'weapon', tier: 'Epic', cost: 175, damageMult: 1.48, strengthBonus: 28, reachBonus: 0.85, swingSpeedMult: 1.08, chargeSpeedMult: 1.2, poiseBreakMult: 1.4, channel: DamageChannel.Pierce, overlay: ElementalOverlay.Scorch, shortDesc: 'Radiant polearm empowering charge swings', bladeHex: '#fbbf24' },
  { id: 'wpn_abyss_scythe', name: 'Abyssal Warscythe', category: 'weapon', tier: 'Epic', cost: 190, damageMult: 1.58, strengthBonus: 26, reachBonus: 0.78, swingSpeedMult: 1.12, chargeSpeedMult: 1.22, poiseBreakMult: 1.45, channel: DamageChannel.Slash, overlay: ElementalOverlay.VoidHex, shortDesc: 'Void-infused sweeps shred morale & armor', bladeHex: '#a855f7' },
  { id: 'wpn_thunder_poleaxe', name: 'Stormbreaker Poleaxe', category: 'weapon', tier: 'Epic', cost: 205, damageMult: 1.62, strengthBonus: 34, reachBonus: 0.55, swingSpeedMult: 1.06, chargeSpeedMult: 1.28, poiseBreakMult: 1.65, channel: DamageChannel.Blunt, overlay: ElementalOverlay.None, shortDesc: 'Electrified slams send packs airborne', bladeHex: '#60a5fa' },
  { id: 'wpn_dawn_greataxe', name: 'IronDawn Greataxe', category: 'weapon', tier: 'Legendary', cost: 280, damageMult: 1.85, strengthBonus: 46, reachBonus: 0.6, swingSpeedMult: 1.08, chargeSpeedMult: 1.35, poiseBreakMult: 1.9, channel: DamageChannel.Slash, overlay: ElementalOverlay.Scorch, shortDesc: 'Commander relic with titanic cleave force', bladeHex: '#f59e0b' },
  { id: 'wpn_behemoth_cleaver', name: 'Behemoth Splitter', category: 'weapon', tier: 'Legendary', cost: 310, damageMult: 1.95, strengthBonus: 58, reachBonus: 0.7, swingSpeedMult: 0.98, chargeSpeedMult: 1.4, poiseBreakMult: 2.2, channel: DamageChannel.Siege, overlay: ElementalOverlay.Bleed, shortDesc: 'Forged to break giant monster hides', bladeHex: '#ef4444' },
  { id: 'wpn_void_halberd', name: 'Nullspire Halberd', category: 'weapon', tier: 'Legendary', cost: 340, damageMult: 2.02, strengthBonus: 44, reachBonus: 1.05, swingSpeedMult: 1.15, chargeSpeedMult: 1.38, poiseBreakMult: 1.85, channel: DamageChannel.Pierce, overlay: ElementalOverlay.VoidHex, shortDesc: 'Long-reach void lance piercing all guards', bladeHex: '#c084fc' },
  { id: 'wpn_crown_breaker', name: 'Crownbreaker Greatmaul', category: 'weapon', tier: 'Mythic', cost: 450, damageMult: 2.35, strengthBonus: 72, reachBonus: 0.75, swingSpeedMult: 1.04, chargeSpeedMult: 1.5, poiseBreakMult: 2.6, channel: DamageChannel.Siege, overlay: ElementalOverlay.Scorch, shortDesc: 'Mythic hammer turning full charges into shockwaves', bladeHex: '#fde047' },
  { id: 'wpn_ledger_edge', name: 'The Final Ledgerblade', category: 'weapon', tier: 'Mythic', cost: 520, damageMult: 2.65, strengthBonus: 82, reachBonus: 1.15, swingSpeedMult: 1.22, chargeSpeedMult: 1.62, poiseBreakMult: 2.5, channel: DamageChannel.Slash, overlay: ElementalOverlay.VoidHex, shortDesc: 'Apex mythic halberd uniting every channel', bladeHex: '#38bdf8' },
];

export const CATALOG_BONUSES: BonusDef[] = [
  { id: 'bns_blood_tithe', name: 'Blood Tithe', category: 'bonus', tier: 'Common', cost: 35, shortDesc: '+5% lifesteal on Commander melee hits', stats: { heroLifestealPct: 0.05 } },
  { id: 'bns_war_rations', name: 'Hardened Rations', category: 'bonus', tier: 'Common', cost: 30, shortDesc: '+120 Commander max HP', stats: { heroHpFlat: 120 } },
  { id: 'bns_iron_drills', name: 'Morning Drills', category: 'bonus', tier: 'Common', cost: 35, shortDesc: '+12% troop damage', stats: { troopDmgPct: 0.12 } },
  { id: 'bns_oak_bucklers', name: 'Oak-Bound Bucklers', category: 'bonus', tier: 'Common', cost: 40, shortDesc: '+15% troop HP & +8° guard arc', stats: { troopHpPct: 0.15, troopGuardDeg: 8 } },
  { id: 'bns_scavenger', name: 'Ledger Scavenger', category: 'bonus', tier: 'Common', cost: 45, shortDesc: '+28% scrap from kills & props', stats: { scrapGainPct: 0.28 } },
  { id: 'bns_veteran_map', name: 'Campaign Scrolls', category: 'bonus', tier: 'Common', cost: 45, shortDesc: '+30% hero XP gained', stats: { xpGainPct: 0.3 } },
  { id: 'bns_momentum', name: 'Heavy Momentum', category: 'bonus', tier: 'Rare', cost: 75, shortDesc: '+35% charge-swing damage & +12 STR', stats: { chargeDmgPct: 0.35, heroStrength: 12 } },
  { id: 'bns_medics', name: 'Field Chirurgeons', category: 'bonus', tier: 'Rare', cost: 80, shortDesc: '+35% post-kill restore orb drop rate', stats: { postKillOrbRatePct: 0.35 } },
  { id: 'bns_sanctum_well', name: 'Sanctum Wellspring', category: 'bonus', tier: 'Rare', cost: 70, shortDesc: '+65% recharge speed at Base & Pubs', stats: { baseRechargeMult: 0.65 } },
  { id: 'bns_armor_crush', name: 'Sunder Doctrine', category: 'bonus', tier: 'Rare', cost: 85, shortDesc: '+35% armor/shield sunder damage', stats: { sunderBonusPct: 0.35 } },
  { id: 'bns_swift_march', name: 'Forced March', category: 'bonus', tier: 'Rare', cost: 70, shortDesc: '+14% hero & troop move speed', stats: { heroMovePct: 0.14, troopMovePct: 0.14 } },
  { id: 'bns_iron_oath', name: 'Unbroken Oath', category: 'bonus', tier: 'Epic', cost: 130, shortDesc: 'Morale never drops below 55% + 22% troop HP', stats: { moraleFloor: 0.55, troopHpPct: 0.22 } },
  { id: 'bns_reserve_levy', name: 'Reserve Levy', category: 'bonus', tier: 'Epic', cost: 150, shortDesc: '+4 immediate warband soldiers', stats: { troopReinforceFlat: 4 } },
  { id: 'bns_giant_slayer', name: 'Behemoth Bane', category: 'bonus', tier: 'Epic', cost: 145, shortDesc: '+24% hero dmg & +20% sunder vs monsters', stats: { heroDmgPct: 0.24, sunderBonusPct: 0.2 } },
  { id: 'bns_vanguard_aura', name: 'Vanguard Presence', category: 'bonus', tier: 'Legendary', cost: 220, shortDesc: '+28% troop dmg, +28% troop HP & +12° guard', stats: { troopDmgPct: 0.28, troopHpPct: 0.28, troopGuardDeg: 12 } },
  { id: 'bns_reaper_tide', name: 'Reaper Tide', category: 'bonus', tier: 'Legendary', cost: 240, shortDesc: '+50% charge dmg, +6% lifesteal & +25% orbs', stats: { chargeDmgPct: 0.5, heroLifestealPct: 0.06, postKillOrbRatePct: 0.25 } },
  { id: 'bns_sovereign_seal', name: 'Seal of IronDawn', category: 'bonus', tier: 'Mythic', cost: 360, shortDesc: '+40% hero & troop dmg, +300 HP & +4 troops', stats: { heroDmgPct: 0.4, troopDmgPct: 0.4, heroHpFlat: 300, troopReinforceFlat: 4 } },
];

export const CATALOG_UPGRADES: CatalogUpgradeDef[] = [
  // Hero upgrades (9)
  { id: 'upg_hero_might', name: 'Warlord Might', category: 'upgrade', group: 'hero', maxRank: 8, baseCost: 28, costStep: 22, shortDesc: '+15% damage & +10 strength per rank', statsPerRank: { heroDmgPct: 0.15, heroStrength: 10 } },
  { id: 'upg_hero_vitality', name: 'Iron Vitality', category: 'upgrade', group: 'hero', maxRank: 8, baseCost: 26, costStep: 20, shortDesc: '+110 max HP & heals Commander per rank', statsPerRank: { heroHpFlat: 110 } },
  { id: 'upg_hero_swift', name: 'Battle Swiftness', category: 'upgrade', group: 'hero', maxRank: 6, baseCost: 30, costStep: 24, shortDesc: '+8% move speed & +10% swing speed', statsPerRank: { heroMovePct: 0.08, heroSwingPct: 0.1 } },
  { id: 'upg_hero_poise', name: 'Bastion Poise', category: 'upgrade', group: 'hero', maxRank: 6, baseCost: 26, costStep: 20, shortDesc: '+45 poise & +9° guard arc per rank', statsPerRank: { heroPoise: 45, heroGuardDeg: 9 } },
  { id: 'upg_hero_charge', name: 'Charged Windup', category: 'upgrade', group: 'hero', maxRank: 6, baseCost: 34, costStep: 26, shortDesc: '+18% faster charge-swing buildup', statsPerRank: { chargeSpeedPct: 0.18 } },
  { id: 'upg_hero_sunder', name: 'Armor Breaker', category: 'upgrade', group: 'hero', maxRank: 6, baseCost: 36, costStep: 28, shortDesc: '+20% Sunder vs shields & monsters', statsPerRank: { sunderPct: 0.2 } },
  { id: 'upg_hero_titan', name: 'Titan Grip', category: 'upgrade', group: 'hero', maxRank: 5, baseCost: 42, costStep: 32, shortDesc: '+16 strength & +10% damage per rank', statsPerRank: { heroStrength: 16, heroDmgPct: 0.1 } },
  { id: 'upg_hero_mender', name: 'Vital Spoils', category: 'upgrade', group: 'hero', maxRank: 5, baseCost: 34, costStep: 26, shortDesc: '+20% restore orb potency', statsPerRank: { orbRestorePct: 0.2 } },
  { id: 'upg_hero_warheart', name: 'Warheart', category: 'upgrade', group: 'hero', maxRank: 5, baseCost: 38, costStep: 30, shortDesc: '+140 HP & +6% move speed', statsPerRank: { heroHpFlat: 140, heroMovePct: 0.06 } },

  // Troop upgrades (8)
  { id: 'upg_trp_arms', name: 'Warband Arms', category: 'upgrade', group: 'troop', maxRank: 8, baseCost: 30, costStep: 24, shortDesc: '+16% troop dmg & +8 troop strength', statsPerRank: { troopDmgPct: 0.16, troopStrength: 8 } },
  { id: 'upg_trp_plate', name: 'Plate & Shields', category: 'upgrade', group: 'troop', maxRank: 8, baseCost: 28, costStep: 22, shortDesc: '+22% troop max HP & +10° guard arc', statsPerRank: { troopHpPct: 0.22, troopGuardDeg: 10 } },
  { id: 'upg_trp_drill', name: 'Drill & Discipline', category: 'upgrade', group: 'troop', maxRank: 6, baseCost: 28, costStep: 22, shortDesc: '+9% march speed & +30% recharge speed', statsPerRank: { troopMovePct: 0.09, troopHealPct: 0.3 } },
  { id: 'upg_trp_reinforce', name: 'Reinforce Ranks', category: 'upgrade', group: 'troop', maxRank: 8, baseCost: 42, costStep: 32, shortDesc: 'Add +2 fresh soldiers to formation', statsPerRank: { troopReinforce: 2 } },
  { id: 'upg_trp_pikes', name: 'Braced Polearms', category: 'upgrade', group: 'troop', maxRank: 5, baseCost: 36, costStep: 28, shortDesc: '+14% troop dmg & +15% sunder', statsPerRank: { troopDmgPct: 0.14, sunderPct: 0.15 } },
  { id: 'upg_trp_banners', name: 'Heraldic Standards', category: 'upgrade', group: 'troop', maxRank: 5, baseCost: 34, costStep: 26, shortDesc: '+18% troop HP & +25% orb heal', statsPerRank: { troopHpPct: 0.18, orbRestorePct: 0.25 } },
  { id: 'upg_trp_greaves', name: 'Sturdy Greaves', category: 'upgrade', group: 'troop', maxRank: 5, baseCost: 32, costStep: 24, shortDesc: '+10% troop speed & +12% troop HP', statsPerRank: { troopMovePct: 0.1, troopHpPct: 0.12 } },
  { id: 'upg_trp_veterans', name: 'Siege Veterans', category: 'upgrade', group: 'troop', maxRank: 6, baseCost: 45, costStep: 36, shortDesc: '+20% troop dmg, +18% HP & +1 soldier', statsPerRank: { troopDmgPct: 0.2, troopHpPct: 0.18, troopReinforce: 1 } },
];

// Verify total catalog size is strictly 50 items (16 + 17 + 17)
export const TOTAL_CATALOG_COUNT =
  CATALOG_WEAPONS.length + CATALOG_BONUSES.length + CATALOG_UPGRADES.length;

export interface CatalogSaveState {
  unlockedWeapons: string[];
  equippedWeaponId: string;
  ownedBonuses: string[];
  upgradeRanks: Record<string, number>;
}

export function createDefaultCatalogState(): CatalogSaveState {
  return {
    unlockedWeapons: ['wpn_iron_halberd'],
    equippedWeaponId: 'wpn_iron_halberd',
    ownedBonuses: [],
    upgradeRanks: {},
  };
}

export function getCatalogUpgradeCost(def: CatalogUpgradeDef, currentRank: number): number {
  return def.baseCost + currentRank * def.costStep;
}

export function getWeaponDef(id: string): WeaponDef {
  return CATALOG_WEAPONS.find((w) => w.id === id) ?? CATALOG_WEAPONS[0];
}

export interface ComputedCatalogStats {
  weapon: WeaponDef;
  heroDmgMult: number;
  heroMaxHpFlat: number;
  heroStrengthBonus: number;
  heroMoveMult: number;
  heroSwingSpeedMult: number;
  heroPoiseBonus: number;
  heroGuardArcBonus: number;
  chargeSpeedMult: number;
  chargeDmgMult: number;
  heroLifestealPct: number;
  troopDmgMult: number;
  troopHpMult: number;
  troopStrengthBonus: number;
  troopGuardArcBonus: number;
  troopMoveMult: number;
  troopHealMult: number;
  troopExtraHeadcount: number;
  sunderMult: number;
  postKillOrbRateMult: number;
  orbPotencyMult: number;
  moraleFloor: number;
  scrapGainMult: number;
  xpGainMult: number;
}

export function computeCatalogStats(state: CatalogSaveState, heroLevel: number): ComputedCatalogStats {
  const weapon = getWeaponDef(state.equippedWeaponId);
  const lvl = Math.max(0, heroLevel - 1);

  let heroDmgPct = lvl * 0.06;
  let heroMaxHpFlat = lvl * 45;
  let heroStrengthBonus = weapon.strengthBonus + lvl * 5;
  let heroMovePct = 0;
  let heroSwingPct = 0;
  let heroPoiseBonus = lvl * 12;
  let heroGuardArcBonus = 0;
  let chargeSpeedPct = 0;
  let chargeDmgPct = 0;
  let heroLifestealPct = 0;
  let troopDmgPct = lvl * 0.04;
  let troopHpPct = lvl * 0.05;
  let troopStrengthBonus = lvl * 3;
  let troopGuardArcBonus = 0;
  let troopMovePct = 0;
  let troopHealPct = 0;
  let troopExtraHeadcount = 0;
  let sunderPct = 0;
  let postKillOrbRatePct = 0;
  let orbPotencyPct = 0;
  let moraleFloor = 0.25;
  let scrapGainPct = 0;
  let xpGainPct = 0;

  for (const bonusId of state.ownedBonuses) {
    const b = CATALOG_BONUSES.find((x) => x.id === bonusId);
    if (!b) continue;
    const s = b.stats;
    heroDmgPct += s.heroDmgPct ?? 0;
    heroMaxHpFlat += s.heroHpFlat ?? 0;
    heroStrengthBonus += s.heroStrength ?? 0;
    heroMovePct += s.heroMovePct ?? 0;
    heroLifestealPct += s.heroLifestealPct ?? 0;
    chargeDmgPct += s.chargeDmgPct ?? 0;
    troopDmgPct += s.troopDmgPct ?? 0;
    troopHpPct += s.troopHpPct ?? 0;
    troopGuardArcBonus += s.troopGuardDeg ?? 0;
    troopMovePct += s.troopMovePct ?? 0;
    troopExtraHeadcount += s.troopReinforceFlat ?? 0;
    postKillOrbRatePct += s.postKillOrbRatePct ?? 0;
    sunderPct += s.sunderBonusPct ?? 0;
    if (s.moraleFloor && s.moraleFloor > moraleFloor) moraleFloor = s.moraleFloor;
    troopHealPct += s.baseRechargeMult ?? 0;
    scrapGainPct += s.scrapGainPct ?? 0;
    xpGainPct += s.xpGainPct ?? 0;
  }

  for (const def of CATALOG_UPGRADES) {
    const r = state.upgradeRanks[def.id] ?? 0;
    if (r <= 0) continue;
    const s = def.statsPerRank;
    heroDmgPct += (s.heroDmgPct ?? 0) * r;
    heroMaxHpFlat += (s.heroHpFlat ?? 0) * r;
    heroStrengthBonus += (s.heroStrength ?? 0) * r;
    heroMovePct += (s.heroMovePct ?? 0) * r;
    heroSwingPct += (s.heroSwingPct ?? 0) * r;
    heroPoiseBonus += (s.heroPoise ?? 0) * r;
    heroGuardArcBonus += (s.heroGuardDeg ?? 0) * r;
    chargeSpeedPct += (s.chargeSpeedPct ?? 0) * r;
    troopDmgPct += (s.troopDmgPct ?? 0) * r;
    troopHpPct += (s.troopHpPct ?? 0) * r;
    troopStrengthBonus += (s.troopStrength ?? 0) * r;
    troopGuardArcBonus += (s.troopGuardDeg ?? 0) * r;
    troopMovePct += (s.troopMovePct ?? 0) * r;
    troopHealPct += (s.troopHealPct ?? 0) * r;
    troopExtraHeadcount += (s.troopReinforce ?? 0) * r;
    sunderPct += (s.sunderPct ?? 0) * r;
    orbPotencyPct += (s.orbRestorePct ?? 0) * r;
  }

  return {
    weapon,
    heroDmgMult: (1 + heroDmgPct) * weapon.damageMult,
    heroMaxHpFlat,
    heroStrengthBonus,
    heroMoveMult: 1 + heroMovePct,
    heroSwingSpeedMult: (1 + heroSwingPct) * weapon.swingSpeedMult,
    heroPoiseBonus,
    heroGuardArcBonus,
    chargeSpeedMult: (1 + chargeSpeedPct) * weapon.chargeSpeedMult,
    chargeDmgMult: 1 + chargeDmgPct,
    heroLifestealPct: Math.min(0.25, heroLifestealPct),
    troopDmgMult: 1 + troopDmgPct,
    troopHpMult: 1 + troopHpPct,
    troopStrengthBonus,
    troopGuardArcBonus,
    troopMoveMult: 1 + troopMovePct,
    troopHealMult: 1 + troopHealPct,
    troopExtraHeadcount,
    sunderMult: (1 + sunderPct) * weapon.poiseBreakMult,
    postKillOrbRateMult: 1 + postKillOrbRatePct,
    orbPotencyMult: 1 + orbPotencyPct,
    moraleFloor,
    scrapGainMult: 1 + scrapGainPct,
    xpGainMult: 1 + xpGainPct,
  };
}
