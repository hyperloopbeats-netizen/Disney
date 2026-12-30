// Tabbed dark-gothic Armory, 50-Item Upgrades/Weapons/Bonuses Catalog & 5-Act Storyline Modal.

import { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  BookOpen,
  Check,
  Shield,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  CATALOG_BONUSES,
  CATALOG_UPGRADES,
  CATALOG_WEAPONS,
  getCatalogUpgradeCost,
  TOTAL_CATALOG_COUNT,
} from '../game/core/catalog';
import { STORY_ACTS } from '../game/core/storyline';
import type { GameHudSnapshot } from '../game/core/types';

export type ArmoryTab = 'upgrades' | 'weapons' | 'bonuses' | 'story';

interface UpgradesModalProps {
  snap: GameHudSnapshot;
  initialTab?: ArmoryTab;
  onClose: () => void;
  onBuyCatalogUpgrade: (id: string) => void;
  onBuyOrEquipWeapon: (id: string) => void;
  onBuyBonus: (id: string) => void;
  onSelectStoryAct: (act: number) => void;
}

const TIER_STYLE: Record<string, string> = {
  Common: 'border-stone-500/70 text-stone-300 bg-stone-900/70',
  Rare: 'border-sky-400/70 text-sky-200 bg-sky-950/70',
  Epic: 'border-purple-400/70 text-purple-200 bg-purple-950/70',
  Legendary: 'border-amber-400/80 text-amber-200 bg-amber-950/70',
  Mythic: 'border-rose-400/85 text-rose-100 bg-rose-950/75',
};

export function UpgradesModal({
  snap,
  initialTab = 'upgrades',
  onClose,
  onBuyCatalogUpgrade,
  onBuyOrEquipWeapon,
  onBuyBonus,
  onSelectStoryAct,
}: UpgradesModalProps) {
  const [tab, setTab] = useState<ArmoryTab>(initialTab);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const heroUpgrades = CATALOG_UPGRADES.filter((u) => u.group === 'hero');
  const troopUpgrades = CATALOG_UPGRADES.filter((u) => u.group === 'troop');
  const xpPct = Math.max(0, Math.min(100, (snap.heroXp / Math.max(1, snap.heroXpNext)) * 100));

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 pointer-events-auto"
      style={{ backgroundColor: 'rgba(6, 5, 5, 0.8)' }}
      data-testid="upgrades-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[780px] max-h-[90vh] flex flex-col hud-plate rounded-sm border border-[#b08748] shadow-[0_18px_48px_rgba(0,0,0,0.92)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 sm:px-4 py-2.5 border-b border-[#6e522b]/70 bg-[#14100d] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowUpCircle className="w-5 h-5 text-[#f0be64] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold tracking-wider text-[#f3e3c3] truncate">
                ARMORY, UPGRADES &amp; STORY
              </h2>
              <p className="font-mono-num text-[10px] text-stone-300 truncate">
                LVL {snap.heroLevel} · STR {snap.commanderStrength} · {snap.equippedWeaponName} · {TOTAL_CATALOG_COUNT} ITEMS
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 py-1 rounded-sm border border-amber-500/70 bg-amber-950/70 font-mono-num text-[11px] font-bold text-amber-200 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              {snap.scrap} SCR
            </div>
            <button
              type="button"
              aria-label="Close Armory"
              onClick={onClose}
              className="w-7 h-7 rounded-sm border border-stone-600/80 bg-[#1c1714] flex items-center justify-center text-stone-200 hover:border-[#f0be64] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* XP Strip */}
        <div className="px-3.5 sm:px-4 py-1.5 bg-[#100d0b] border-b border-[#4d3b22]/60 flex items-center gap-2.5 shrink-0">
          <span className="font-mono-num text-[10px] text-amber-200 shrink-0">
            XP {snap.heroXp}/{snap.heroXpNext}
          </span>
          <div className="flex-1 h-2 bg-[#070606] rounded-sm border border-[#6e522b]/70 overflow-hidden">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${xpPct}%`,
                background: 'linear-gradient(90deg, #92400e, #f59e0b, #fef08a)',
              }}
            />
          </div>
          <span className="font-mono-num text-[9px] text-stone-400 shrink-0 hidden sm:inline">
            Squad {snap.squadAlive}/{snap.squadMax} · Act {snap.storyAct}/5
          </span>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-4 border-b border-[#6e522b]/70 bg-[#120e0c] shrink-0">
          {(
            [
              { id: 'upgrades', label: `Upgrades (${CATALOG_UPGRADES.length})`, icon: ArrowUpCircle },
              { id: 'weapons', label: `Weapons (${CATALOG_WEAPONS.length})`, icon: Swords },
              { id: 'bonuses', label: `Bonuses (${CATALOG_BONUSES.length})`, icon: Shield },
              { id: 'story', label: `Story (${STORY_ACTS.length} Acts)`, icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`armory-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`py-2 px-1 text-[10px] sm:text-xs font-display font-bold tracking-wider flex items-center justify-center gap-1 border-b-2 transition cursor-pointer ${
                  active
                    ? 'border-[#f0be64] text-[#fde68a] bg-[#241a11]'
                    : 'border-transparent text-stone-400 hover:text-stone-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-3.5 bg-[#0e0b09]">
          {/* TAB 1: 17 RANKED UPGRADES */}
          {tab === 'upgrades' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-amber-300 px-1">
                  <Swords className="w-3.5 h-3.5" />
                  COMMANDER ({heroUpgrades.length})
                </div>
                {heroUpgrades.map((spec) => {
                  const rank = snap.catalogUpgradeRanks[spec.id] ?? 0;
                  const maxed = rank >= spec.maxRank;
                  const cost = getCatalogUpgradeCost(spec, rank);
                  const canBuy = !maxed && snap.scrap >= cost;
                  return (
                    <div
                      key={spec.id}
                      className="p-2 rounded-sm border border-[#5e4729]/70 bg-[#17120f] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-xs font-bold text-[#f3e3c3] truncate">
                            {spec.name}
                          </span>
                          <span className="font-mono-num text-[9px] px-1 rounded bg-[#2a2018] text-amber-300 border border-[#6e522b]/60 shrink-0">
                            {rank}/{spec.maxRank}
                          </span>
                        </div>
                        <p className="text-[10px] text-stone-300/90 leading-snug mt-0.5">{spec.shortDesc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!canBuy}
                        data-testid={`upgrade-${spec.id}`}
                        onClick={() => onBuyCatalogUpgrade(spec.id)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-sm font-mono-num text-[10px] font-bold border transition cursor-pointer ${
                          maxed
                            ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 cursor-default'
                            : canBuy
                              ? 'bg-amber-700/80 border-amber-300 text-amber-50 hover:bg-amber-600'
                              : 'bg-[#1f1a16] border-stone-700 text-stone-500 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? 'MAX' : `${cost} SCR`}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-sky-300 px-1">
                  <Shield className="w-3.5 h-3.5" />
                  WARBAND TROOPS ({troopUpgrades.length})
                </div>
                {troopUpgrades.map((spec) => {
                  const rank = snap.catalogUpgradeRanks[spec.id] ?? 0;
                  const maxed = rank >= spec.maxRank;
                  const cost = getCatalogUpgradeCost(spec, rank);
                  const canBuy = !maxed && snap.scrap >= cost;
                  return (
                    <div
                      key={spec.id}
                      className="p-2 rounded-sm border border-[#3d4d66]/70 bg-[#12151c] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-xs font-bold text-[#e5eef9] truncate">
                            {spec.name}
                          </span>
                          <span className="font-mono-num text-[9px] px-1 rounded bg-[#1d2738] text-sky-300 border border-[#3d5478]/60 shrink-0">
                            {rank}/{spec.maxRank}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-300/90 leading-snug mt-0.5">{spec.shortDesc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!canBuy}
                        data-testid={`upgrade-${spec.id}`}
                        onClick={() => onBuyCatalogUpgrade(spec.id)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-sm font-mono-num text-[10px] font-bold border transition cursor-pointer ${
                          maxed
                            ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 cursor-default'
                            : canBuy
                              ? 'bg-sky-700/80 border-sky-300 text-sky-50 hover:bg-sky-600'
                              : 'bg-[#1a1f29] border-slate-700 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? 'MAX' : `${cost} SCR`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: 16 WEAPONS */}
          {tab === 'weapons' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CATALOG_WEAPONS.map((w) => {
                const unlocked = snap.unlockedWeapons.includes(w.id);
                const equipped = snap.equippedWeaponId === w.id;
                const canBuy = !unlocked && snap.scrap >= w.cost;
                return (
                  <div
                    key={w.id}
                    className={`p-2.5 rounded-sm border flex items-center justify-between gap-2 ${
                      equipped
                        ? 'border-[#fde047] bg-[#241b0f]'
                        : 'border-[#5e4729]/65 bg-[#16120f]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                          style={{ backgroundColor: w.bladeHex }}
                        />
                        <span className="font-display text-xs font-bold text-[#f3e3c3] truncate">
                          {w.name}
                        </span>
                        <span className={`font-mono-num text-[8px] px-1 rounded border ${TIER_STYLE[w.tier] ?? TIER_STYLE.Common}`}>
                          {w.tier}
                        </span>
                      </div>
                      <p className="text-[10px] text-stone-300/90 mt-0.5 leading-snug">{w.shortDesc}</p>
                      <p className="font-mono-num text-[9px] text-amber-200/85 mt-0.5">
                        DMG ×{w.damageMult.toFixed(2)} · STR +{w.strengthBonus} · RCH +{w.reachBonus.toFixed(1)}m · CHG ×{w.chargeSpeedMult.toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!unlocked && !canBuy}
                      data-testid={`weapon-${w.id}`}
                      onClick={() => onBuyOrEquipWeapon(w.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-sm font-mono-num text-[10px] font-bold border transition cursor-pointer ${
                        equipped
                          ? 'bg-emerald-900/75 border-emerald-400 text-emerald-100 cursor-default'
                          : unlocked
                            ? 'bg-amber-800/75 border-amber-300 text-amber-50 hover:bg-amber-700'
                            : canBuy
                              ? 'bg-orange-700/85 border-orange-300 text-orange-50 hover:bg-orange-600'
                              : 'bg-[#1f1a16] border-stone-700 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {equipped ? 'EQUIPPED' : unlocked ? 'EQUIP' : `${w.cost} SCR`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: 17 PASSIVE BONUSES */}
          {tab === 'bonuses' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CATALOG_BONUSES.map((b) => {
                const owned = snap.ownedBonuses.includes(b.id);
                const canBuy = !owned && snap.scrap >= b.cost;
                return (
                  <div
                    key={b.id}
                    className={`p-2.5 rounded-sm border flex items-center justify-between gap-2 ${
                      owned
                        ? 'border-emerald-600/75 bg-[#101c17]'
                        : 'border-[#4a4236]/75 bg-[#151210]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-xs font-bold text-[#f3e3c3] truncate">
                          {b.name}
                        </span>
                        <span className={`font-mono-num text-[8px] px-1 rounded border ${TIER_STYLE[b.tier] ?? TIER_STYLE.Common}`}>
                          {b.tier}
                        </span>
                      </div>
                      <p className="text-[10px] text-stone-300/90 mt-0.5 leading-snug">{b.shortDesc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={owned || !canBuy}
                      data-testid={`bonus-${b.id}`}
                      onClick={() => onBuyBonus(b.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-sm font-mono-num text-[10px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                        owned
                          ? 'bg-emerald-950/75 border-emerald-500/70 text-emerald-300 cursor-default'
                          : canBuy
                            ? 'bg-amber-700/85 border-amber-300 text-amber-50 hover:bg-amber-600'
                            : 'bg-[#1f1a16] border-stone-700 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? (
                        <>
                          <Check className="w-3 h-3" /> OWNED
                        </>
                      ) : (
                        `${b.cost} SCR`
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4: 5-ACT STORYLINE */}
          {tab === 'story' && (
            <div className="flex flex-col gap-2.5">
              <div className="px-3 py-2 rounded-sm border border-[#7c5d32]/70 bg-[#17120e] flex items-center justify-between gap-2">
                <div>
                  <div className="font-display text-xs font-bold tracking-wider text-amber-300">
                    THE ASHEN LEDGER · CAMPAIGN
                  </div>
                  <div className="text-[10px] text-stone-300 mt-0.5">
                    {snap.storyCampaignComplete
                      ? 'All 5 Acts completed! Replay any Act below.'
                      : `Active: ${snap.storyTitle} (${snap.storyProgress}/${snap.storyTarget})`}
                  </div>
                </div>
                <span className="font-mono-num text-[10px] px-2 py-0.5 rounded-sm bg-amber-950/80 border border-amber-500/60 text-amber-200 shrink-0">
                  {snap.storyCompletedActs.length}/5 DONE
                </span>
              </div>

              {STORY_ACTS.map((act) => {
                const isActive = snap.storyAct === act.act;
                const isDone = snap.storyCompletedActs.includes(act.act);
                return (
                  <div
                    key={act.act}
                    className={`p-3 rounded-sm border ${
                      isActive
                        ? 'border-[#f0be64] bg-[#211810]'
                        : isDone
                          ? 'border-emerald-700/70 bg-[#101814]'
                          : 'border-[#4d3b22]/65 bg-[#15110e]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display text-xs font-bold tracking-wide text-[#f3e3c3]">
                            {act.title}
                          </span>
                          {isDone && (
                            <span className="font-mono-num text-[9px] px-1.5 rounded bg-emerald-950 border border-emerald-500/70 text-emerald-300">
                              COMPLETE
                            </span>
                          )}
                          {isActive && !isDone && (
                            <span className="font-mono-num text-[9px] px-1.5 rounded bg-amber-950 border border-amber-400 text-amber-200">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-semibold text-amber-200/90 mt-1">
                          {act.speaker}:{' '}
                          <span className="font-normal text-stone-300 italic">&ldquo;{act.dialogue}&rdquo;</span>
                        </p>
                        <div className="font-mono-num text-[10px] text-sky-200 mt-1.5">
                          Objective: {act.objectiveLabel} · Reward: +{act.rewardScrap} SCR / +{act.rewardXp} XP
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`select-act-${act.act}`}
                        onClick={() => onSelectStoryAct(act.act)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-sm font-mono-num text-[10px] font-bold border cursor-pointer ${
                          isActive
                            ? 'bg-amber-800/80 border-amber-300 text-amber-100'
                            : 'bg-[#1c1714] border-stone-600 text-stone-200 hover:border-[#f0be64]'
                        }`}
                      >
                        {isActive ? 'TRACKING' : 'SELECT'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
