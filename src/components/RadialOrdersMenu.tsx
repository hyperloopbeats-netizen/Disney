import { useEffect } from 'react';
import { displayKey, KeyBindings } from '../game/core/keyBindings';
import { CombatStance, FormationShape } from '../game/core/types';

// Radial menu for the squad orders that don't fit the hotbar on small screens:
// four formations and four stances around a centre Recall button. Opened with
// the Orders key (G by default) or the Orders button; every order keeps its
// own shortcut too.

export interface RadialOrder {
  id: string;
  label: string;
  /** The order's default key as the HUD names it, e.g. '1' or 'Z'. */
  defaultKey: string;
  kind: 'formation' | 'stance';
  formation?: FormationShape;
  stance?: CombatStance;
}

export const RADIAL_ORDERS: readonly RadialOrder[] = [
  { id: 'shieldWall', label: 'Shield Wall', defaultKey: '1', kind: 'formation', formation: FormationShape.ShieldWall },
  { id: 'wedge', label: 'Wedge', defaultKey: '2', kind: 'formation', formation: FormationShape.Wedge },
  { id: 'crescent', label: 'Crescent', defaultKey: '3', kind: 'formation', formation: FormationShape.Crescent },
  { id: 'ring', label: 'Ring', defaultKey: '4', kind: 'formation', formation: FormationShape.Ring },
  { id: 'advance', label: 'Advance', defaultKey: 'Z', kind: 'stance', stance: CombatStance.Advance },
  { id: 'braced', label: 'Braced', defaultKey: 'X', kind: 'stance', stance: CombatStance.Braced },
  { id: 'charging', label: 'Charge', defaultKey: 'V', kind: 'stance', stance: CombatStance.Charging },
  { id: 'rallyStance', label: 'Rally', defaultKey: 'B', kind: 'stance', stance: CombatStance.Rally },
];

/** Position of item `i` of `n` on a circle, starting at the top and going clockwise, in % of the menu box. */
export function radialPosition(i: number, n: number, radiusPct = 38): { left: number; top: number } {
  const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
  return { left: 50 + Math.cos(a) * radiusPct, top: 50 + Math.sin(a) * radiusPct };
}

interface RadialOrdersMenuProps {
  activeFormation: FormationShape;
  activeStance: CombatStance;
  keyBindings?: KeyBindings;
  onFormation: (f: FormationShape) => void;
  onStance: (s: CombatStance) => void;
  onRecall: () => void;
  onClose: () => void;
}

export function RadialOrdersMenu({
  activeFormation,
  activeStance,
  keyBindings,
  onFormation,
  onStance,
  onRecall,
  onClose,
}: RadialOrdersMenuProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const pick = (o: RadialOrder) => {
    if (o.formation !== undefined) onFormation(o.formation);
    if (o.stance !== undefined) onStance(o.stance);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/35"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="menu" aria-label="Squad orders" className="relative w-[min(86vw,340px)] aspect-square">
        <div className="absolute inset-[14%] rounded-full border border-[#9f7638]/60 bg-[#12100f]/80" aria-hidden="true" />
        {RADIAL_ORDERS.map((o, i) => {
          const pos = radialPosition(i, RADIAL_ORDERS.length);
          const active = o.kind === 'formation' ? activeFormation === o.formation : activeStance === o.stance;
          return (
            <button
              key={o.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              onClick={() => pick(o)}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[72px] h-[56px] rounded-lg border text-xs leading-tight flex flex-col items-center justify-center cursor-pointer ${
                active
                  ? 'bg-[#c88d3a]/45 border-[#e0a751] text-[#fde68a]'
                  : 'bg-[#12100f]/95 border-stone-600 text-stone-200 hover:border-[#e0a751]'
              }`}
            >
              <span className="text-[10px] text-stone-400">{o.kind === 'formation' ? 'Formation' : 'Stance'}</span>
              <span className="font-semibold">{o.label}</span>
              <span className="font-mono-num text-[10px] text-stone-400">{displayKey(keyBindings, o.defaultKey)}</span>
            </button>
          );
        })}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onRecall();
            onClose();
          }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[92px] h-[92px] rounded-full border border-emerald-500/80 bg-emerald-950/95 text-emerald-100 text-xs font-semibold flex flex-col items-center justify-center cursor-pointer hover:border-emerald-300"
        >
          <span>Recall</span>
          <span>wounded</span>
          <span className="font-mono-num text-[10px] text-emerald-300/80">{displayKey(keyBindings, 'H')}</span>
        </button>
      </div>
    </div>
  );
}
