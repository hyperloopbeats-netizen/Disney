// ============================================================================
// BREACHLEDGER MASTER C# BUNDLE (Godot 4 / .NET C# - Deterministic CQC & VFX)
// Author / Creator: XimiK
// Contains:
//   1. AnatomyCqcMap (0-49 part zones, guard coverage, cripple/reach modifiers)
//   2. CqcDamageSolver (Front/Flank/Rear sector, guard mitigation, poise, detach)
//   3. FormationRoleSolver (Dynamic Frontliner / ReachSupport / Flanker slots)
//   4. ImpactFeedbackBuffer (Bounded queue + batch drain + faction-aware events)
//   5. BloodSplatterPool (Pooled MultiMesh quads + projected Decal ring)
//   6. SparkBurstPool (Pooled MultiMesh velocity-stretched sparks & embers)
//   7. CqcTacticalHudController (Roles, sector hits, flank-wrap pressure bar)
//   8. Test Harnesses (Checkpoint tamper, CQC clash, Feedback budget)
//   9. BreachLedgerMasterRunner (CLI/headless entry point)
// ============================================================================

using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using Godot;

namespace BreachLedger.Core
{
    public enum TeamId : byte { IronDawn = 0, AbyssalCrown = 1 }
    public enum DamageChannel : byte { Slash = 0, Pierce = 1, Blunt = 2, Siege = 3 }
    public enum HitZone : byte { Head = 0, Torso = 1, Arms = 2, Legs = 3, Banner = 4 }
    public enum LedgerEventType : byte { UnitKilled = 1, PartDetached = 2, SquadRouted = 3, CheckpointSaved = 4 }

    public readonly record struct ShardId(int X, int Y, int Epoch)
    {
        public override string ToString() => $"{X}:{Y}@{Epoch}";
    }

    public readonly record struct HitPacket(
        string AttackerId,
        string TargetUnitId,
        ShardId Shard,
        HitZone HitZone,
        DamageChannel Channel,
        float BaseDamage,
        float ArmorPenetration01,
        float ImpulseStrength,
        Vector3 ImpulseDir,
        long Tick
    );

    public sealed class LedgerKernel
    {
        private readonly List<string> _entries = new();
        private string _chainHash = "GENESIS";

        public int Count => _entries.Count;
        public string HeadHash => _chainHash;

        public void Append(ShardId shard, long tick, LedgerEventType type, string payloadJson)
        {
            string raw = $"{_chainHash}|{shard}|{tick}|{(int)type}|{payloadJson}";
            byte[] digest = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
            _chainHash = Convert.ToHexString(digest).ToLowerInvariant();
            _entries.Add($"{tick}:{type}:{_chainHash[..12]}");
        }

        public string ComputeCheckpointDigest(string statePayload)
        {
            byte[] digest = SHA256.HashData(Encoding.UTF8.GetBytes($"{_chainHash}|{statePayload}"));
            return Convert.ToHexString(digest).ToLowerInvariant();
        }

        public bool VerifyCheckpoint(string statePayload, string expectedDigest) =>
            string.Equals(ComputeCheckpointDigest(statePayload), expectedDigest, StringComparison.OrdinalIgnoreCase);

        public void Reset()
        {
            _entries.Clear();
            _chainHash = "GENESIS";
        }
    }
}

namespace BreachLedger.Nav
{
    public enum FormationShape : byte { ShieldWall = 0, Wedge = 1, Crescent = 2, Ring = 3 }
    public enum CombatStance : byte { Advance = 0, Braced = 1, Charging = 2, Rally = 3 }
}

namespace BreachLedger.Units
{
    using BreachLedger.Core;

    public sealed class SoldierState
    {
        public const int AnatomyParts = 50;

        public string UnitId { get; }
        public string TemplateId { get; }
        public ShardId CurrentShard { get; set; }
        public float LoadoutScale { get; set; }
        public bool IsAlive { get; set; } = true;
        public float[] Hp { get; } = new float[AnatomyParts];
        public bool[] Detached { get; } = new bool[AnatomyParts];

        public SoldierState(string unitId, string templateId, ShardId shard, float loadoutScale = 1f)
        {
            UnitId = unitId;
            TemplateId = templateId;
            CurrentShard = shard;
            LoadoutScale = loadoutScale;
        }
    }
}

namespace BreachLedger.Combat
{
    using BreachLedger.Core;
    using BreachLedger.Nav;
    using BreachLedger.Units;

    // ------------------------------------------------------------------------
    // 1. 50-PART ANATOMY CQC MAP
    // ------------------------------------------------------------------------
    public enum AnatomyHitZone : byte
    {
        Head = 0,
        Torso = 1,
        OffHandOrWeaponArm = 2,
        SwordArm = 3,
        Legs = 4,
        BannerRig = 5
    }

    public readonly record struct AnatomyPartSpec(
        int PartIndex,
        AnatomyHitZone Zone,
        float GuardCoverage01,
        float ReachPenaltyPerDetachMeters,
        float SpeedPenaltyPerDetach01,
        float DamagePenaltyPerDetach01,
        float MoralePenaltyPerDetach01,
        float PoiseShockMult
    );

    public static class AnatomyCqcMap
    {
        public const int PartCount = 50;
        private static readonly AnatomyPartSpec[] Specs = BuildSpecs();

        public static AnatomyPartSpec Get(int partIndex) =>
            Specs[Math.Clamp(partIndex, 0, PartCount - 1)];

        public static AnatomyPartSpec ComputeModifiers(ReadOnlySpan<bool> detached)
        {
            float guardSum = 0f;
            int guardCount = 0;
            float reachPen = 0f, speedPen = 0f, dmgPen = 0f, moralePen = 0f, poiseMult = 1f;

            int len = Math.Min(detached.Length, PartCount);
            for (int i = 0; i < len; i++)
            {
                var spec = Specs[i];
                if (!detached[i])
                {
                    if (spec.GuardCoverage01 > 0f) { guardSum += spec.GuardCoverage01; guardCount++; }
                    continue;
                }
                reachPen += spec.ReachPenaltyPerDetachMeters;
                speedPen += spec.SpeedPenaltyPerDetach01;
                dmgPen += spec.DamagePenaltyPerDetach01;
                moralePen += spec.MoralePenaltyPerDetach01;
                poiseMult = Math.Max(poiseMult, spec.PoiseShockMult);
            }

            float avgGuard = guardCount > 0 ? guardSum / guardCount : 0f;
            return new AnatomyPartSpec(
                -1, AnatomyHitZone.Torso,
                Math.Clamp(avgGuard, 0f, 1f),
                Math.Clamp(reachPen, 0f, 1.5f),
                Math.Clamp(speedPen, 0f, 0.75f),
                Math.Clamp(dmgPen, 0f, 0.80f),
                Math.Clamp(moralePen, 0f, 0.85f),
                poiseMult
            );
        }

        private static AnatomyPartSpec[] BuildSpecs()
        {
            var arr = new AnatomyPartSpec[PartCount];
            for (int i = 0; i < PartCount; i++)
            {
                if (i <= 5)
                {
                    float guard = i switch { 2 => 0.45f, 3 or 4 => 0.30f, 0 => 0.25f, 1 => 0.20f, _ => 0.15f };
                    float poise = i == 0 ? 1.65f : (i is 3 or 4 ? 1.25f : 1.15f);
                    arr[i] = new(i, AnatomyHitZone.Head, guard, 0f, 0f, 0.03f, i == 5 ? 0.08f : 0.02f, poise);
                }
                else if (i <= 17)
                {
                    float guard = i is 6 or 7 or 8 ? 0.82f : (i == 14 ? 0.20f : 0.60f);
                    float dmg = i is 7 or 8 ? 0.06f : 0.02f;
                    float poise = i == 11 ? 1.35f : (i == 14 ? 1.50f : 1.05f);
                    arr[i] = new(i, AnatomyHitZone.Torso, guard, 0f, i is 12 or 13 or 17 ? 0.04f : 0f, dmg, 0.01f, poise);
                }
                else if (i <= 27)
                {
                    float guard = i is 18 or 19 ? 0.93f : 0.68f;
                    arr[i] = new(i, AnatomyHitZone.OffHandOrWeaponArm, guard, 0f, 0f, 0.01f, 0.01f, 1.0f);
                }
                else if (i <= 32)
                {
                    float guard = i == 28 ? 0.45f : 0.30f;
                    float reach = i is 29 or 30 ? 0.22f : 0.05f;
                    float dmg = i is 28 or 32 ? 0.12f : 0.07f;
                    arr[i] = new(i, AnatomyHitZone.SwordArm, guard, reach, 0f, dmg, 0.01f, 1.1f);
                }
                else if (i <= 43)
                {
                    float guard = i is 35 or 36 or 37 or 38 ? 0.36f : 0.24f;
                    float spd = i is 35 or 36 ? 0.14f : 0.08f;
                    arr[i] = new(i, AnatomyHitZone.Legs, guard, 0f, spd, 0f, 0.01f, 1.15f);
                }
                else
                {
                    float guard = i is 46 or 47 ? 0.05f : 0f;
                    float morale = i is 44 or 45 ? 0.14f : 0.06f;
                    arr[i] = new(i, AnatomyHitZone.BannerRig, guard, 0f, 0f, 0.01f, morale, 1.0f);
                }
            }
            return arr;
        }
    }

    // ------------------------------------------------------------------------
    // 2. DETERMINISTIC CQC DAMAGE, GUARD, FLANK, POISE & DETACHMENT SOLVER
    // ------------------------------------------------------------------------
    public enum GuardSector : byte { Front = 0, Flank = 1, Rear = 2 }

    public readonly record struct CqcWeaponSpec(
        float MinRangeMeters,
        float MaxRangeMeters,
        float ArcDegrees,
        float PoiseDamage,
        float GuardBreakMult,
        float FlankMult,
        float ChargeMomentumBonus,
        float DetachChanceBonus01,
        float SpilloverRatio01
    );

    public readonly record struct CqcDefenseState(
        float DefenderYawRad,
        float GuardArcDegrees,
        bool IsBraced,
        bool IsShieldWall,
        float PoiseCurrent,
        float PoiseMax,
        float StaggerRemainingSeconds
    );

    public readonly record struct CqcResolution(
        int PartIndex,
        AnatomyHitZone Zone,
        GuardSector Sector,
        float FinalPartDamage,
        float SpilloverDamage,
        float GuardAbsorbed,
        float NextPoise,
        float NextStaggerSeconds,
        bool DetachedPart,
        bool TriggeredStagger,
        bool WasGuarded,
        float SuggestedFlash01
    );

    public static class CqcDamageSolver
    {
        public static GuardSector ClassifySector(float defenderYawRad, Vector3 defenderPos, Vector3 attackerPos, float guardArcDeg = 120f)
        {
            Vector3 forward = new Vector3(MathF.Sin(defenderYawRad), 0f, MathF.Cos(defenderYawRad));
            Vector3 toAttacker = attackerPos - defenderPos;
            toAttacker.Y = 0f;
            if (toAttacker.LengthSquared() < 0.0001f) return GuardSector.Front;

            float angleDeg = MathF.RadToDeg(MathF.Acos(Math.Clamp(forward.Dot(toAttacker.Normalized()), -1f, 1f)));
            float halfGuard = Math.Clamp(guardArcDeg * 0.5f, 15f, 175f);
            if (angleDeg <= halfGuard) return GuardSector.Front;
            return angleDeg >= 125f ? GuardSector.Rear : GuardSector.Flank;
        }

        public static CqcResolution Resolve(
            in HitPacket packet,
            in CqcWeaponSpec weapon,
            in CqcDefenseState defense,
            SoldierState defender,
            Vector3 attackerPos,
            Vector3 defenderPos,
            int preferredPartIndex,
            long tick)
        {
            int partIndex = SelectPartIndex(defender, preferredPartIndex, packet.Tick == 0 ? tick : packet.Tick);
            var partSpec = AnatomyCqcMap.Get(partIndex);
            var sector = ClassifySector(defense.DefenderYawRad, defenderPos, attackerPos, defense.GuardArcDegrees);

            float sectorMult = sector switch
            {
                GuardSector.Front => 1.0f,
                GuardSector.Flank => Math.Max(1.0f, weapon.FlankMult),
                _ => Math.Max(1.15f, weapon.FlankMult * 1.25f)
            };

            float stanceVuln = defense.StaggerRemainingSeconds > 0f ? 1.28f : 1.0f;
            float chargeScale = sector == GuardSector.Front
                ? 1.0f + Math.Max(0f, weapon.ChargeMomentumBonus) * 0.35f
                : 1.0f + Math.Max(0f, weapon.ChargeMomentumBonus) * 0.60f;

            float effectivePen = packet.Channel switch
            {
                DamageChannel.Siege => Math.Clamp(packet.ArmorPenetration01 + 0.40f, 0f, 1f),
                DamageChannel.Pierce => Math.Clamp(packet.ArmorPenetration01 + 0.20f, 0f, 1f),
                DamageChannel.Blunt => Math.Clamp(packet.ArmorPenetration01 + 0.12f, 0f, 1f),
                _ => packet.ArmorPenetration01
            };

            float rawDamage = Math.Max(0f, packet.BaseDamage) * sectorMult * stanceVuln * chargeScale;
            float guardAbsorbed = 0f;
            bool wasGuarded = false;

            if (sector == GuardSector.Front && defense.StaggerRemainingSeconds <= 0f)
            {
                float stanceBonus = defense.IsShieldWall ? 0.35f : (defense.IsBraced ? 0.22f : 0.05f);
                float channelGuardFactor = packet.Channel switch
                {
                    DamageChannel.Blunt => 0.35f,
                    DamageChannel.Siege => 0.20f,
                    DamageChannel.Pierce => 0.72f,
                    _ => 0.85f
                };

                float guardRatio = Math.Clamp(
                    (partSpec.GuardCoverage01 + stanceBonus) * channelGuardFactor * (1f - effectivePen * 0.65f) / Math.Max(0.25f, weapon.GuardBreakMult),
                    0f, 0.85f
                );

                guardAbsorbed = rawDamage * guardRatio;
                wasGuarded = guardRatio >= 0.18f;
            }

            float postGuardDamage = Math.Max(0f, rawDamage - guardAbsorbed);
            float currentHp = defender.Hp[partIndex];
            float appliedDamage = Math.Min(currentHp, postGuardDamage);
            float remainder = Math.Max(0f, postGuardDamage - currentHp);
            float nextHp = Math.Max(0f, currentHp - postGuardDamage);
            defender.Hp[partIndex] = nextHp;

            float spillover = remainder * Math.Clamp(weapon.SpilloverRatio01, 0f, 0.75f);
            if (spillover > 0f && partIndex != 6 && defender.Hp.Length > 6)
                defender.Hp[6] = Math.Max(0f, defender.Hp[6] - spillover);

            float sectorPoiseMult = sector == GuardSector.Rear ? 1.45f : (sector == GuardSector.Flank ? 1.20f : 1.0f);
            float poiseGain = (weapon.PoiseDamage + guardAbsorbed * 0.35f) * partSpec.PoiseShockMult * sectorPoiseMult;
            float nextPoise = defense.PoiseCurrent + poiseGain;
            float nextStagger = defense.StaggerRemainingSeconds;
            bool triggeredStagger = false;

            if (defense.PoiseMax > 0f && nextPoise >= defense.PoiseMax)
            {
                nextPoise = 0f;
                nextStagger = Math.Max(nextStagger, 1.15f);
                triggeredStagger = true;
            }

            bool detachedPart = false;
            if (!defender.Detached[partIndex] && nextHp <= 0.001f)
            {
                float detachScore = Math.Clamp(
                    0.45f + weapon.DetachChanceBonus01 + (triggeredStagger ? 0.25f : 0f) + (sector == GuardSector.Rear ? 0.15f : 0f),
                    0f, 1f
                );
                uint hash = DeterministicHash(defender.UnitId, partIndex, tick);
                float roll01 = (hash & 0xFFFF) / 65535f;
                if (roll01 <= detachScore)
                {
                    defender.Detached[partIndex] = true;
                    detachedPart = true;
                }
            }

            float flash01 = wasGuarded && !detachedPart
                ? Math.Clamp(0.25f + guardAbsorbed * 0.01f, 0.25f, 0.45f)
                : Math.Clamp(0.55f + postGuardDamage * 0.02f, 0.55f, 1.0f);

            return new CqcResolution(
                partIndex, partSpec.Zone, sector, appliedDamage, spillover, guardAbsorbed,
                nextPoise, nextStagger, detachedPart, triggeredStagger, wasGuarded, flash01
            );
        }

        private static int SelectPartIndex(SoldierState defender, int preferredPartIndex, long tick)
        {
            int count = Math.Min(AnatomyCqcMap.PartCount, defender.Hp.Length);
            int clampedPref = Math.Clamp(preferredPartIndex, 0, count - 1);
            if (!defender.Detached[clampedPref] && defender.Hp[clampedPref] > 0f) return clampedPref;

            int start = (int)((ulong)tick % (ulong)count);
            for (int offset = 0; offset < count; offset++)
            {
                int idx = (start + offset) % count;
                if (!defender.Detached[idx] && defender.Hp[idx] > 0f) return idx;
            }
            return clampedPref;
        }

        private static uint DeterministicHash(string unitId, int partIndex, long tick)
        {
            unchecked
            {
                uint h = 2166136261u;
                for (int i = 0; i < unitId.Length; i++) { h ^= unitId[i]; h *= 16777619u; }
                h ^= (uint)partIndex * 374761393u;
                h ^= (uint)(tick ^ (tick >>> 32)) * 668265263u;
                h ^= h >>> 13;
                h *= 1274126177u;
                return h ^ (h >>> 16);
            }
        }
    }

    // ------------------------------------------------------------------------
    // 3. DYNAMIC FORMATION ROLE SOLVER
    // ------------------------------------------------------------------------
    public enum FormationRole : byte { Frontliner = 0, ReachSupport = 1, Flanker = 2 }

    public readonly record struct FormationSlotAssignment(
        int SlotIndex, FormationRole Role, Vector3 LocalOffset,
        float YawTrimRad, float GuardArcScale, float ReachBonusMeters, float FlankPriority01
    );

    public readonly record struct FormationSolveOptions(
        FormationShape Formation, CombatStance Stance, int Headcount,
        float SpacingMeters = 1.65f, float RowDepthMeters = 1.85f,
        float Morale01 = 1.0f, bool HasEnemyContact = false, float EnemyFrontWidthMeters = 8.0f
    );

    public static class FormationRoleSolver
    {
        public static void Solve(in FormationSolveOptions options, List<FormationSlotAssignment> output)
        {
            output.Clear();
            int n = Math.Max(0, options.Headcount);
            if (n == 0) return;

            ComputeRoleQuotas(in options, out int frontTarget, out int flankTarget, out int supportTarget);
            float spacing = Math.Max(0.8f, options.SpacingMeters);
            float depth = Math.Max(1.0f, options.RowDepthMeters);

            var roles = new FormationRole[n];
            AssignRoles(n, frontTarget, flankTarget, supportTarget, options.Formation, roles);

            int frontIdx = 0, supportIdx = 0, flankL = 0, flankR = 0;
            for (int i = 0; i < n; i++)
            {
                var role = roles[i];
                Vector3 offset;
                float yawTrim = 0f, guardScale = 1f, reachBonus = 0f, flankPriority = 0f;

                if (role == FormationRole.Flanker)
                {
                    bool left = flankL <= flankR;
                    int wingRank = left ? flankL++ : flankR++;
                    float sign = left ? -1f : 1f;
                    float spread = Math.Max(spacing * 1.45f, options.EnemyFrontWidthMeters * 0.55f);
                    offset = new Vector3(sign * (spread + wingRank * spacing * 0.85f), 0f,
                        options.Formation == FormationShape.Wedge ? -depth * (0.65f + wingRank * 0.45f) : depth * (0.25f - wingRank * 0.35f));
                    yawTrim = sign * (options.Stance == CombatStance.Charging ? -0.18f : 0.42f);
                    guardScale = 0.72f; reachBonus = 0.15f; flankPriority = 0.90f;
                }
                else if (role == FormationRole.ReachSupport)
                {
                    int cols = Math.Max(1, Math.Min(frontTarget, 8));
                    int col = supportIdx % cols;
                    int extra = supportIdx++ / cols;
                    float cx = (col - (cols - 1) * 0.5f) * (spacing * 1.08f);
                    float z = -(depth * (1.0f + extra * 0.85f));
                    if (options.Formation == FormationShape.Wedge) z -= Math.Abs(cx) * 0.25f;
                    offset = new Vector3(cx, 0f, z);
                    guardScale = 0.80f; reachBonus = 1.15f; flankPriority = 0.15f;
                }
                else
                {
                    int cols = Math.Max(1, frontTarget);
                    int col = frontIdx % cols;
                    int subRank = frontIdx++ / cols;
                    float s = options.Formation == FormationShape.ShieldWall ? spacing * 0.88f : spacing;
                    float cx = (col - (cols - 1) * 0.5f) * s;
                    float z = options.Formation == FormationShape.Wedge
                        ? -Math.Abs(cx) * 0.55f - subRank * depth
                        : subRank * -(options.Formation == FormationShape.ShieldWall ? depth * 0.75f : depth);
                    offset = new Vector3(cx, 0f, z);
                    guardScale = options.Formation == FormationShape.ShieldWall ? 1.25f : 1.0f;
                    flankPriority = 0.35f;
                }

                output.Add(new FormationSlotAssignment(i, role, offset, yawTrim, guardScale, reachBonus, flankPriority));
            }
        }

        private static void ComputeRoleQuotas(in FormationSolveOptions opts, out int front, out int flank, out int support)
        {
            int n = opts.Headcount;
            if (n <= 3) { front = n; flank = 0; support = 0; return; }

            (float fR, float flR, float sR) = opts.Formation switch
            {
                FormationShape.ShieldWall => (0.58f, 0.08f, 0.34f),
                FormationShape.Wedge => (0.48f, 0.34f, 0.18f),
                _ => (0.46f, 0.28f, 0.26f)
            };

            if (opts.Stance == CombatStance.Braced) { fR += 0.10f; flR -= 0.12f; sR += 0.02f; }
            else if (opts.Stance == CombatStance.Charging) { flR += 0.08f; sR -= 0.08f; }

            if (opts.Morale01 < 0.45f)
            {
                float shift = (0.45f - opts.Morale01) * 0.45f;
                flR = Math.Max(0f, flR - shift);
                fR += shift * 0.7f;
                sR += shift * 0.3f;
            }
            if (!opts.HasEnemyContact || n < 6) flR *= 0.25f;

            float sum = Math.Max(0.001f, fR + flR + sR);
            front = Math.Max(1, (int)Math.Round(n * (fR / sum)));
            flank = n >= 6 ? Math.Max(0, (int)Math.Round(n * (flR / sum))) : 0;
            if (front + flank > n) flank = Math.Max(0, n - front);
            support = Math.Max(0, n - front - flank);
        }

        private static void AssignRoles(int n, int frontTarget, int flankTarget, int supportTarget, FormationShape shape, Span<FormationRole> roles)
        {
            roles.Fill(FormationRole.Frontliner);
            int assignedFlank = 0, assignedSupport = 0;

            if (shape != FormationShape.Wedge)
            {
                for (int step = 0; step < n && assignedFlank < flankTarget; step++)
                {
                    int idx = (step % 2 == 0) ? (n - 1 - step / 2) : (step / 2);
                    if (idx >= 0 && idx < n && roles[idx] == FormationRole.Frontliner) { roles[idx] = FormationRole.Flanker; assignedFlank++; }
                }
            }
            else
            {
                for (int i = n - 1; i >= 0 && assignedFlank < flankTarget; i--)
                    if (roles[i] == FormationRole.Frontliner) { roles[i] = FormationRole.Flanker; assignedFlank++; }
            }

            int fCount = 0;
            for (int i = 0; i < n; i++)
            {
                if (roles[i] == FormationRole.Frontliner && ++fCount > frontTarget && assignedSupport < supportTarget)
                {
                    roles[i] = FormationRole.ReachSupport;
                    assignedSupport++;
                }
            }
        }
    }

    // ------------------------------------------------------------------------
    // 4. IMPACT FEEDBACK EVENT & BOUNDED QUEUE BUFFER
    // ------------------------------------------------------------------------
    public enum ImpactSurfaceKind : byte { ArmorPlate = 0, ShieldSteel = 1, Flesh = 2, SiegeStone = 3 }

    public readonly record struct ImpactFeedbackEvent(
        ShardId Shard,
        TeamId VictimTeam,
        Vector3 WorldPos,
        Vector3 Normal,
        Vector3 IncomingDir,
        ImpactSurfaceKind Surface,
        bool WasGuarded,
        bool DetachedPart,
        bool TriggeredStagger,
        float Intensity01,
        long Tick
    );

    public sealed class ImpactFeedbackBuffer
    {
        private readonly Queue<ImpactFeedbackEvent> _queue = new(512);

        public int Count => _queue.Count;
        public void Clear() => _queue.Clear();

        public void Record(
            in CqcResolution res, in HitPacket packet, ShardId shard,
            Vector3 worldPos, Vector3 attackerPos, TeamId defenderTeam, long tick)
        {
            Vector3 incoming = worldPos - attackerPos;
            incoming = incoming.LengthSquared() < 0.0001f
                ? (packet.ImpulseDir.LengthSquared() > 0.0001f ? packet.ImpulseDir : Vector3.Forward)
                : incoming.Normalized();

            Vector3 normal = -incoming;
            normal.Y = Math.Max(0.15f, normal.Y + 0.25f);
            normal = normal.Normalized();

            ImpactSurfaceKind surface = packet.Channel == DamageChannel.Siege
                ? ImpactSurfaceKind.SiegeStone
                : (res.WasGuarded ? ImpactSurfaceKind.ShieldSteel
                    : (res.Zone is AnatomyHitZone.Head or AnatomyHitZone.Legs ? ImpactSurfaceKind.Flesh : ImpactSurfaceKind.ArmorPlate));

            float intensity = Math.Clamp((res.FinalPartDamage + res.GuardAbsorbed * 0.5f) / 28f + (res.DetachedPart ? 0.55f : 0f), 0.2f, 1.5f);
            _queue.Enqueue(new ImpactFeedbackEvent(shard, defenderTeam, worldPos, normal, incoming, surface, res.WasGuarded, res.DetachedPart, res.TriggeredStagger, intensity, tick));
        }

        public int DrainBatch(int maxCount, List<ImpactFeedbackEvent> sink)
        {
            int drained = 0;
            while (drained < maxCount && _queue.Count > 0)
            {
                sink.Add(_queue.Dequeue());
                drained++;
            }
            return drained;
        }
    }

    // ------------------------------------------------------------------------
    // 5. POOLED BLOOD SPLATTER MULTIMESH + DECAL RING
    // ------------------------------------------------------------------------
    public sealed partial class BloodSplatterPool : Node3D
    {
        [Export] public int MaxQuadInstances = 384;
        [Export] public int MaxProjectedDecals = 24;
        [Export] public float DefaultLifetimeSeconds = 28f;
        [Export] public int AtlasTileCount = 4;
        [Export] public ShaderMaterial? QuadMaterial;
        [Export] public bool LowGoreMode = false;

        private struct Entry
        {
            public Vector3 Position;
            public float YawRad, Scale, AgeSeconds, LifetimeSeconds, Intensity;
            public int TileIndex;
            public Color Tint;
            public bool Active;
        }

        private MultiMesh _multiMesh = null!;
        private Entry[] _entries = Array.Empty<Entry>();
        private int _cursor;
        private readonly List<Decal> _decals = new();
        private int _decalCursor;

        private static readonly Color IronDawnBlood = new(0.46f, 0.03f, 0.05f, 0.92f);
        private static readonly Color AbyssalIchor = new(0.16f, 0.04f, 0.24f, 0.92f);
        private static readonly Color LowGoreTint = new(0.24f, 0.26f, 0.30f, 0.65f);

        public override void _Ready()
        {
            _entries = new Entry[Math.Max(16, MaxQuadInstances)];
            _multiMesh = new MultiMesh
            {
                TransformFormat = MultiMesh.TransformFormatEnum.Transform3D,
                UseColors = true,
                UseCustomData = true,
                Mesh = new QuadMesh { Size = Vector2.One, Orientation = PlaneMesh.OrientationEnum.Y },
                InstanceCount = _entries.Length
            };

            var batch = new MultiMeshInstance3D
            {
                Name = "SplatterQuadBatch",
                Multimesh = _multiMesh,
                CastShadow = GeometryInstance3D.ShadowCastingSetting.Off,
                MaterialOverride = QuadMaterial
            };
            AddChild(batch);

            for (int i = 0; i < Math.Max(0, MaxProjectedDecals); i++)
            {
                var d = new Decal { Visible = false, Size = new Vector3(1.4f, 1.4f, 0.8f), CullMask = 1u };
                AddChild(d);
                _decals.Add(d);
            }
            ClearAll();
        }

        public void SpawnSplatter(TeamId victimTeam, Vector3 worldPos, Vector3 normal, float scaleMeters, float intensity01, long tick)
        {
            Color tint = LowGoreMode ? LowGoreTint : (victimTeam == TeamId.AbyssalCrown ? AbyssalIchor : IronDawnBlood);
            float scale = Math.Clamp(scaleMeters, 0.35f, 3.2f) * (LowGoreMode ? 0.65f : 1f);
            float intensity = Math.Clamp(intensity01, 0.15f, 1.4f) * (LowGoreMode ? 0.55f : 1f);

            uint h = (uint)(tick * 374761393L) ^ (uint)(_cursor * 668265263);
            int tile = (int)(h % (uint)Math.Max(1, AtlasTileCount));
            float yaw = ((h >> 8) & 0xFF) / 255f * MathF.Tau;

            if (normal.Y < 0.65f && _decals.Count > 0)
            {
                var d = _decals[_decalCursor];
                _decalCursor = (_decalCursor + 1) % _decals.Count;
                d.GlobalPosition = worldPos + normal.Normalized() * 0.15f;
                d.LookAt(d.GlobalPosition - normal.Normalized(), Vector3.Up);
                d.RotateObjectLocal(Vector3.Forward, yaw);
                d.Size = new Vector3(scale, scale, 0.9f);
                d.Modulate = tint;
                d.Visible = true;
                return;
            }

            int slot = _cursor;
            _cursor = (_cursor + 1) % _entries.Length;
            _entries[slot] = new Entry { Position = worldPos, YawRad = yaw, Scale = scale, AgeSeconds = 0f, LifetimeSeconds = DefaultLifetimeSeconds, TileIndex = tile, Intensity = intensity, Tint = tint, Active = true };
        }

        public override void _Process(double delta)
        {
            float dt = (float)delta;
            var hidden = new Transform3D(Basis.Identity.Scaled(Vector3.Zero), new Vector3(0f, -999f, 0f));
            for (int i = 0; i < _entries.Length; i++)
            {
                ref var e = ref _entries[i];
                if (!e.Active) continue;
                e.AgeSeconds += dt;
                if (e.AgeSeconds >= e.LifetimeSeconds) { e.Active = false; _multiMesh.SetInstanceTransform(i, hidden); continue; }

                var basis = Basis.FromEuler(new Vector3(0f, e.YawRad, 0f)).Scaled(new Vector3(e.Scale, 1f, e.Scale));
                _multiMesh.SetInstanceTransform(i, new Transform3D(basis, e.Position));
                _multiMesh.SetInstanceColor(i, e.Tint);
                _multiMesh.SetInstanceCustomData(i, new Color(e.TileIndex, e.YawRad, e.AgeSeconds / e.LifetimeSeconds, e.Intensity));
            }
        }

        public void ClearAll()
        {
            var hidden = new Transform3D(Basis.Identity.Scaled(Vector3.Zero), new Vector3(0f, -999f, 0f));
            for (int i = 0; i < _entries.Length; i++) { _entries[i].Active = false; _multiMesh.SetInstanceTransform(i, hidden); }
            foreach (var d in _decals) d.Visible = false;
            _cursor = _decalCursor = 0;
        }
    }

    // ------------------------------------------------------------------------
    // 6. POOLED SPARK & EMBER BURST RING
    // ------------------------------------------------------------------------
    public sealed partial class SparkBurstPool : Node3D
    {
        [Export] public int MaxInstances = 1024;
        [Export] public ShaderMaterial? SparkMaterial;

        private struct Spark { public Vector3 Origin, Velocity; public float Age, Life, Drag, Grav; public Color Tint; public bool Active; }

        private MultiMesh _multiMesh = null!;
        private Spark[] _sparks = Array.Empty<Spark>();
        private int _cursor, _seq;

        public override void _Ready()
        {
            _sparks = new Spark[Math.Max(64, MaxInstances)];
            _multiMesh = new MultiMesh
            {
                TransformFormat = MultiMesh.TransformFormatEnum.Transform3D,
                UseColors = true,
                UseCustomData = true,
                Mesh = new QuadMesh { Size = Vector2.One },
                InstanceCount = _sparks.Length
            };
            AddChild(new MultiMeshInstance3D { Name = "SparkMultiMesh", Multimesh = _multiMesh, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, MaterialOverride = SparkMaterial });
            ClearAll();
        }

        public void EmitBurst(ImpactSurfaceKind surface, Vector3 pos, Vector3 normal, Vector3 incomingDir, float intensity01, long tick)
        {
            float intensity = Math.Clamp(intensity01, 0.2f, 1.6f);
            Vector3 n = normal.LengthSquared() > 0.0001f ? normal.Normalized() : Vector3.Up;
            Vector3 bounce = incomingDir.LengthSquared() > 0.0001f ? incomingDir.Normalized().Bounce(n) : n;

            int count = surface == ImpactSurfaceKind.SiegeStone ? 16 : (surface == ImpactSurfaceKind.ShieldSteel ? 14 : 10);
            Color tint = surface == ImpactSurfaceKind.ShieldSteel
                ? new Color(1.00f, 0.90f, 0.62f, 1f)
                : (surface == ImpactSurfaceKind.SiegeStone ? new Color(1.00f, 0.36f, 0.08f, 0.9f) : new Color(1.00f, 0.60f, 0.20f, 0.95f));

            int seq = _seq++;
            for (int i = 0; i < count; i++)
            {
                uint h = (uint)(tick * 374761393L) ^ (uint)(seq * 668265263) ^ (uint)(i * 1442695041);
                Vector3 jitter = new Vector3(MathF.Cos(h) * 0.7f, 0.25f + ((h >> 8) & 0xFF) / 255f, MathF.Sin(h) * 0.7f).Normalized();
                float speed = (6f + ((h >> 16) & 0xFF) / 40f) * intensity;

                int slot = _cursor;
                _cursor = (_cursor + 1) % _sparks.Length;
                _sparks[slot] = new Spark
                {
                    Origin = pos + n * 0.08f,
                    Velocity = (bounce * 0.55f + n * 0.25f + jitter * 0.65f).Normalized() * speed,
                    Age = 0f,
                    Life = surface == ImpactSurfaceKind.SiegeStone ? 0.85f : 0.35f,
                    Drag = surface == ImpactSurfaceKind.SiegeStone ? 1.4f : 2.4f,
                    Grav = surface == ImpactSurfaceKind.SiegeStone ? 0.42f : 0.70f,
                    Tint = tint,
                    Active = true
                };
            }
        }

        public override void _Process(double delta)
        {
            float dt = (float)delta;
            var hidden = new Transform3D(Basis.Identity.Scaled(Vector3.Zero), new Vector3(0f, -999f, 0f));
            for (int i = 0; i < _sparks.Length; i++)
            {
                ref var p = ref _sparks[i];
                if (!p.Active) continue;
                p.Age += dt;
                if (p.Age >= p.Life) { p.Active = false; _multiMesh.SetInstanceTransform(i, hidden); continue; }

                Vector3 dir = p.Velocity.LengthSquared() > 0.0001f ? p.Velocity.Normalized() : Vector3.Up;
                _multiMesh.SetInstanceTransform(i, new Transform3D(Basis.LookingAt(dir, Vector3.Up), p.Origin));
                _multiMesh.SetInstanceColor(i, p.Tint);
                _multiMesh.SetInstanceCustomData(i, new Color(p.Age / p.Life, p.Velocity.Length(), p.Drag, p.Grav));
            }
        }

        public void ClearAll()
        {
            var hidden = new Transform3D(Basis.Identity.Scaled(Vector3.Zero), new Vector3(0f, -999f, 0f));
            for (int i = 0; i < _sparks.Length; i++) { _sparks[i].Active = false; _multiMesh.SetInstanceTransform(i, hidden); }
            _cursor = 0;
        }
    }
}

namespace BreachLedger.Ui
{
    using BreachLedger.Combat;
    using Godot;

    // ------------------------------------------------------------------------
    // 7. COMPACT TACTICAL HUD CONTROLLER
    // ------------------------------------------------------------------------
    public enum FlankPressureState : byte { Clear = 0, WrapLeft = 1, WrapRight = 2, Surrounded = 3 }

    public readonly record struct CqcTelemetrySnapshot(
        string SquadId, int AliveCount, int FrontCount, int ReachCount, int FlankCount,
        int FrontHits, int FlankHits, int RearHits, int GuardedHits,
        float FlankWrapPressure01, FlankPressureState PressureState
    );

    public sealed partial class CqcTacticalHudController : PanelContainer
    {
        private Label _rolesLabel = null!;
        private Label _sectorsLabel = null!;
        private Label _pressureLabel = null!;
        private ProgressBar _pressureBar = null!;

        public override void _Ready()
        {
            MouseFilter = MouseFilterEnum.Ignore;
            CustomMinimumSize = new Vector2(280f, 74f);

            var vbox = new VBoxContainer { MouseFilter = MouseFilterEnum.Ignore };
            AddChild(vbox);

            _rolesLabel = new Label();
            _sectorsLabel = new Label();
            _pressureBar = new ProgressBar { MinValue = 0, MaxValue = 100, ShowPercentage = false, CustomMinimumSize = new Vector2(140f, 12f) };
            _pressureLabel = new Label();

            var row = new HBoxContainer();
            row.AddChild(_pressureBar);
            row.AddChild(_pressureLabel);

            vbox.AddChild(_rolesLabel);
            vbox.AddChild(_sectorsLabel);
            vbox.AddChild(row);
        }

        public void ApplySnapshot(in CqcTelemetrySnapshot snap)
        {
            _rolesLabel.Text = $"ROLES F:{snap.FrontCount} R:{snap.ReachCount} FLK:{snap.FlankCount} (Alive {snap.AliveCount})";
            _sectorsLabel.Text = $"HITS  Front:{snap.FrontHits} Flank:{snap.FlankHits} Rear:{snap.RearHits} Blk:{snap.GuardedHits}";
            int pct = (int)MathF.Round(snap.FlankWrapPressure01 * 100f);
            _pressureBar.Value = pct;
            _pressureLabel.Text = $"WRAP {pct}% · {snap.PressureState}";
        }
    }
}

namespace BreachLedger.Tests
{
    using BreachLedger.Combat;
    using BreachLedger.Core;
    using BreachLedger.Units;

    // ------------------------------------------------------------------------
    // 8. HARNESSES: CHECKPOINT TAMPER + CQC CLASH + FEEDBACK BUDGET
    // ------------------------------------------------------------------------
    public static class BreachLedgerMasterHarnesses
    {
        public static void RunAll()
        {
            VerifyCheckpointTamper();
            VerifyShieldWallGuardAndWedgeFlank();
            VerifyFeedbackBudgetAndDeterminism();
        }

        private static void VerifyCheckpointTamper()
        {
            var ledger = new LedgerKernel();
            var shard = new ShardId(1, 1, 1);
            ledger.Append(shard, 10, LedgerEventType.CheckpointSaved, "{\"hp\":100}");
            string payload = "{\"squad\":\"iron\",\"morale\":0.9}";
            string digest = ledger.ComputeCheckpointDigest(payload);

            if (!ledger.VerifyCheckpoint(payload, digest))
                throw new InvalidOperationException("Valid checkpoint failed verification.");
            if (ledger.VerifyCheckpoint("{\"squad\":\"iron\",\"morale\":0.1}", digest))
                throw new InvalidOperationException("Tampered checkpoint was not detected.");
        }

        private static void VerifyShieldWallGuardAndWedgeFlank()
        {
            var shard = new ShardId(2, 1, 1);
            var defender = new SoldierState("def_0", "tmpl_wall", shard);
            Array.Fill(defender.Hp, 100f);

            var weapon = new CqcWeaponSpec(0.5f, 3.2f, 120f, 18f, 1.15f, 1.40f, 0.4f, 0.25f, 0.3f);
            var defense = new CqcDefenseState(0f, 145f, IsBraced: true, IsShieldWall: true, 0f, 120f, 0f);
            var pkt = new HitPacket("atk_0", defender.UnitId, shard, HitZone.Torso, DamageChannel.Slash, 30f, 0.1f, 6f, Vector3.Forward, 5);

            var frontRes = CqcDamageSolver.Resolve(in pkt, in weapon, in defense, defender, new Vector3(0f, 0f, 2f), Vector3.Zero, 18, 5);
            if (!frontRes.WasGuarded || frontRes.GuardAbsorbed <= 5f)
                throw new InvalidOperationException("ShieldWall front guard did not mitigate hit.");

            var flankRes = CqcDamageSolver.Resolve(in pkt, in weapon, in defense, defender, new Vector3(2f, 0f, -0.5f), Vector3.Zero, 9, 6);
            if (flankRes.WasGuarded || flankRes.Sector == GuardSector.Front)
                throw new InvalidOperationException("Flank attack should bypass front guard.");
        }

        private static void VerifyFeedbackBudgetAndDeterminism()
        {
            var shard = new ShardId(3, 1, 1);
            var buf = new ImpactFeedbackBuffer();
            var defender = new SoldierState("def_batch", "tmpl_wall", shard);
            Array.Fill(defender.Hp, 120f);

            var weapon = new CqcWeaponSpec(0.5f, 3.0f, 120f, 16f, 1.1f, 1.35f, 0.2f, 0.2f, 0.25f);
            var defense = new CqcDefenseState(0f, 130f, false, false, 0f, 100f, 0f);
            var pkt = new HitPacket("atk_batch", defender.UnitId, shard, HitZone.Torso, DamageChannel.Slash, 24f, 0.15f, 5f, Vector3.Forward, 1);

            for (int i = 0; i < 120; i++)
            {
                var res = CqcDamageSolver.Resolve(in pkt, in weapon, in defense, defender, new Vector3(1.5f, 0f, 0f), Vector3.Zero, 18 + (i % 10), 1);
                buf.Record(in res, in pkt, shard, Vector3.Zero, new Vector3(1.5f, 0f, 0f), TeamId.AbyssalCrown, 1);
            }

            var sink = new List<ImpactFeedbackEvent>(64);
            int firstFrame = buf.DrainBatch(48, sink);
            if (firstFrame != 48 || buf.Count != 72)
                throw new InvalidOperationException($"Expected 48 drained / 72 remaining, got {firstFrame} / {buf.Count}.");
        }
    }

    // ------------------------------------------------------------------------
    // 9. ENTRY POINT
    // ------------------------------------------------------------------------
    internal static class Program
    {
        private static int Main()
        {
            try
            {
                BreachLedgerMasterHarnesses.RunAll();
                Console.WriteLine("PASS: BreachLedgerMasterHarnesses");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"FAIL: {ex}");
                return 1;
            }
        }
    }
}