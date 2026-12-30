// Hit resolution, projectiles, siege props and the gate.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { computeCatalogStats } from '../catalog';
import { generateDeterministicLoot, getCommanderClass } from '../content';
import { CqcDamageSolver } from '../cqcSolver';
import { CombatStance, DamageChannel, DestructiblePropState, FormationShape, GearSlot, GuardSector, HitZone, LedgerEventType, LootItem, LootRarity, RestoreOrbKind, TeamId } from '../types';
import { clamp } from '../mathUtils';
import type { BreachLedgerSimulation, SimSoldier } from '../simulation';

export function damageProp(sim: BreachLedgerSimulation, prop: DestructiblePropState, amount: number, hitX: number, hitZ: number): void {
  if (prop.destroyed) return;
  prop.hp -= amount;
  prop.hitFlash = 1.0;
  sim.destructionEvents.push({
    id: sim.visualIdCounter++,
    kind: prop.kind,
    x: prop.x,
    y: 0.8,
    z: prop.z,
    intensity: prop.hp <= 0 ? 1.35 : 0.45,
  });
  if (prop.hp <= 0) {
    prop.destroyed = true;
    const scrapGain = prop.kind === 'tent' ? 14 : prop.kind === 'barricade' ? 12 : 8;
    sim.scrap += scrapGain;
    sim.score += 40;
    sim.grantHeroXp(14, prop.x, prop.z);
    sim.trauma = Math.min(1, sim.trauma + 0.18);
    sim.audioCues.push({ kind: 'destroy', intensity: 0.9 });
    sim.spawnRing(prop.x, prop.z, prop.radius + 1.8, '#d99b52', 0.35);
    sim.addCallout(prop.x, 2.2, prop.z, `DESTROYED +${scrapGain} SCR`, '#fbbf24');
    void hitX;
    void hitZ;
    if (sim.rng() < 0.18) {
      const item = generateDeterministicLoot(sim.lootCounter++ * 97 + sim.tick, sim.config.riftTier);
      sim.lootDrops.push({ id: item.id, x: prop.x, z: prop.z, item, age: 0 });
    }
  }
}

export function alertCamp(sim: BreachLedgerSimulation, legionId?: string): void {
  if (!legionId) return;
  sim.alertedCamps.add(legionId);
}

export function damageGate(sim: BreachLedgerSimulation, amount: number, hitX: number, hitZ: number): void {
  if (sim.gateBreached) return;
  const dmg = Math.max(1, amount);
  sim.gateHp = Math.max(0, sim.gateHp - dmg);
  sim.gateHitFlash = 1.0;
  sim.destructionEvents.push({
    id: sim.visualIdCounter++,
    kind: 'gate',
    x: hitX,
    y: 2.2,
    z: hitZ + 0.5,
    intensity: sim.gateHp <= 0 ? 2.2 : 0.65,
  });
  sim.feedback.record(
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
      shard: sim.shard,
      hitZone: HitZone.Torso,
      channel: DamageChannel.Siege,
      baseDamage: dmg,
      armorPenetration01: 0.5,
      impulseStrength: 10,
      impulseDir: { x: 0, y: 0.3, z: -1 },
      tick: sim.tick,
    },
    sim.shard,
    { x: hitX, y: 1.5, z: hitZ + 0.6 },
    { x: hitX, y: 1.5, z: hitZ + 3.0 },
    sim.config.playerTeam === TeamId.IronDawn ? TeamId.AbyssalCrown : TeamId.IronDawn,
    sim.tick,
  );

  if (sim.gateHp <= 0) {
    sim.gateBreached = true;
    sim.trauma = 0.85;
    sim.hitstopTimer = 0.075;
    sim.score += 350;
    sim.scrap += 45;
    sim.grantHeroXp(80, 0, sim.level.gateZ);
    sim.spawnRing(0, sim.level.gateZ, 10.5, '#f97316', 0.85);
    sim.addCallout(0, 4.5, sim.level.gateZ, 'OUTER GATE BREACHED!', '#f97316');
    sim.audioCues.push({ kind: 'siege', intensity: 1.0 });
    sim.ledger.append(
      sim.shard,
      sim.tick,
      LedgerEventType.GateBreached,
      JSON.stringify({ wave: sim.wave }),
    );
    sim.lastEventText = 'Outer Gate shattered! Push into the courtyard!';
  }
}

export function drainPendingHits(sim: BreachLedgerSimulation): void {
  if (sim.pendingHits.length === 0) return;

  const unitMap = new Map<string, SimSoldier>();
  unitMap.set(sim.commander.state.unitId, sim.commander);
  for (const s of sim.soldiers) {
    unitMap.set(s.state.unitId, s);
  }

  const gearBonus = sim.computeGearBonuses();
  const hits = sim.pendingHits.splice(0, sim.pendingHits.length);

  for (const pkt of hits) {
    const defender = unitMap.get(pkt.targetUnitId);
    const attacker = unitMap.get(pkt.attackerId);
    if (!defender || !defender.state.isAlive) continue;
    if (defender === sim.commander && sim.dodgeTimer > 0) continue;

    const isDefenderAlly = defender.team === sim.config.playerTeam;
    const isBraced =
      defender === sim.commander
        ? sim.activeStance === CombatStance.Braced
        : isDefenderAlly && sim.activeStance === CombatStance.Braced;
    const isShieldWall = isDefenderAlly && sim.activeFormation === FormationShape.ShieldWall;

    const flankMultBase =
      attacker === sim.commander
        ? getCommanderClass(sim.config.commanderClass).weaponSpec.flankMult + gearBonus.flankCritPct / 100
        : 1.4;
    const aspectFlank = attacker?.team === sim.config.playerTeam && sim.hasAspect('reaper_flank') ? 0.28 : 0;
    const crescentBonus =
      attacker?.team === sim.config.playerTeam &&
      sim.activeFormation === FormationShape.Crescent &&
      sim.hasAspect('crescent_jaws')
        ? 0.25
        : 0;
    const ringPoiseBonus =
      isDefenderAlly && sim.activeFormation === FormationShape.Ring && sim.hasAspect('ring_bulwark') ? 35 : 0;

    const res = CqcDamageSolver.resolve(
      pkt,
      {
        minRangeMeters: 0.4,
        maxRangeMeters: attacker?.reach ?? 3.0,
        arcDegrees: 140,
        poiseDamage: attacker?.poiseDamage ?? 16,
        guardBreakMult: attacker?.team === sim.config.playerTeam ? 1 + gearBonus.poiseBreakPct / 100 : 1.0,
        flankMult: flankMultBase + aspectFlank + crescentBonus,
        chargeMomentumBonus:
          attacker?.team === sim.config.playerTeam && sim.activeStance === CombatStance.Charging ? 0.55 : 0.1,
        detachChanceBonus01: attacker === sim.commander ? 0.38 : 0.18,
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
      pkt.hitZone === HitZone.Head ? 0 : pkt.hitZone === HitZone.Arms ? 18 : 6 + (sim.tick % 10),
      sim.tick,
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
      const knockSpeed = clamp(ratio * (res.wasGuarded ? 4.2 : 9.8), 1.5, defender === sim.commander ? 10 : 22);
      defender.knockVx += dx * knockSpeed;
      defender.knockVz += dz * knockSpeed;

      // Airborne launch & knockdown when attacker significantly outmatches defender!
      const canLaunch = defender.archetype !== 'boss' && (ratio >= 1.25 || (pkt.impulseDir.y > 0.55 && ratio >= 0.85));
      if (canLaunch && !res.wasGuarded) {
        defender.vy = Math.max(defender.vy, clamp(4.8 + ratio * 2.5, 5.2, 10.6));
        defender.knockdownTimer = Math.max(defender.knockdownTimer, clamp(0.65 + ratio * 0.35, 0.7, 1.55));
        if (attacker === sim.commander) {
          sim.destructionEvents.push({
            id: sim.visualIdCounter++,
            kind: 'launch',
            x: defender.x,
            y: 1.0,
            z: defender.z,
            intensity: 0.75,
          });
          if (defender.vy > 7.2) {
            sim.addCallout(defender.x, 2.8, defender.z, 'LAUNCHED!', '#38bdf8');
          } else {
            sim.addCallout(defender.x, 2.5, defender.z, 'KNOCKDOWN!', '#fb923c');
          }
        }
      }
    }

    if (res.wasGuarded && isDefenderAlly && attacker && attacker.state.isAlive) {
      if (sim.hasAspect('aegis_rebound') || sim.hasAspect('thunder_brace')) {
        const thorn = sim.hasAspect('thunder_brace') ? 18 : 12;
        attacker.hp = Math.max(0, attacker.hp - thorn);
        attacker.poise += 14;
        if (attacker.poise >= attacker.poiseMax) {
          attacker.poise = 0;
          attacker.stagger = 1.1;
        }
      }
    }

    if (attacker?.team === sim.config.playerTeam) {
      if (res.wasGuarded) sim.guardedHits++;
      if (res.sector === GuardSector.Front) sim.frontHits++;
      else if (res.sector === GuardSector.Flank) sim.flankHits++;
      else sim.rearHits++;
    }

    const appliedTotal = Math.max(1, res.finalPartDamage + res.spilloverDamage);
    defender.hp = Math.max(0, defender.hp - appliedTotal);

    const isFlankCrit = res.sector !== GuardSector.Front && !res.wasGuarded;
    if (
      defender.team !== sim.config.playerTeam &&
      (attacker === sim.commander || isFlankCrit || (sim.tick % 12 === 0 && appliedTotal > 10))
    ) {
      const displayDmg = Math.round(appliedTotal * (attacker === sim.commander ? 16 : 9));
      const label = isFlankCrit ? `${displayDmg.toLocaleString()} CRIT` : displayDmg.toLocaleString();
      sim.addCallout(
        defender.x + ((sim.tick % 5) - 2) * 0.25,
        defender.archetype === 'boss' ? 3.8 : 2.5,
        defender.z,
        label,
        isFlankCrit ? '#ff5f2e' : '#ffb84d',
      );
    }

    sim.feedback.record(
      res,
      pkt,
      sim.shard,
      { x: defender.x, y: (defender.archetype === 'boss' ? 2.1 : 1.35) + defender.y, z: defender.z },
      attacker ? { x: attacker.x, y: 1.3, z: attacker.z } : { x: defender.x, y: 1.3, z: defender.z + 2 },
      defender.team,
      sim.tick,
    );

    if (res.detachedPart) {
      sim.partsDetached++;
      sim.score += 25;
      sim.audioCues.push({ kind: 'detach', intensity: 0.9 });
      sim.ledger.append(
        sim.shard,
        sim.tick,
        LedgerEventType.PartDetached,
        JSON.stringify({ unit: defender.state.unitId, part: res.partIndex }),
      );
      if (isDefenderAlly) {
        sim.squadMorale01 = Math.max(0.15, sim.squadMorale01 - 0.035);
      }
    } else if (res.wasGuarded && sim.rng() < 0.35) {
      sim.audioCues.push({ kind: 'parry', intensity: 0.6 });
    } else if (attacker === sim.commander) {
      sim.audioCues.push({ kind: 'hit', intensity: 0.85 });
    }

    const cat = computeCatalogStats(sim.catalog, sim.heroLevel);
    if (attacker === sim.commander && cat.heroLifestealPct > 0 && defender.team !== sim.config.playerTeam) {
      const healAmt = Math.min(28, appliedTotal * cat.heroLifestealPct * 2.5);
      sim.commander.hp = Math.min(sim.commander.maxHp, sim.commander.hp + healAmt);
    }

    if (defender.hp <= 0 && defender.state.isAlive) {
      defender.state.isAlive = false;
      defender.koTimer = 0.01;
      // Immediate formation gap-closing whenever ANY allied soldier falls!
      if (isDefenderAlly && defender !== sim.commander) {
        sim.formationDirty = true;
        sim.squadMorale01 = Math.max(cat.moraleFloor, sim.squadMorale01 - 0.05);
      }

      if (defender !== sim.commander && defender.team !== sim.config.playerTeam) {
        sim.kills++;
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

        sim.score += pts;
        sim.scrap += Math.round(baseScrap * cat.scrapGainMult);
        sim.grantHeroXp(Math.round(baseXp * cat.xpGainMult), defender.x, defender.z);

        // POST-KILL BONUS ORBS: restore Hero HP, Unit HP, or Unit Count!
        const dropRoll = sim.rng();
        const dropChance =
          (defender.archetype === 'boss' || isMonster ? 1.0 : defender.archetype === 'brute' ? 0.65 : 0.36) *
          cat.postKillOrbRateMult;
        if (dropRoll < dropChance) {
          const pickRoll = (sim.kills * 37 + sim.tick) % 10;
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
          sim.restoreOrbs.push({
            id: sim.visualIdCounter++,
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
          sim.spawnRing(defender.x, defender.z, 8.5, '#f59e0b', 0.65);
          for (const other of sim.soldiers) {
            if (other.team !== sim.config.playerTeam && other.state.isAlive && Math.hypot(other.x - defender.x, other.z - defender.z) < 12) {
              other.stagger = Math.max(other.stagger, 1.15);
            }
          }
        }

        sim.ledger.append(
          sim.shard,
          sim.tick,
          LedgerEventType.UnitKilled,
          JSON.stringify({ unit: defender.state.unitId, boss: defender.archetype === 'boss', monster: isMonster }),
        );

        if (defender.archetype === 'boss' || sim.kills === 1 || sim.kills % 6 === 0) {
          const force =
            defender.archetype === 'boss'
              ? LootRarity.Mythic
              : sim.kills === 1
                ? LootRarity.Legendary
                : undefined;
          const baseItem = generateDeterministicLoot(sim.lootCounter++ * 73 + sim.tick, sim.config.riftTier, force);
          const item: LootItem =
            sim.kills === 1
              ? { ...baseItem, name: 'Worn Halberd of the Breach', slot: GearSlot.Weapon, rarity: LootRarity.Legendary }
              : baseItem;
          sim.lootDrops.push({ id: item.id, x: defender.x, z: defender.z, item, age: 0 });
          sim.audioCues.push({ kind: 'loot', intensity: 0.9 });
        }

        if (defender.archetype === 'boss') {
          sim.hitstopTimer = 0.085;
          sim.trauma = 0.9;
          sim.addCallout(defender.x, 4.4, defender.z, 'WARDEN SLAIN!', '#fde047');
        }
      }
    }
  }
}

export function fireProjectile(
  sim: BreachLedgerSimulation,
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
  sim.projectiles.push({
    id: sim.visualIdCounter++,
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
    sim.spawnRing(targetX, targetZ, radius, team === sim.config.playerTeam ? '#fb923c' : '#ef4444', duration);
  }
}

export function updateProjectiles(sim: BreachLedgerSimulation, dt: number): void {
  for (let i = sim.projectiles.length - 1; i >= 0; i--) {
    const p = sim.projectiles[i];
    p.progress += dt / p.duration;
    const t = Math.min(1, p.progress);
    p.x = p.startX + (p.targetX - p.startX) * t;
    p.z = p.startZ + (p.targetZ - p.startZ) * t;
    p.y = Math.sin(t * Math.PI) * (p.kind === 'boulder' ? 14 : p.kind === 'mortar' ? 11 : 3.2);

    if (p.progress >= 1) {
      if (p.kind !== 'bolt') {
        sim.spawnRing(p.targetX, p.targetZ, p.radius, p.team === sim.config.playerTeam ? '#f97316' : '#ef4444', 0.52);
        sim.trauma = Math.min(1, sim.trauma + 0.22);
        sim.audioCues.push({ kind: 'siege', intensity: 0.7 });
      }

      if (p.team === sim.config.playerTeam) {
        sim.performRadiusAttack(p.targetX, p.targetZ, p.radius, p.damage, DamageChannel.Siege, 45, 0.5, p.strength, p.kind === 'boulder');
      } else {
        const targets = [sim.commander, ...sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive)];
        for (const tgt of targets) {
          if (Math.hypot(tgt.x - p.targetX, tgt.z - p.targetZ) <= p.radius) {
            const inv = 1 / Math.max(0.01, Math.hypot(tgt.x - p.targetX, tgt.z - p.targetZ));
            sim.pendingHits.push({
              attackerId: 'enemy_artillery',
              targetUnitId: tgt.state.unitId,
              shard: sim.shard,
              hitZone: HitZone.Torso,
              channel: p.kind === 'bolt' ? DamageChannel.Pierce : DamageChannel.Siege,
              baseDamage: p.damage,
              armorPenetration01: 0.3,
              impulseStrength: p.strength,
              impulseDir: { x: (tgt.x - p.targetX) * inv, y: p.kind === 'mortar' ? 0.55 : 0.1, z: (tgt.z - p.targetZ) * inv },
              tick: sim.tick,
            });
          }
        }
      }
      sim.projectiles.splice(i, 1);
    }
  }
}
