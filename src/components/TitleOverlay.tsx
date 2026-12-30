import { TeamId } from '../game/core/types';

interface TitleOverlayProps {
  playerTeam: TeamId;
  bestScore: number;
  highestRift: number;
  onStart: () => void;
  onOpenSanctum: () => void;
  onOpenCodex: () => void;
  onSwitchTeam: (team: TeamId) => void;
  saveWarning?: string | null;
  onOpenSettings?: () => void;
}

export function TitleOverlay({
  playerTeam,
  bestScore,
  highestRift,
  onStart,
  onOpenSanctum,
  onOpenCodex,
  onSwitchTeam,
  saveWarning,
  onOpenSettings,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-8 md:p-12">
      {/* Subtle left scrim for crisp title legibility while keeping the battlefield alive */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(10,12,16,0.82) 0%, rgba(10,12,16,0.42) 42%, rgba(10,12,16,0.08) 100%)',
        }}
      />

      {/* Upper-Left Title Lockup */}
      <div className="relative z-10 max-w-xl pointer-events-auto">
        {/* Bespoke inline SVG Iron-and-Bronze Crest Lockup */}
        <svg
          viewBox="0 0 380 108"
          className="w-full max-w-[380px] h-auto mb-3 drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
          role="img"
          aria-label="BreachLedger"
        >
          <defs>
            <linearGradient id="blBronze" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f2c478" />
              <stop offset="55%" stopColor="#c88d3a" />
              <stop offset="100%" stopColor="#7a4c18" />
            </linearGradient>
          </defs>
          {/* Shield & Halberd Crest */}
          <path
            d="M22 18 L48 18 L48 52 L35 74 L22 52 Z"
            fill="#14171d"
            stroke="url(#blBronze)"
            strokeWidth="2.5"
          />
          <path d="M35 24 L35 66" stroke="#e0a751" strokeWidth="2.2" />
          <path d="M26 36 L44 36" stroke="#e0a751" strokeWidth="2" />
          <polygon points="35,11 41,21 29,21" fill="url(#blBronze)" />
          {/* Wordmark */}
          <text
            x="64"
            y="50"
            fontFamily="Cinzel, Georgia, serif"
            fontWeight="700"
            fontSize="40"
            letterSpacing="2"
            fill="url(#blBronze)"
            stroke="#0a0b0e"
            strokeWidth="1.2"
          >
            BREACH
          </text>
          <text
            x="65"
            y="84"
            fontFamily="Cinzel, Georgia, serif"
            fontWeight="700"
            fontSize="35"
            letterSpacing="5.5"
            fill="#ece5d8"
            stroke="#0a0b0e"
            strokeWidth="1.2"
          >
            LEDGER
          </text>
          <line x1="65" y1="95" x2="294" y2="95" stroke="#c88d3a" strokeWidth="1.2" strokeOpacity="0.72" />
        </svg>

        <p className="text-sm text-stone-300/90 max-w-md leading-relaxed mb-6">
          Command a living warband across 50-part anatomy clashes, shatter citadel gates,
          and link legendary aspects to your formations.
        </p>

        {/* Faction Switch */}
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xs text-stone-400 mr-1">Faction</span>
          <button
            type="button"
            onClick={() => onSwitchTeam(TeamId.IronDawn)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              playerTeam === TeamId.IronDawn
                ? 'bg-[#c88d3a]/25 border-[#e0a751] text-[#f5d59c]'
                : 'bg-stone-900/70 border-stone-700 text-stone-400 hover:text-stone-200'
            }`}
          >
            Iron Dawn
          </button>
          <button
            type="button"
            onClick={() => onSwitchTeam(TeamId.AbyssalCrown)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              playerTeam === TeamId.AbyssalCrown
                ? 'bg-[#7f4fd6]/25 border-[#a78bfa] text-[#e9d5ff]'
                : 'bg-stone-900/70 border-stone-700 text-stone-400 hover:text-stone-200'
            }`}
          >
            Abyssal Crown
          </button>
        </div>

        {/* Primary & Secondary Menu Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="px-6 py-3 text-sm font-semibold tracking-wide text-stone-950 bg-[#e0a751] hover:bg-[#f0be6e] active:scale-[0.98] rounded border border-[#f5d59c]/60 shadow-[0_6px_22px_rgba(200,141,58,0.35)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Enter the Breach
          </button>
          <button
            type="button"
            onClick={onOpenSanctum}
            className="px-4 py-3 text-sm font-medium text-stone-200 hud-plate hover:border-[#e0a751]/70 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sanctum &amp; Loadout
          </button>
          <button
            type="button"
            onClick={onOpenCodex}
            className="px-4 py-3 text-sm font-medium text-stone-300 hud-plate-muted hover:text-stone-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Codex &amp; Tests
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-4 py-3 text-sm font-medium text-stone-300 hud-plate-muted hover:text-stone-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Settings
            </button>
          )}
        </div>

        {bestScore > 0 && (
          <div className="mt-5 text-xs text-stone-400 font-mono-num">
            Best Score {Math.round(bestScore)} · Highest Rift {highestRift}
          </div>
        )}

        {saveWarning && (
          <div role="status" className="mt-3 text-xs text-amber-300 font-mono-num">
            {saveWarning}
          </div>
        )}
      </div>

      {/* Bottom Safe Margin Flat Control Hint */}
      <div className="relative z-10 flex items-center justify-between text-xs text-stone-300/80">
        <span className="tracking-wide">
          WASD Move · LMB/Q Cleave · E Breach Slam · R Rally · F Volley · Space Dodge · 1–4 Formations · Right-Click Order · Keys can be changed in Settings
        </span>
      </div>
    </div>
  );
}
