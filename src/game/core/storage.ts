// LocalStorage persistence for BreachLedger loadout, loot, and SHA-256 ledger checkpoints.

import { getStarterInventory } from './content';
import {
  CommanderClassId,
  GearSlot,
  LootItem,
  PersistedLedgerSave,
  SquadArchetypeId,
  TeamId,
} from './types';
import { createDefaultCatalogState } from './catalog';
import { createDefaultStoryState } from './storyline';
import { createDefaultUpgradeState } from './upgrades';
import type { GraphicsQuality } from './types';

const STORAGE_KEY = 'breachledger_save_v1';

/** Low on phones and small screens, High elsewhere. */
export function defaultGraphicsQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 'high';
  const touch = window.matchMedia?.('(pointer: coarse)').matches === true;
  return touch || window.innerWidth <= 900 ? 'low' : 'high';
}

export function createDefaultSave(): PersistedLedgerSave {
  const starter = getStarterInventory();
  const equippedGear: Partial<Record<GearSlot, LootItem>> = {};
  const equippedAspects: string[] = [];
  for (const item of starter) {
    if (!equippedGear[item.slot]) {
      equippedGear[item.slot] = item;
      if (item.aspectId && equippedAspects.length < 3) {
        equippedAspects.push(item.aspectId);
      }
    }
  }
  return {
    version: 3,
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: equippedAspects.length > 0 ? equippedAspects : ['aegis_rebound', 'ashen_wedge'],
    equippedGear,
    inventory: starter,
    scrap: 160,
    heroLevel: 1,
    heroXp: 0,
    upgrades: createDefaultUpgradeState(),
    catalog: createDefaultCatalogState(),
    story: createDefaultStoryState(),
    levelSeed: 101,
    bestScore: 0,
    highestRift: 1,
    ledgerHeadHash: 'GENESIS',
    ledgerCount: 0,
    lastCheckpointPayload: '',
    lastCheckpointDigest: '',
    updatedAt: new Date().toISOString(),
  };
}

export function loadSave(): PersistedLedgerSave {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PersistedLedgerSave>;
    const def = createDefaultSave();
    return {
      ...def,
      ...parsed,
      equippedGear: parsed.equippedGear ?? def.equippedGear,
      equippedAspects: Array.isArray(parsed.equippedAspects)
        ? parsed.equippedAspects
        : def.equippedAspects,
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : def.inventory,
      upgrades: { ...def.upgrades, ...(parsed.upgrades ?? {}) },
      catalog: {
        unlockedWeapons: Array.isArray(parsed.catalog?.unlockedWeapons)
          ? parsed.catalog!.unlockedWeapons
          : def.catalog!.unlockedWeapons,
        equippedWeaponId: parsed.catalog?.equippedWeaponId ?? def.catalog!.equippedWeaponId,
        ownedBonuses: Array.isArray(parsed.catalog?.ownedBonuses)
          ? parsed.catalog!.ownedBonuses
          : def.catalog!.ownedBonuses,
        upgradeRanks: parsed.catalog?.upgradeRanks ?? def.catalog!.upgradeRanks,
      },
      story: {
        currentAct: typeof parsed.story?.currentAct === 'number' ? parsed.story.currentAct : 1,
        completedActs: Array.isArray(parsed.story?.completedActs) ? parsed.story!.completedActs : [],
        actBannerDismissed: typeof parsed.story?.actBannerDismissed === 'number' ? parsed.story.actBannerDismissed : 0,
        campaignComplete: Boolean(parsed.story?.campaignComplete),
      },
      heroLevel: typeof parsed.heroLevel === 'number' && parsed.heroLevel >= 1 ? parsed.heroLevel : 1,
      heroXp: typeof parsed.heroXp === 'number' && parsed.heroXp >= 0 ? parsed.heroXp : 0,
      levelSeed: typeof parsed.levelSeed === 'number' && parsed.levelSeed > 0 ? parsed.levelSeed : 101,
    };
  } catch {
    return createDefaultSave();
  }
}

export function writeSave(save: PersistedLedgerSave): void {
  try {
    const next: PersistedLedgerSave = {
      ...save,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}
