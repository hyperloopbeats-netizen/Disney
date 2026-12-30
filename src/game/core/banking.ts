// Banks one match into the save. Call it once per match: when the phase first
// turns to victory or defeat, or when the player leaves a match early.
//
// The simulation's scrap, hero level and hero XP already start from the saved
// values (initialScrap etc.), so they are saved as plain totals, never added
// on top of the save.

import { GameHudSnapshot, LootItem, LootRarity, PersistedLedgerSave } from './types';

export const INVENTORY_LIMIT = 40;

/** Scrap paid for an item salvaged because the inventory was full. */
export const SALVAGE_VALUE: Record<LootRarity, number> = {
  [LootRarity.Common]: 8,
  [LootRarity.Magic]: 15,
  [LootRarity.Rare]: 30,
  [LootRarity.Legendary]: 60,
  [LootRarity.Mythic]: 100,
};

const RARITY_RANK: Record<LootRarity, number> = {
  [LootRarity.Common]: 0,
  [LootRarity.Magic]: 1,
  [LootRarity.Rare]: 2,
  [LootRarity.Legendary]: 3,
  [LootRarity.Mythic]: 4,
};

export interface InventoryFit {
  inventory: LootItem[];
  salvaged: LootItem[];
  salvagedScrap: number;
}

/**
 * Keeps the inventory within its limit. Equipped items always stay; of the
 * rest, the rarest and strongest stay and the others are salvaged for Scrap.
 */
export function fitInventory(items: readonly LootItem[], equippedIds: ReadonlySet<string>): InventoryFit {
  if (items.length <= INVENTORY_LIMIT) return { inventory: [...items], salvaged: [], salvagedScrap: 0 };
  const ranked = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const eq = Number(equippedIds.has(b.item.id)) - Number(equippedIds.has(a.item.id));
      if (eq !== 0) return eq;
      const r = RARITY_RANK[b.item.rarity] - RARITY_RANK[a.item.rarity];
      if (r !== 0) return r;
      return b.item.power - a.item.power || a.index - b.index;
    });
  const keepIds = new Set(ranked.slice(0, INVENTORY_LIMIT).map((r) => r.item.id));
  const inventory = items.filter((it) => keepIds.has(it.id));
  const salvaged = items.filter((it) => !keepIds.has(it.id));
  const salvagedScrap = salvaged.reduce((sum, it) => sum + (SALVAGE_VALUE[it.rarity] ?? 0), 0);
  return { inventory, salvaged, salvagedScrap };
}

export interface BankResult {
  save: PersistedLedgerSave;
  /** Items salvaged because the inventory was full, and the Scrap they gave. */
  salvaged: LootItem[];
  salvagedScrap: number;
}

export function bankMatchResult(
  save: PersistedLedgerSave,
  snap: GameHudSnapshot,
  collectedItems: readonly LootItem[],
): BankResult {
  const newLoot = collectedItems.filter((it) => !save.inventory.some((x) => x.id === it.id));
  const equippedIds = new Set(
    Object.values(save.equippedGear)
      .filter((it): it is LootItem => Boolean(it))
      .map((it) => it.id),
  );
  const fit = fitInventory([...newLoot, ...save.inventory], equippedIds);
  const next: PersistedLedgerSave = {
    ...save,
    inventory: fit.inventory,
    scrap: snap.scrap + fit.salvagedScrap,
    heroLevel: snap.heroLevel,
    heroXp: snap.heroXp,
    bestScore: Math.max(save.bestScore, snap.score),
    highestRift:
      snap.phase === 'victory' ? Math.max(save.highestRift, snap.riftTier + 1) : save.highestRift,
    ledgerHeadHash: snap.ledgerHeadHash,
    ledgerCount: snap.ledgerCount,
  };
  return { save: next, salvaged: fit.salvaged, salvagedScrap: fit.salvagedScrap };
}
