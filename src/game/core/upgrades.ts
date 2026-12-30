// Pure TypeScript Hero & Troops Upgrade System for BreachLedger.
// Upgrades spend Scrap earned from kills, destructible props, loot, and cleared legions.

import type { UpgradeId, UpgradeSpec, UpgradeState } from './types';

export const UPGRADE_SPECS: UpgradeSpec[] = [
  // Hero upgrades
  {
    id: 'hero_might',
    group: 'hero',
    name: 'Warlord Might',
    shortDesc: '+16% damage & +10 strength (harder knockback & launches)',
    maxRank: 6,
    baseCost: 30,
    costStep: 25,
  },
  {
    id: 'hero_vitality',
    group: 'hero',
    name: 'Iron Vitality',
    shortDesc: '+95 max HP & heals Commander immediately',
    maxRank: 6,
    baseCost: 28,
    costStep: 22,
  },
  {
    id: 'hero_swiftness',
    group: 'hero',
    name: 'Battle Swiftness',
    shortDesc: '+9% move speed & +11% faster axe swings',
    maxRank: 5,
    baseCost: 32,
    costStep: 26,
  },
  {
    id: 'hero_poise',
    group: 'hero',
    name: 'Bastion Poise',
    shortDesc: '+40 poise, +10° guard arc & knockback resistance',
    maxRank: 5,
    baseCost: 28,
    costStep: 22,
  },

  // Troop upgrades
  {
    id: 'troop_arms',
    group: 'troop',
    name: 'Warband Arms',
    shortDesc: '+18% troop damage & +7 troop strength',
    maxRank: 6,
    baseCost: 35,
    costStep: 28,
  },
  {
    id: 'troop_armor',
    group: 'troop',
    name: 'Plate & Shields',
    shortDesc: '+22% troop max HP & +12° shield guard arc',
    maxRank: 6,
    baseCost: 32,
    costStep: 26,
  },
  {
    id: 'troop_discipline',
    group: 'troop',
    name: 'Drill & Discipline',
    shortDesc: '+10% march speed, faster pub healing & tighter ranks',
    maxRank: 5,
    baseCost: 30,
    costStep: 24,
  },
  {
    id: 'troop_reinforce',
    group: 'troop',
    name: 'Reinforce Ranks',
    shortDesc: 'Deploy +2 fresh soldiers straight into your formation',
    maxRank: 5,
    baseCost: 45,
    costStep: 35,
  },
];

export function createDefaultUpgradeState(): UpgradeState {
  return {
    hero_might: 0,
    hero_vitality: 0,
    hero_swiftness: 0,
    hero_poise: 0,
    troop_arms: 0,
    troop_armor: 0,
    troop_discipline: 0,
    troop_reinforce: 0,
  };
}

export function getUpgradeSpec(id: UpgradeId): UpgradeSpec {
  const found = UPGRADE_SPECS.find((u) => u.id === id);
  if (!found) throw new Error(`Unknown upgrade id: ${id}`);
  return found;
}

export function getUpgradeCost(id: UpgradeId, currentRank: number): number {
  const spec = getUpgradeSpec(id);
  return spec.baseCost + currentRank * spec.costStep;
}

export interface ComputedUpgradeBonuses {
  heroDmgMult: number;
  heroStrengthBonus: number;
  heroMaxHpBonus: number;
  heroMoveMult: number;
  heroSwingSpeedMult: number;
  heroPoiseBonus: number;
  heroGuardArcBonus: number;
  troopDmgMult: number;
  troopStrengthBonus: number;
  troopHpMult: number;
  troopGuardArcBonus: number;
  troopMoveMult: number;
  troopHealMult: number;
  troopExtraHeadcount: number;
}

export function computeUpgradeBonuses(state: UpgradeState, heroLevel: number): ComputedUpgradeBonuses {
  const lvlBonus = Math.max(0, heroLevel - 1);
  return {
    heroDmgMult: 1 + state.hero_might * 0.16 + lvlBonus * 0.06,
    heroStrengthBonus: state.hero_might * 10 + lvlBonus * 4,
    heroMaxHpBonus: state.hero_vitality * 95 + lvlBonus * 30,
    heroMoveMult: 1 + state.hero_swiftness * 0.09,
    heroSwingSpeedMult: 1 + state.hero_swiftness * 0.11,
    heroPoiseBonus: state.hero_poise * 40 + lvlBonus * 10,
    heroGuardArcBonus: state.hero_poise * 10,
    troopDmgMult: 1 + state.troop_arms * 0.18 + lvlBonus * 0.03,
    troopStrengthBonus: state.troop_arms * 7 + lvlBonus * 2,
    troopHpMult: 1 + state.troop_armor * 0.22 + lvlBonus * 0.04,
    troopGuardArcBonus: state.troop_armor * 12,
    troopMoveMult: 1 + state.troop_discipline * 0.1,
    troopHealMult: 1 + state.troop_discipline * 0.35,
    troopExtraHeadcount: state.troop_reinforce * 2,
  };
}

export function xpRequiredForLevel(level: number): number {
  return Math.round(120 + (level - 1) * 95 + Math.pow(Math.max(0, level - 1), 1.35) * 45);
}

export function purchaseUpgrade(
  state: UpgradeState,
  scrap: number,
  id: UpgradeId,
): { ok: boolean; nextState: UpgradeState; nextScrap: number; reason?: string } {
  const spec = getUpgradeSpec(id);
  const rank = state[id] ?? 0;
  if (rank >= spec.maxRank) {
    return { ok: false, nextState: state, nextScrap: scrap, reason: 'Already at max rank.' };
  }
  const cost = getUpgradeCost(id, rank);
  if (scrap < cost) {
    return { ok: false, nextState: state, nextScrap: scrap, reason: `Need ${cost} scrap.` };
  }
  return {
    ok: true,
    nextState: { ...state, [id]: rank + 1 },
    nextScrap: scrap - cost,
  };
}
