// Banks one finished match into the save. Call it once per match, when the
// phase first turns to victory or defeat.
//
// The simulation's scrap, hero level and hero XP already start from the saved
// values (initialScrap etc.), so they are saved as plain totals, never added
// on top of the save.

import { GameHudSnapshot, LootItem, PersistedLedgerSave } from './types';

export const INVENTORY_LIMIT = 40;

export function bankMatchResult(
  save: PersistedLedgerSave,
  snap: GameHudSnapshot,
  collectedItems: readonly LootItem[],
): PersistedLedgerSave {
  const newLoot = collectedItems.filter((it) => !save.inventory.some((x) => x.id === it.id));
  return {
    ...save,
    inventory: [...newLoot, ...save.inventory].slice(0, INVENTORY_LIMIT),
    scrap: snap.scrap,
    heroLevel: snap.heroLevel,
    heroXp: snap.heroXp,
    bestScore: Math.max(save.bestScore, snap.score),
    highestRift:
      snap.phase === 'victory' ? Math.max(save.highestRift, snap.riftTier + 1) : save.highestRift,
    ledgerHeadHash: snap.ledgerHeadHash,
    ledgerCount: snap.ledgerCount,
  };
}
