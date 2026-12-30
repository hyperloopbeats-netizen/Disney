import { useEffect, useState } from 'react';
import { boundCode, KEY_ACTIONS, KeyBindings, keyLabel, rebind } from '../game/core/keyBindings';
import { GraphicsQuality } from '../game/core/types';

interface SettingsModalProps {
  volume: number;
  graphicsQuality: GraphicsQuality;
  keyBindings: KeyBindings | undefined;
  onVolume: (v: number) => void;
  onGraphicsQuality: (q: GraphicsQuality) => void;
  onKeyBindings: (b: KeyBindings) => void;
  /** Tells the engine to ignore game keys while a key is being chosen. */
  onCaptureChange: (capturing: boolean) => void;
  onClose: () => void;
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  low: 'Low (no shadows, fastest)',
  medium: 'Medium',
  high: 'High (soft shadows, sharpest)',
};

export function SettingsModal({
  volume,
  graphicsQuality,
  keyBindings,
  onVolume,
  onGraphicsQuality,
  onKeyBindings,
  onCaptureChange,
  onClose,
}: SettingsModalProps) {
  const [waitingFor, setWaitingFor] = useState<string | null>(null);

  useEffect(() => {
    onCaptureChange(waitingFor !== null);
    if (!waitingFor) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') onKeyBindings(rebind(keyBindings, waitingFor, e.code));
      setWaitingFor(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [waitingFor, keyBindings, onKeyBindings, onCaptureChange]);

  useEffect(() => () => onCaptureChange(false), [onCaptureChange]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div role="dialog" aria-label="Settings" className="hud-plate rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-2xl tracking-wide text-stone-100">Settings</h2>
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded hud-plate-muted text-stone-200 cursor-pointer">
            Close
          </button>
        </div>

        <label htmlFor="settings-volume" className="block text-sm text-stone-300 mb-1">
          Volume {Math.round(volume * 100)}%
        </label>
        <input
          id="settings-volume"
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => onVolume(Number(e.target.value) / 100)}
          className="w-full mb-5"
        />

        <label htmlFor="settings-quality" className="block text-sm text-stone-300 mb-1">
          Graphics quality
        </label>
        <select
          id="settings-quality"
          value={graphicsQuality}
          onChange={(e) => onGraphicsQuality(e.target.value as GraphicsQuality)}
          className="w-full mb-5 p-2 rounded bg-stone-950 border border-stone-700 text-stone-100 text-base"
        >
          {(Object.keys(QUALITY_LABELS) as GraphicsQuality[]).map((q) => (
            <option key={q} value={q}>
              {QUALITY_LABELS[q]}
            </option>
          ))}
        </select>

        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-stone-200">Keys</h3>
          <button
            type="button"
            onClick={() => onKeyBindings({})}
            className="px-3 py-1.5 text-xs rounded hud-plate-muted text-stone-300 cursor-pointer"
          >
            Reset to defaults
          </button>
        </div>
        <p className="text-xs text-stone-400 mb-2">Choose an action, then press the new key. Escape cancels.</p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {KEY_ACTIONS.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-sm text-stone-300">
              <span>{a.label}</span>
              <button
                type="button"
                onClick={() => setWaitingFor(a.id)}
                aria-label={`Change key for ${a.label}`}
                className={`min-w-[72px] px-2 py-1.5 rounded border font-mono-num text-xs cursor-pointer ${
                  waitingFor === a.id ? 'border-[#e0a751] text-[#f0c77c]' : 'border-stone-700 text-stone-100'
                }`}
              >
                {waitingFor === a.id ? 'Press a key' : keyLabel(boundCode(keyBindings, a))}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
