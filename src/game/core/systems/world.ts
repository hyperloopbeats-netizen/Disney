// Loot drops, restore orbs, telegraphed attacks, visuals, story progress and match end.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { RARITY_COLOR } from '../content';
import { getActSpec } from '../storyline';
import { DamageChannel, HitZone, LedgerEventType } from '../types';
import type { BreachLedgerSimulation } from '../simulation';

export function updateLootDrops(sim: BreachLedgerSimulation, dt: number): void {
  for (let i = sim.lootDrops.length - 1; i >= 0; i--) {
    const drop = sim.lootDrops[i];
    drop.age += dt;
    const dist = Math.hypot(drop.x - sim.commander.x, drop.z - sim.commander.z);
    if (dist < 3.0) {
      sim.collectedItems.push(drop.item);
      sim.score += 110;
      sim.scrap += 18;
      sim.grantHeroXp(30, drop.x, drop.z);
      sim.addCallout(drop.x, 2.5, drop.z, `+ ${drop.item.name}`, RARITY_COLOR[drop.item.rarity]);
      sim.audioCues.push({ kind: 'loot', intensity: 0.95 });
      sim.ledger.append(
        sim.shard,
        sim.tick,
        LedgerEventType.LootBanked,
        JSON.stringify({ id: drop.item.id, rarity: drop.item.rarity }),
      );
      sim.lootDrops.splice(i, 1);
    }
  }
}

export function updateVisuals(sim: BreachLedgerSimulation, dt: number): void {
  for (let i = sim.cleaves.length - 1; i >= 0; i--) {
    sim.cleaves[i].age += dt;
    if (sim.cleaves[i].age >= sim.cleaves[i].duration) sim.cleaves.splice(i, 1);
  }
  for (let i = sim.rings.length - 1; i >= 0; i--) {
    sim.rings[i].age += dt;
    if (sim.rings[i].age >= sim.rings[i].duration) sim.rings.splice(i, 1);
  }
  for (let i = sim.callouts.length - 1; i >= 0; i--) {
    sim.callouts[i].age += dt;
    sim.callouts[i].y += dt * 1.4;
    if (sim.callouts[i].age >= sim.callouts[i].duration) sim.callouts.splice(i, 1);
  }
}

export function updateRestoreOrbs(sim: BreachLedgerSimulation, dt: number): void {
  const cmd = sim.commander;
  for (let i = sim.restoreOrbs.length - 1; i >= 0; i--) {
    const orb = sim.restoreOrbs[i];
    orb.age += dt;
    if (orb.age >= orb.maxAge) {
      sim.restoreOrbs.splice(i, 1);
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
        sim.lastRestoreText = `+${orb.amount} HERO HP`;
        sim.addCallout(cmd.x, 3.1, cmd.z, `+${orb.amount} HERO HP`, '#f87171');
      } else if (orb.kind === 'unit_heal') {
        for (const s of sim.soldiers) {
          if (s.team === sim.config.playerTeam && s.state.isAlive) {
            s.hp = Math.min(s.maxHp, s.hp + orb.amount);
            s.stagger = 0;
          }
        }
        sim.squadMorale01 = Math.min(1, sim.squadMorale01 + 0.15);
        sim.lastRestoreText = `+${orb.amount} UNIT HP`;
        sim.addCallout(cmd.x, 3.2, cmd.z, `+${orb.amount} UNIT HP`, '#4ade80');
      } else {
        sim.spawnExtraAllies(orb.amount);
        sim.solvePlayerFormation();
        sim.lastRestoreText = `+${orb.amount} REINFORCEMENTS`;
        sim.addCallout(cmd.x, 3.4, cmd.z, `+${orb.amount} UNIT${orb.amount > 1 ? 'S' : ''}!`, '#fde047');
      }
      sim.audioCues.push({ kind: 'loot', intensity: 0.85 });
      sim.restoreOrbs.splice(i, 1);
    }
  }
}

export function updateTelegraphs(sim: BreachLedgerSimulation, dt: number): void {
  for (let i = sim.telegraphs.length - 1; i >= 0; i--) {
    const tz = sim.telegraphs[i];
    tz.timer += dt;
    if (tz.timer >= tz.duration) {
      sim.spawnRing(tz.x, tz.z, tz.radius + 0.5, '#ef4444', 0.45);
      sim.trauma = Math.min(1, sim.trauma + 0.34);
      sim.audioCues.push({ kind: 'siege', intensity: 0.8 });
      const targets = [sim.commander, ...sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive)];
      for (const tgt of targets) {
        const d = Math.hypot(tgt.x - tz.x, tgt.z - tz.z);
        if (d <= tz.radius) {
          const inv = 1 / Math.max(0.05, d);
          sim.pendingHits.push({
            attackerId: 'monster_slam',
            targetUnitId: tgt.state.unitId,
            shard: sim.shard,
            hitZone: HitZone.Torso,
            channel: DamageChannel.Blunt,
            baseDamage: tz.damage,
            armorPenetration01: 0.25,
            impulseStrength: 68,
            impulseDir: { x: (tgt.x - tz.x) * inv, y: 0.55, z: (tgt.z - tz.z) * inv },
            tick: sim.tick,
          });
        }
      }
      sim.telegraphs.splice(i, 1);
    }
  }
}

export function computeStoryProgress(sim: BreachLedgerSimulation): { progress: number; target: number } {
  const spec = getActSpec(sim.story.currentAct);
  const enemyGroupsDefeated = sim.level.camps
    .filter((c) => c.groupKind !== 'monster_group')
    .filter((c) => {
      const members = sim.soldiers.filter((s) => s.legionId === c.id);
      return members.length > 0 && members.every((s) => !s.state.isAlive);
    }).length;
  const monsterGroupsDefeated = sim.level.camps
    .filter((c) => c.groupKind === 'monster_group')
    .filter((c) => {
      const members = sim.soldiers.filter((s) => s.legionId === c.id);
      return members.length > 0 && members.every((s) => !s.state.isAlive);
    }).length;
  const bossAlive = sim.soldiers.some((s) => s.archetype === 'boss' && s.state.isAlive);

  if (spec.targetType === 'kills') return { progress: sim.kills, target: spec.targetCount };
  if (spec.targetType === 'groups') return { progress: enemyGroupsDefeated, target: spec.targetCount };
  if (spec.targetType === 'monsters') return { progress: monsterGroupsDefeated, target: spec.targetCount };
  if (spec.targetType === 'gate') return { progress: sim.gateBreached ? 1 : 0, target: 1 };
  if (spec.targetType === 'boss') return { progress: bossAlive ? 0 : 1, target: 1 };
  return { progress: sim.kills, target: spec.targetCount };
}

export function updateMatchState(sim: BreachLedgerSimulation): void {
  if (!sim.commander.state.isAlive || sim.commander.hp <= 0) {
    sim.phase = 'defeat';
    sim.lastEventText = 'Commander fallen. Ledger sealed.';
    sim.audioCues.push({ kind: 'defeat', intensity: 1 });
    return;
  }

  // Storyline Act advancement & rewards
  if (!sim.story.campaignComplete) {
    const { progress, target } = sim.computeStoryProgress();
    const spec = getActSpec(sim.story.currentAct);
    if (progress >= target && !sim.story.completedActs.includes(spec.act)) {
      sim.story.completedActs.push(spec.act);
      sim.scrap += spec.rewardScrap;
      sim.grantHeroXp(spec.rewardXp, sim.commander.x, sim.commander.z);
      sim.addCallout(sim.commander.x, 3.8, sim.commander.z, `ACT ${spec.act} COMPLETE! +${spec.rewardScrap} SCR`, '#fde047');
      sim.audioCues.push({ kind: 'victory', intensity: 0.9 });
      if (spec.act >= 5) {
        sim.story.campaignComplete = true;
        sim.lastEventText = 'Story Campaign Complete! The Abyssal Crown is sealed!';
      } else {
        sim.story.currentAct = spec.act + 1;
        sim.story.actBannerDismissed = 0;
        const next = getActSpec(sim.story.currentAct);
        sim.lastEventText = `${next.title}: ${next.objectiveLabel}`;
      }
    }
  }

  const enemiesAlive = sim.soldiers.filter((s) => s.team !== sim.config.playerTeam && s.state.isAlive).length;
  if (enemiesAlive === 0) {
    sim.phase = 'victory';
    sim.score += 2400 * sim.config.riftTier;
    sim.scrap += 320;
    sim.lastEventText = `All ${sim.level.camps.length} Groups & 100 Monsters defeated in ${sim.level.name}!`;
    sim.audioCues.push({ kind: 'victory', intensity: 1 });
  }
}

export function recallWoundedToPub(sim: BreachLedgerSimulation): void {
  const pub = sim.findNearestPub(sim.commander.x, sim.commander.z);
  let sent = 0;
  for (const s of sim.soldiers) {
    if (s.team === sim.config.playerTeam && s.state.isAlive && s.hp < s.maxHp * 0.92) {
      s.behavior = 'recharge';
      s.rechargePubId = pub.id;
      sent++;
    }
  }
  sim.spawnRing(pub.x, pub.z, pub.radius, '#86efac', 0.85);
  sim.addCallout(
    sim.commander.x,
    3.1,
    sim.commander.z,
    sent > 0 ? `${sent} TO ${pub.name.toUpperCase()}` : 'SQUAD HEALTHY',
    '#86efac',
  );
  sim.audioCues.push({ kind: 'rally', intensity: 0.7 });
}

export function spawnRing(sim: BreachLedgerSimulation, x: number, z: number, maxRadius: number, color: string, duration: number): void {
  sim.rings.push({
    id: sim.visualIdCounter++,
    x,
    z,
    maxRadius,
    color,
    age: 0,
    duration,
  });
}

export function addCallout(sim: BreachLedgerSimulation, x: number, y: number, z: number, text: string, color: string): void {
  sim.callouts.push({
    id: sim.visualIdCounter++,
    x,
    y,
    z,
    text,
    color,
    age: 0,
    duration: 1.35,
  });
  if (sim.callouts.length > 16) sim.callouts.shift();
}
