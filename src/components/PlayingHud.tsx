import {
  ArrowUpCircle,
  BookOpen,
  Droplets,
  Gamepad2,
  Home,
  Map,
  Pause,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CombatStance,
  FormationShape,
  GameHudSnapshot,
} from '../game/core/types';
import { ProjectedCallout, ProjectedLootLabel } from '../game/scene/BattlefieldEngine';
import heroPortraitUrl from '../assets/hero-portrait.webp';
import { displayKey, KeyBindings } from '../game/core/keyBindings';
import { GothicMinimap } from './GothicMinimap';
import { MobileControls } from './MobileControls';

interface PlayingHudProps {
  snap: GameHudSnapshot;
  keyBindings?: KeyBindings;
  callouts: ProjectedCallout[];
  lootLabels: ProjectedLootLabel[];
  muted: boolean;
  showMobileControls: boolean;
  onToggleMobileControls: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onReset: () => void;
  onToggleLowGore: () => void;
  onOpenSanctum: () => void;
  onOpenCodex: () => void;
  onOpenUpgrades: (tab?: 'upgrades' | 'weapons' | 'bonuses' | 'story') => void;
  onDismissActBanner: () => void;
  onGenerateLevel: () => void;
  onFormation: (f: FormationShape) => void;
  onStance: (s: CombatStance) => void;
  onCastSkill: (name: 'cleave' | 'slam' | 'rally' | 'volley' | 'dodge') => void;
  onRecallToPub: () => void;
  onOpenOrders?: () => void;
  onVirtualMove: (x: number, z: number, braceHeld?: boolean) => void;
  onRightStick: (x: number, y: number, held: boolean, released?: boolean) => void;
}

const FORMATIONS = [
  { shape: FormationShape.ShieldWall, key: '1', label: 'Wall' },
  { shape: FormationShape.Wedge, key: '2', label: 'Wedge' },
  { shape: FormationShape.Crescent, key: '3', label: 'Cresc' },
  { shape: FormationShape.Ring, key: '4', label: 'Ring' },
];

const STANCES = [
  { stance: CombatStance.Advance, key: 'Z', label: 'Adv' },
  { stance: CombatStance.Braced, key: 'X', label: 'Brc' },
  { stance: CombatStance.Charging, key: 'V', label: 'Chg' },
  { stance: CombatStance.Rally, key: 'B', label: 'Rly' },
];

const SKILL_IDS: Array<'cleave' | 'slam' | 'rally' | 'volley' | 'dodge'> = [
  'cleave',
  'slam',
  'rally',
  'volley',
  'dodge',
];

function FormationIcon({ shape, active }: { shape: FormationShape; active: boolean }) {
  const stroke = active ? '#f6d28b' : '#c4bfb6';
  const fill = active ? 'rgba(224,167,81,0.3)' : 'rgba(60,55,50,0.3)';
  if (shape === FormationShape.ShieldWall) {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <path d="M14 3 L23 6 V14 C23 19.5 18.8 23.4 14 25 C9.2 23.4 5 19.5 5 14 V6 Z" fill={fill} stroke={stroke} strokeWidth="2.2" />
        <path d="M14 6 V22 M8.5 12 H19.5" stroke={stroke} strokeWidth="1.8" />
      </svg>
    );
  }
  if (shape === FormationShape.Wedge) {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <polygon points="14,4 24,22 14,17 4,22" fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (shape === FormationShape.Crescent) {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <path d="M18 4 C10 5 5 11 5 14 C5 20 10 24 18 24 C13 21 11 18 11 14 C11 10 13 7 18 4 Z" fill={fill} stroke={stroke} strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
      <circle cx="14" cy="14" r="8.5" fill={fill} stroke={stroke} strokeWidth="2.5" />
      <circle cx="14" cy="14" r="3.5" fill="none" stroke={stroke} strokeWidth="1.8" />
    </svg>
  );
}

function SkillIcon({ id }: { id: 'cleave' | 'slam' | 'rally' | 'volley' | 'dodge' }) {
  if (id === 'cleave') {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <path d="M5 23 C12 22 22 14 23 5" stroke="#fcd34d" strokeWidth="2.8" fill="none" strokeLinecap="round" />
        <path d="M7 17 C13 16 17 12 18 7" stroke="#fb923c" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'slam') {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <path d="M14 4 V16" stroke="#fb923c" strokeWidth="3.2" strokeLinecap="round" />
        <polygon points="8,11 20,11 14,18" fill="#fdba74" />
        <ellipse cx="14" cy="21" rx="9" ry="3.2" fill="none" stroke="#f97316" strokeWidth="2.2" />
      </svg>
    );
  }
  if (id === 'rally') {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <line x1="8" y1="4" x2="8" y2="25" stroke="#e5c17a" strokeWidth="2.4" />
        <path d="M8 5 H22 L18 11 L22 16 H8 Z" fill="rgba(234,179,8,0.45)" stroke="#fde047" strokeWidth="1.8" />
        <circle cx="14" cy="10.5" r="2" fill="#fef08a" />
      </svg>
    );
  }
  if (id === 'volley') {
    return (
      <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
        <path d="M5 17 L18 5 M9 23 L22 11 M13 24 L24 14" stroke="#fb923c" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="w-4 h-4" aria-hidden="true">
      <path d="M6 19 C9 12 13 10 21 9 L23 13 L15 21 H6 Z" fill="rgba(148,163,184,0.35)" stroke="#e2e8f0" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayingHud({
  snap,
  keyBindings,
  callouts,
  lootLabels,
  muted,
  showMobileControls,
  onToggleMobileControls,
  onToggleMute,
  onPause,
  onReset,
  onToggleLowGore,
  onOpenSanctum,
  onOpenCodex,
  onOpenUpgrades,
  onDismissActBanner,
  onGenerateLevel,
  onFormation,
  onStance,
  onCastSkill,
  onRecallToPub,
  onOpenOrders,
  onVirtualMove,
  onRightStick,
}: PlayingHudProps) {
  const hpPct = Math.max(0, Math.min(100, (snap.commanderHp / Math.max(1, snap.commanderMaxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (snap.commanderGhostHp / Math.max(1, snap.commanderMaxHp)) * 100));
  const furyPct = Math.max(0, Math.min(100, (snap.commanderFury / Math.max(1, snap.commanderMaxFury)) * 100));
  const lowHpDanger = hpPct < 30;
  const xpPct = Math.max(2, Math.min(100, (snap.heroXp / Math.max(1, snap.heroXpNext)) * 100));

  const bannerPct = !snap.gateBreached
    ? Math.max(0, (snap.gateHp / Math.max(1, snap.gateMaxHp)) * 100)
    : snap.bossActive
      ? Math.max(0, (snap.bossHp / Math.max(1, snap.bossMaxHp)) * 100)
      : Math.max(0, (snap.legionsDefeated / Math.max(1, snap.legionsTotal)) * 100);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {lowHpDanger && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 110px rgba(185, 22, 28, 0.58)' }}
        />
      )}

      {/* Glowing Floating Damage Numbers */}
      {callouts.map((c) => {
        const isBigNum = /^\d/.test(c.text) || c.isCrit;
        return (
          <div
            key={c.id}
            className={`fixed pointer-events-none font-display font-bold -translate-x-1/2 -translate-y-1/2 whitespace-nowrap ${
              c.isCrit
                ? 'text-xl dmg-glow tracking-wide'
                : isBigNum
                  ? 'text-base dmg-glow'
                  : 'text-[11px] text-stroke-dark tracking-wider'
            }`}
            style={{ left: `${c.x}px`, top: `${c.y}px`, color: c.color, opacity: c.opacity }}
          >
            {c.text}
          </div>
        );
      })}

      {/* Hovering Legendary Ground Loot Tooltips */}
      {lootLabels.map((l) => (
        <div
          key={l.id}
          className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-0.5 rounded-sm font-display text-[10px] font-bold tracking-wider"
          style={{
            left: `${l.x}px`,
            top: `${l.y}px`,
            backgroundColor: 'rgba(12, 10, 9, 0.9)',
            border: `1px solid ${l.color}`,
            color: l.color,
            boxShadow: `0 0 12px ${l.color}55`,
          }}
        >
          + {l.name}
        </div>
      ))}

      {/* TOP-LEFT: Compact Hero Medallion & HP Bar */}
      <div className="fixed top-2 left-2 flex items-start gap-2">
        <div className="relative w-11 h-11 sm:w-[56px] sm:h-[56px] shrink-0">
          <div
            className="w-10 h-10 sm:w-[52px] sm:h-[52px] rounded-full overflow-hidden border-2 border-[#c8953a] shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
            style={{
              backgroundColor: '#191614',
              backgroundImage: `url(${heroPortraitUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
          />
          <div className="absolute -bottom-0.5 -left-0.5 px-1 rounded-full bg-[#1a1512] border border-[#d9a648] font-mono-num text-[9px] font-bold text-[#f6d58f]">
            L{snap.heroLevel}
          </div>
        </div>

        <div className="pt-0.5 flex flex-col gap-0.5 min-w-[116px] sm:min-w-[152px]">
          <div className="flex items-center justify-between text-[10px] font-display font-bold tracking-wider text-[#e9d5b0] text-stroke-dark leading-none">
            <span>SANCTUM</span>
            <span className="font-mono-num text-[9px] text-amber-200">
              {snap.commanderHp}/{snap.commanderMaxHp}
            </span>
          </div>
          <div className="relative h-2.5 w-full rounded-sm bg-[#0c0a09] border border-[#9f7638]/80 overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-amber-300/65" style={{ width: `${ghostPct}%` }} />
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#8b141b] via-[#c72727] to-[#e03e2d]"
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <div className="flex items-center flex-wrap gap-1 text-[9px] font-mono-num text-stone-200 leading-none">
            <span className="px-1.5 py-0.5 rounded-sm border border-[#6e522b]/60" style={{ backgroundColor: 'rgba(12,10,10,0.84)' }}>
              {snap.scrap} scr · STR {snap.commanderStrength}
            </span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded-sm border border-amber-500/50 text-amber-200" style={{ backgroundColor: 'rgba(20,14,9,0.84)' }}>
              {snap.equippedWeaponName}
            </span>
            {snap.inStartingBase ? (
              <span
                data-testid="base-recharge-badge"
                className="px-1.5 py-0.5 rounded-sm border border-emerald-400 bg-emerald-950/92 text-emerald-100 font-bold"
              >
                BASE RECHARGE
              </span>
            ) : snap.commanderRecharging ? (
              <span className="px-1.5 py-0.5 rounded-sm border border-emerald-400/70 bg-emerald-950/90 text-emerald-200">
                HEAL
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* TOP-CENTER: Sleek Gothic Quest Banner + 30/10/100 World Population Readout */}
      <div className="hidden sm:flex fixed top-2 left-1/2 -translate-x-1/2 flex-col items-center max-w-[500px] w-[44vw]">
        <div className="relative gothic-banner px-4 py-1.5 w-full text-center rounded-sm">
          <div
            className="font-display text-xs md:text-[13px] font-bold tracking-[0.07em] text-[#f3e3c3] whitespace-nowrap overflow-hidden text-ellipsis"
            style={{ textShadow: '0 2px 5px rgba(0,0,0,0.95)' }}
          >
            {snap.objectiveText.toUpperCase()}
          </div>
          <div className="mt-1 mb-0.5 h-1 w-full bg-[#090808] rounded-sm overflow-hidden border border-[#6e522b]/70">
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${bannerPct}%`,
                background: snap.bossActive
                  ? 'linear-gradient(90deg, #6b21a8, #c084fc)'
                  : 'linear-gradient(90deg, #c2410c, #fb923c, #fde047)',
              }}
            />
          </div>
          <div
            className="font-mono-num text-[9.5px] font-semibold tracking-wide text-stone-200/95 truncate"
            data-testid="world-pop-hud"
          >
            G:{snap.legionsDefeated}/{snap.legionsTotal} · M:{snap.monsterGroupsDefeated}/{snap.monsterGroupsTotal} · S:{snap.scatteredAlive}/{snap.scatteredTotal} · K:{snap.kills} · ACT {snap.storyAct} ({snap.storyProgress}/{snap.storyTarget})
          </div>
        </div>

        {/* Dismissible Storyline Act Banner */}
        {snap.showActBanner && (
          <div
            data-testid="story-act-banner"
            className="mt-1.5 w-full px-3 py-2 rounded-sm border border-[#c8953a]/85 pointer-events-auto shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
            style={{ backgroundColor: 'rgba(18, 13, 10, 0.92)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-left">
                <div className="font-display text-[10px] font-bold tracking-wider text-amber-300">
                  {snap.storyTitle} · <span className="text-stone-300">{snap.storySpeaker}</span>
                </div>
                <p className="text-[10px] text-stone-200/95 leading-snug mt-0.5 line-clamp-2">
                  &ldquo;{snap.storyDialogue}&rdquo;
                </p>
                <div className="font-mono-num text-[9px] text-sky-300 mt-0.5">
                  Objective: {snap.storyObjective} ({snap.storyProgress}/{snap.storyTarget})
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss Act Banner"
                data-testid="dismiss-act-banner"
                onClick={onDismissActBanner}
                className="shrink-0 px-2 py-0.5 rounded-sm border border-amber-500/70 bg-amber-950/80 font-mono-num text-[9px] text-amber-200 hover:bg-amber-900 cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile compact district + 30/10/100 pill below top-left bar */}
      <div
        className="sm:hidden fixed top-[52px] left-2 px-2 py-0.5 rounded-sm border border-[#6e522b]/70 font-mono-num text-[8.5px] text-[#f3e3c3] max-w-[235px] truncate"
        style={{ backgroundColor: 'rgba(14,11,10,0.88)' }}
        data-testid="mobile-pop-hud"
      >
        G:{snap.legionsDefeated}/{snap.legionsTotal} · M:{snap.monsterGroupsDefeated}/{snap.monsterGroupsTotal} · S:{snap.scatteredAlive} · K:{snap.kills}
      </div>

      {/* Live Charge-Swing Power Gauge */}
      {snap.isCharging && (
        <div
          className="fixed bottom-[164px] sm:bottom-[104px] left-1/2 -translate-x-1/2 w-[170px] sm:w-[210px] px-2.5 py-1 rounded-sm border border-[#f59e0b]/85 pointer-events-none"
          style={{ backgroundColor: 'rgba(18, 11, 8, 0.9)' }}
          data-testid="charge-swing-gauge"
        >
          <div className="flex items-center justify-between font-mono-num text-[9px] font-bold text-amber-200 mb-0.5">
            <span>{snap.charge01 >= 0.72 ? 'HEAVY CLEAVE!' : 'CHARGING SWING'}</span>
            <span>{Math.round(snap.charge01 * 100)}%</span>
          </div>
          <div className="h-1.5 w-full bg-[#090605] rounded-sm overflow-hidden border border-[#6e522b]/70">
            <div
              className="h-full"
              style={{
                width: `${Math.round(snap.charge01 * 100)}%`,
                background:
                  snap.charge01 >= 0.72
                    ? 'linear-gradient(90deg, #f97316, #ef4444, #fef08a)'
                    : 'linear-gradient(90deg, #b45309, #f59e0b, #fde047)',
              }}
            />
          </div>
        </div>
      )}

      {/* TOP-RIGHT: Minimap + Compact Utility Icons */}
      <div className="fixed top-2 right-2 flex flex-col items-end gap-1">
        <GothicMinimap
          commanderX={snap.commanderX}
          commanderZ={snap.commanderZ}
          commanderYaw={snap.commanderYaw}
          gateBreached={snap.gateBreached}
          playerTeam={snap.playerTeam}
          wallMaxX={snap.wallMaxX}
          gateZ={snap.gateZ}
          gateHalfOpening={snap.gateHalfOpening}
          entities={snap.minimapEntities}
        />

        <div className="flex items-center gap-1 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            data-testid="upgrades-btn"
            aria-label="Hero & Troop Upgrades"
            title="Upgrades [U]"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenUpgrades('upgrades');
            }}
            className="h-6 px-1.5 rounded-sm flex items-center gap-1 text-[9px] font-display font-bold border border-amber-400/80 bg-amber-900/80 text-amber-100 hover:bg-amber-800 cursor-pointer"
          >
            <ArrowUpCircle className="w-3 h-3 text-amber-300" />
            <span className="hidden sm:inline">Armory</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="new-level-btn"
            aria-label="Generate New Level"
            title="Generate New Level"
            onClick={(e) => {
              e.currentTarget.blur();
              onGenerateLevel();
            }}
            className="h-6 px-1.5 rounded-sm flex items-center gap-1 text-[9px] font-display font-bold border border-sky-400/75 bg-sky-950/85 text-sky-100 hover:bg-sky-900 cursor-pointer"
          >
            <Map className="w-3 h-3 text-sky-300" />
            <span className="hidden sm:inline">New Map</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Sanctum & Loadout"
            title="Sanctum [Tab]"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSanctum();
            }}
            className="h-6 px-1.5 hud-plate rounded-sm flex items-center gap-1 text-[9px] font-display text-stone-200 hover:border-[#e0a751] cursor-pointer"
          >
            <Shield className="w-3 h-3 text-[#e0a751]" />
            <span className="hidden sm:inline">Gear</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Field Codex & Tests"
            title="Codex [C]"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenCodex();
            }}
            className="h-6 w-6 sm:w-auto sm:px-1.5 hud-plate rounded-sm flex items-center justify-center gap-1 text-[9px] font-display text-stone-200 hover:border-[#e0a751] cursor-pointer"
          >
            <BookOpen className="w-3 h-3 text-stone-300" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={showMobileControls ? 'Hide Touch Controls' : 'Show Touch Controls'}
            title="Toggle Mobile Controls"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMobileControls();
            }}
            className={`h-6 w-6 rounded-sm flex items-center justify-center border cursor-pointer ${
              showMobileControls ? 'bg-amber-800/75 border-amber-400 text-amber-100' : 'hud-plate text-stone-300'
            }`}
          >
            <Gamepad2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={snap.lowGoreMode ? 'Disable Low Gore Mode' : 'Enable Low Gore Mode'}
            title="Toggle Low-Gore"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLowGore();
            }}
            className={`h-6 w-6 rounded-sm flex items-center justify-center border cursor-pointer ${
              snap.lowGoreMode ? 'bg-slate-700/80 border-slate-400 text-slate-100' : 'hud-plate text-stone-300'
            }`}
          >
            <Droplets className="w-3 h-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title="Mute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="h-6 w-6 hud-plate rounded-sm flex items-center justify-center text-stone-300 cursor-pointer"
          >
            {muted ? <VolumeX className="w-3 h-3 text-rose-400" /> : <Volume2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            title="Pause [P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="h-6 w-6 hud-plate rounded-sm flex items-center justify-center text-stone-300 cursor-pointer"
          >
            <Pause className="w-3 h-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart Breach"
            title="Restart"
            onClick={(e) => {
              e.currentTarget.blur();
              onReset();
            }}
            className="h-6 w-6 hud-plate rounded-sm flex items-center justify-center text-stone-300 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        <div
          className="hidden sm:block px-1.5 py-0.5 rounded-sm font-mono-num text-[9px] text-stone-300/90 border border-[#6e522b]/45"
          style={{ backgroundColor: 'rgba(12, 10, 10, 0.84)' }}
          data-testid="cqc-hud"
        >
          F:{snap.cqc.frontCount} R:{snap.cqc.reachCount} FLK:{snap.cqc.flankCount} · {snap.cqc.pressureState}
        </div>
      </div>

      {/* MOBILE / TOUCH CONTROLS OVERLAY */}
      {showMobileControls && (
        <MobileControls
          skills={snap.skills}
          commanderRecharging={snap.commanderRecharging}
          squadRecharging={snap.squadRecharging}
          inStartingBase={snap.inStartingBase}
          charge01={snap.charge01}
          isCharging={snap.isCharging}
          onMove={onVirtualMove}
          onRightStick={onRightStick}
          onCastSkill={onCastSkill}
          onRecallToPub={onRecallToPub}
        />
      )}

      {/* TINY COMPACT LOW-PROFILE BOTTOM PANEL (fits comfortably on desktop & 390px mobile!) */}
      <div className="fixed bottom-1 left-1/2 -translate-x-1/2 flex items-end justify-center pointer-events-auto max-w-[99vw]">
        {/* Tiny HP Glass Orb */}
        <div className="relative -mr-1.5 sm:-mr-2 z-20 w-[38px] h-[38px] sm:w-[56px] sm:h-[56px] rounded-full border-2 border-[#6b5233] bg-[#14090a] overflow-hidden orb-glow-red shrink-0">
          <div
            className="absolute inset-x-0 bottom-0 transition-all duration-150"
            style={{
              height: `${hpPct}%`,
              background: 'radial-gradient(circle at 38% 28%, #ff6b5a 0%, #d41c1c 40%, #7a080e 85%)',
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center font-mono-num text-[8px] sm:text-[10px] font-bold text-white text-stroke-dark">
            {snap.commanderHp}
          </div>
        </div>

        {/* Tiny Carved Hotbar Panel */}
        <div className="relative z-10 flex flex-col items-center">
          {/* Ultra-compact top lip: stances + recall pub + troops count */}
          <div className="flex items-center justify-between w-full px-1 gap-1 mb-[1px]">
            <div className="hidden sm:flex items-center gap-0.5">
              {STANCES.map((s) => {
                const active = snap.activeStance === s.stance;
                return (
                  <button
                    key={s.key}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onStance(s.stance);
                    }}
                    className={`px-1 py-[1px] text-[8px] font-mono-num rounded-t border cursor-pointer ${
                      active
                        ? 'bg-[#c88d3a]/40 border-[#e0a751] text-[#fde68a]'
                        : 'bg-[#12100f]/92 border-stone-700/60 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {displayKey(keyBindings, s.key)}:{s.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 ml-auto">
              {onOpenOrders && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Open squad orders menu"
                  title={`Squad orders [${displayKey(keyBindings, 'G')}]`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenOrders();
                  }}
                  className="px-1.5 py-[1px] rounded-t border border-[#9f7638]/75 bg-[#12100f]/92 text-[#f3e3c3] text-[8px] font-mono-num hover:border-[#e0a751] cursor-pointer"
                >
                  Orders[{displayKey(keyBindings, 'G')}]
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                aria-label="Recall wounded troops to nearest Pub"
                title={`Recall wounded troops to Pub [${displayKey(keyBindings, 'H')}]`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRecallToPub();
                }}
                className="px-1.5 py-[1px] rounded-t border border-emerald-600/75 bg-emerald-950/90 text-emerald-200 text-[8px] font-mono-num flex items-center gap-0.5 hover:border-emerald-300 cursor-pointer"
              >
                <Home className="w-2.5 h-2.5" />
                <span>Pub[{displayKey(keyBindings, 'H')}]</span>
              </button>
              <div
                className="px-1.5 py-[1px] rounded-t border border-b-0 border-[#9f7638]/75 font-mono-num text-[8px] sm:text-[9px] font-bold text-[#f3e3c3]"
                style={{ backgroundColor: 'rgba(16, 13, 12, 0.94)' }}
              >
                {snap.squadAlive}/{snap.squadMax}
                {snap.squadRecharging > 0 ? ` (${snap.squadRecharging}R)` : ''}
              </div>
            </div>
          </div>

          {/* Single tiny row of formation + skill slots */}
          <div className="gothic-slot-bar px-1 sm:px-2 py-0.5 sm:py-1 rounded-sm flex items-center gap-0.5 sm:gap-1">
            {FORMATIONS.map((f) => {
              const active = snap.activeFormation === f.shape;
              return (
                <button
                  key={f.key}
                  type="button"
                  tabIndex={-1}
                  title={`Formation ${f.label} [${displayKey(keyBindings, f.key)}]`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onFormation(f.shape);
                  }}
                  className={`w-[27px] h-[30px] sm:w-[40px] sm:h-[40px] rounded-sm border flex flex-col items-center justify-center p-0.5 cursor-pointer ${
                    active
                      ? 'bg-[#463117] border-[#f0be64] shadow-[0_0_8px_rgba(240,190,100,0.45)]'
                      : 'bg-[#171412] border-[#4f4336] hover:border-[#b08748]'
                  }`}
                >
                  <FormationIcon shape={f.shape} active={active} />
                  <span className="text-[6.5px] sm:text-[8px] font-mono-num leading-none text-stone-200 mt-[1px]">
                    {displayKey(keyBindings, f.key)}
                  </span>
                </button>
              );
            })}

            <div className="w-[1px] h-[22px] sm:h-[28px] bg-[#b08748]/60 mx-[1px] sm:mx-0.5" />

            {snap.skills.map((sk, idx) => {
              const cdPct = sk.cooldownMax > 0 ? Math.min(100, (sk.cooldownRemaining / sk.cooldownMax) * 100) : 0;
              const skillId = SKILL_IDS[idx];
              return (
                <button
                  key={sk.key}
                  type="button"
                  tabIndex={-1}
                  title={`${sk.name} [${displayKey(keyBindings, sk.key)}]`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCastSkill(skillId);
                  }}
                  className={`relative w-[29px] h-[30px] sm:w-[42px] sm:h-[40px] rounded-sm border overflow-hidden flex flex-col items-center justify-center p-0.5 cursor-pointer ${
                    sk.canCast
                      ? 'bg-[#1d1815] border-[#6b5539] hover:border-[#f0be64]'
                      : 'bg-[#100e0d] border-[#332c26] opacity-75'
                  }`}
                >
                  {cdPct > 0 && (
                    <div className="absolute inset-x-0 bottom-0 bg-black/75 pointer-events-none" style={{ height: `${cdPct}%` }} />
                  )}
                  <div className="relative z-10">
                    <SkillIcon id={skillId} />
                  </div>
                  <span className="relative z-10 text-[6.5px] sm:text-[8px] font-mono-num leading-none text-[#f0c77c] mt-[1px]">
                    {sk.cooldownRemaining > 0.05 ? sk.cooldownRemaining.toFixed(0) : displayKey(keyBindings, sk.key) === 'Space' ? 'Spc' : displayKey(keyBindings, sk.key)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Thin glowing legion progress bar */}
          <div className="w-full h-1 bg-[#090807] border-x border-b border-[#5e4729]/75 overflow-hidden">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${xpPct}%`,
                background: 'linear-gradient(90deg, #92400e, #f59e0b, #fef08a)',
              }}
            />
          </div>
        </div>

        {/* Tiny Fury Glass Orb */}
        <div className="relative -ml-1.5 sm:-ml-2 z-20 w-[38px] h-[38px] sm:w-[56px] sm:h-[56px] rounded-full border-2 border-[#6b5233] bg-[#140e06] overflow-hidden orb-glow-amber shrink-0">
          <div
            className="absolute inset-x-0 bottom-0 transition-all duration-150"
            style={{
              height: `${furyPct}%`,
              background: 'radial-gradient(circle at 42% 30%, #fef08a 0%, #f59e0b 45%, #8a3a05 90%)',
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center font-mono-num text-[8px] sm:text-[10px] font-bold text-white text-stroke-dark">
            {snap.commanderFury}
          </div>
        </div>
      </div>
    </div>
  );
}
