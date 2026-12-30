import { GameHudSnapshot } from '../game/core/types';

interface StatusModalProps {
  snap: GameHudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onNextRift?: () => void;
  onOpenSettings?: () => void;
}

export function StatusModal({
  snap,
  onResume,
  onRestart,
  onReturnTitle,
  onNextRift,
  onOpenSettings,
}: StatusModalProps) {
  const isVictory = snap.phase === 'victory';
  const isDefeat = snap.phase === 'defeat';
  const title = isVictory
    ? 'Citadel Breached'
    : isDefeat
      ? 'Commander Fallen'
      : 'Battle Paused';
  const subtitle = isVictory
    ? `Rift Tier ${snap.riftTier} cleared · Ledger sealed`
    : isDefeat
      ? `Reached Wave ${snap.wave}/${snap.maxWaves} · Gate ${snap.gateBreached ? 'Breached' : `${snap.gateHp} HP left`}`
      : 'Simulation suspended';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
      <div
        role="dialog"
        aria-label={title}
        className="hud-plate rounded-lg w-full max-w-md p-6 text-center"
      >
        <h2
          className={`font-display text-2xl tracking-wide mb-1 ${
            isVictory ? 'text-[#f0c77c]' : isDefeat ? 'text-rose-400' : 'text-stone-100'
          }`}
        >
          {title}
        </h2>
        <p className="text-xs text-stone-400 mb-5">{subtitle}</p>

        <div className="grid grid-cols-3 gap-2 mb-5 font-mono-num">
          <div className="p-2.5 rounded bg-stone-950/70 border border-stone-800">
            <div className="text-[10px] text-stone-400 uppercase">Score</div>
            <div className="text-lg font-semibold text-stone-100">{Math.round(snap.score)}</div>
          </div>
          <div className="p-2.5 rounded bg-stone-950/70 border border-stone-800">
            <div className="text-[10px] text-stone-400 uppercase">Kills</div>
            <div className="text-lg font-semibold text-stone-100">{snap.kills}</div>
          </div>
          <div className="p-2.5 rounded bg-stone-950/70 border border-stone-800">
            <div className="text-[10px] text-stone-400 uppercase">Severed</div>
            <div className="text-lg font-semibold text-[#e0a751]">{snap.partsDetached}</div>
          </div>
        </div>

        <div className="text-[11px] font-mono-num text-stone-500 mb-6">
          Ledger Digest: {snap.ledgerHeadHash.slice(0, 20)}… ({snap.ledgerCount} events)
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {snap.phase === 'paused' ? (
            <button
              type="button"
              onClick={onResume}
              className="px-5 py-2.5 text-sm font-semibold rounded bg-[#e0a751] text-stone-950 hover:bg-[#f0be6e] cursor-pointer"
            >
              Resume
            </button>
          ) : isVictory && onNextRift ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextRift}
              className="px-5 py-2.5 text-sm font-semibold rounded bg-[#e0a751] text-stone-950 hover:bg-[#f0be6e] cursor-pointer"
            >
              Next Rift Tier
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="px-5 py-2.5 text-sm font-semibold rounded bg-[#e0a751] text-stone-950 hover:bg-[#f0be6e] cursor-pointer"
            >
              {isDefeat ? 'Try Again' : 'Play Again'}
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className="px-4 py-2.5 text-sm font-medium rounded border border-stone-700 text-stone-200 hover:border-[#e0a751] cursor-pointer"
          >
            Rematch Reset
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 text-sm font-medium rounded border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
          >
            Title
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-4 py-2.5 text-sm font-medium rounded border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              Settings
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
