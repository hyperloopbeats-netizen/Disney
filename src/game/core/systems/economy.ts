// Shop purchases, upgrades, hero XP and the live stats they feed.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { CATALOG_BONUSES, CATALOG_UPGRADES, CATALOG_WEAPONS, computeCatalogStats, getCatalogUpgradeCost } from '../catalog';
import { getCommanderClass, getSquadArchetype } from '../content';
import { UpgradeId } from '../types';
import { computeUpgradeBonuses, purchaseUpgrade, xpRequiredForLevel } from '../upgrades';
import type { BreachLedgerSimulation } from '../simulation';

export function buyOrEquipWeapon(sim: BreachLedgerSimulation, weaponId: string): { ok: boolean; reason?: string } {
  const def = CATALOG_WEAPONS.find((w) => w.id === weaponId);
  if (!def) return { ok: false, reason: 'Weapon not found.' };
  if (sim.catalog.unlockedWeapons.includes(weaponId)) {
    sim.catalog.equippedWeaponId = weaponId;
    sim.recomputeLiveStats();
    sim.addCallout(sim.commander.x, 3.0, sim.commander.z, `EQUIPPED ${def.name.toUpperCase()}`, def.bladeHex);
    sim.audioCues.push({ kind: 'upgrade', intensity: 0.7 });
    return { ok: true };
  }
  if (sim.scrap < def.cost) return { ok: false, reason: `Need ${def.cost} Scrap.` };
  sim.scrap -= def.cost;
  sim.catalog.unlockedWeapons.push(weaponId);
  sim.catalog.equippedWeaponId = weaponId;
  sim.recomputeLiveStats();
  sim.addCallout(sim.commander.x, 3.2, sim.commander.z, `FORGED ${def.name.toUpperCase()}!`, '#fde047');
  sim.audioCues.push({ kind: 'upgrade', intensity: 1.0 });
  sim.lastEventText = `Forged & equipped ${def.name}!`;
  return { ok: true };
}

export function buyBonus(sim: BreachLedgerSimulation, bonusId: string): { ok: boolean; reason?: string } {
  const def = CATALOG_BONUSES.find((b) => b.id === bonusId);
  if (!def) return { ok: false, reason: 'Bonus not found.' };
  if (sim.catalog.ownedBonuses.includes(bonusId)) return { ok: false, reason: 'Already owned.' };
  if (sim.scrap < def.cost) return { ok: false, reason: `Need ${def.cost} Scrap.` };
  sim.scrap -= def.cost;
  sim.catalog.ownedBonuses.push(bonusId);
  if (def.stats.troopReinforceFlat) {
    sim.spawnExtraAllies(def.stats.troopReinforceFlat);
    sim.solvePlayerFormation();
  }
  sim.recomputeLiveStats();
  sim.addCallout(sim.commander.x, 3.1, sim.commander.z, `+ ${def.name.toUpperCase()}`, '#38bdf8');
  sim.audioCues.push({ kind: 'upgrade', intensity: 0.9 });
  sim.lastEventText = `Bonus activated: ${def.name}.`;
  return { ok: true };
}

export function buyCatalogUpgrade(sim: BreachLedgerSimulation, upgradeId: string): { ok: boolean; reason?: string } {
  const def = CATALOG_UPGRADES.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, reason: 'Upgrade not found.' };
  const rank = sim.catalog.upgradeRanks[upgradeId] ?? 0;
  if (rank >= def.maxRank) return { ok: false, reason: 'Already at max rank.' };
  const cost = getCatalogUpgradeCost(def, rank);
  if (sim.scrap < cost) return { ok: false, reason: `Need ${cost} Scrap.` };
  sim.scrap -= cost;
  sim.catalog.upgradeRanks[upgradeId] = rank + 1;
  if (def.statsPerRank.troopReinforce) {
    sim.spawnExtraAllies(def.statsPerRank.troopReinforce);
    sim.solvePlayerFormation();
  }
  sim.recomputeLiveStats();
  if (def.statsPerRank.heroHpFlat) {
    sim.commander.hp = Math.min(sim.commander.maxHp, sim.commander.hp + def.statsPerRank.heroHpFlat);
  }
  sim.addCallout(sim.commander.x, 3.0, sim.commander.z, `${def.name.toUpperCase()} R${rank + 1}`, '#fde047');
  sim.audioCues.push({ kind: 'upgrade', intensity: 0.9 });
  return { ok: true };
}

export function applyUpgrade(sim: BreachLedgerSimulation, id: UpgradeId): { ok: boolean; reason?: string } {
  const res = purchaseUpgrade(sim.upgrades, sim.scrap, id);
  if (!res.ok) return { ok: false, reason: res.reason };
  sim.upgrades = res.nextState;
  sim.scrap = res.nextScrap;
  sim.audioCues.push({ kind: 'upgrade', intensity: 0.9 });

  // Apply immediately to live Commander & Squad!
  sim.recomputeLiveStats(id);

  if (id === 'troop_reinforce') {
    sim.spawnExtraAllies(2);
    sim.solvePlayerFormation();
    sim.addCallout(sim.commander.x, 3.0, sim.commander.z, '+2 REINFORCEMENTS', '#86efac');
  } else if (id === 'hero_vitality') {
    sim.commander.hp = Math.min(sim.commander.maxHp, sim.commander.hp + 135);
    sim.addCallout(sim.commander.x, 3.0, sim.commander.z, '+95 MAX HP', '#86efac');
  } else {
    sim.addCallout(sim.commander.x, 3.0, sim.commander.z, 'UPGRADED!', '#fde047');
  }
  sim.lastEventText = `Upgrade acquired: ${id.replace('_', ' ').toUpperCase()}.`;
  return { ok: true };
}

export function recomputeLiveStats(sim: BreachLedgerSimulation, triggerId?: UpgradeId): void {
  const cls = getCommanderClass(sim.config.commanderClass);
  const sqSpec = getSquadArchetype(sim.config.squadArchetype);
  const gearBonus = sim.computeGearBonuses();
  const upg = computeUpgradeBonuses(sim.upgrades, sim.heroLevel);
  const cat = computeCatalogStats(sim.catalog, sim.heroLevel);

  const prevCmdMax = sim.commander.maxHp;
  const nextCmdMax = Math.round(
    cls.baseHp * (1 + gearBonus.squadHpPct * 0.005) + upg.heroMaxHpBonus + cat.heroMaxHpFlat,
  );
  sim.commander.maxHp = nextCmdMax;
  if (nextCmdMax > prevCmdMax) {
    sim.commander.hp = Math.min(nextCmdMax, sim.commander.hp + (nextCmdMax - prevCmdMax));
  }
  sim.commander.damage = cls.cleaveDamage * (1 + gearBonus.damagePct / 100) * upg.heroDmgMult * cat.heroDmgMult;
  sim.commander.strength = 54 + upg.heroStrengthBonus + cat.heroStrengthBonus;
  sim.commander.poiseMax = 165 + upg.heroPoiseBonus + cat.heroPoiseBonus;
  sim.commander.guardArcDeg = cls.guardArcDeg + gearBonus.guardArcDeg + upg.heroGuardArcBonus + cat.heroGuardArcBonus;
  sim.commander.reach = cls.cleaveRange + gearBonus.reachMeters + cat.weapon.reachBonus + 0.85;
  sim.commander.channel = cat.weapon.channel;

  const playerHpScale = (1 + gearBonus.squadHpPct / 100) * upg.troopHpMult * cat.troopHpMult;
  const playerDmgScale = (1 + gearBonus.damagePct / 100) * upg.troopDmgMult * cat.troopDmgMult;
  for (const s of sim.soldiers) {
    if (s.team !== sim.config.playerTeam || !s.state.isAlive) continue;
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

export function grantHeroXp(sim: BreachLedgerSimulation, amount: number, x: number, z: number): void {
  sim.heroXp += amount;
  let needed = xpRequiredForLevel(sim.heroLevel);
  while (sim.heroXp >= needed) {
    sim.heroXp -= needed;
    sim.heroLevel++;
    sim.scrap += 25;
    sim.recomputeLiveStats();
    sim.commander.hp = sim.commander.maxHp;
    sim.spawnRing(sim.commander.x, sim.commander.z, 6.2, '#fde047', 0.7);
    sim.addCallout(x, 3.6, z, `LEVEL ${sim.heroLevel}!`, '#fef08a');
    sim.audioCues.push({ kind: 'rally', intensity: 1.0 });
    sim.lastEventText = `Hero reached Level ${sim.heroLevel}! +25 Scrap & stats boosted.`;
    needed = xpRequiredForLevel(sim.heroLevel);
  }
}

export function computeGearBonuses(sim: BreachLedgerSimulation) {
  let damagePct = 0;
  let flankCritPct = 0;
  let poiseBreakPct = 0;
  let guardArcDeg = 0;
  let reachMeters = 0;
  let spilloverPct = 0;
  let squadHpPct = 0;
  let siegeMultPct = 0;

  for (const item of Object.values(sim.config.equippedGear)) {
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

export function hasAspect(sim: BreachLedgerSimulation, id: string): boolean {
  return sim.config.equippedAspects.includes(id);
}
