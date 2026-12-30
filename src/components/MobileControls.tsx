// True multitouch dual-thumbstick mobile controls for BreachLedger.
// Tracks independent pointerId values so 3+ simultaneous inputs (left move + right directional charge-swing + skills/dodge/brace) work seamlessly.

import { useRef, useState } from 'react';
import { Flame, Flag, Home, Shield, Sparkles, Swords, Wind } from 'lucide-react';
import { SkillCooldownSnapshot } from '../game/core/types';

interface MobileControlsProps {
  skills: SkillCooldownSnapshot[];
  commanderRecharging: boolean;
  squadRecharging: number;
  inStartingBase: boolean;
  charge01: number;
  isCharging: boolean;
  onMove: (x: number, z: number, braceHeld?: boolean) => void;
  onRightStick: (x: number, y: number, held: boolean, released?: boolean) => void;
  onCastSkill: (name: 'cleave' | 'slam' | 'rally' | 'volley' | 'dodge') => void;
  onRecallToPub: () => void;
}

const STICK_RADIUS = 32;

export function MobileControls({
  skills,
  commanderRecharging,
  squadRecharging,
  inStartingBase,
  charge01,
  isCharging,
  onMove,
  onRightStick,
  onCastSkill,
  onRecallToPub,
}: MobileControlsProps) {
  // Independent pointer tracking for unlimited simultaneous touches
  const leftPadRef = useRef<HTMLDivElement | null>(null);
  const leftPointerRef = useRef<number | null>(null);
  const [leftKnob, setLeftKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const leftVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const rightPadRef = useRef<HTMLDivElement | null>(null);
  const rightPointerRef = useRef<number | null>(null);
  const [rightKnob, setRightKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const rightVecRef = useRef<{ x: number; y: number }>({ x: 0, y: -1 });

  const [braceOn, setBraceOn] = useState(false);

  const computeVec = (el: HTMLDivElement | null, clientX: number, clientY: number) => {
    if (!el) return { dx: 0, dy: 0, nx: 0, ny: 0 };
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    return { dx, dy, nx: dx / STICK_RADIUS, ny: dy / STICK_RADIUS };
  };

  // Left stick: movement
  const handleLeftDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerRef.current !== null) return;
    e.stopPropagation();
    leftPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    const v = computeVec(leftPadRef.current, e.clientX, e.clientY);
    leftVecRef.current = { x: v.nx, y: v.ny };
    setLeftKnob({ x: v.dx, y: v.dy });
    onMove(v.nx, v.ny, braceOn);
  };

  const handleLeftMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    const v = computeVec(leftPadRef.current, e.clientX, e.clientY);
    leftVecRef.current = { x: v.nx, y: v.ny };
    setLeftKnob({ x: v.dx, y: v.dy });
    onMove(v.nx, v.ny, braceOn);
  };

  const handleLeftEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    leftPointerRef.current = null;
    leftVecRef.current = { x: 0, y: 0 };
    setLeftKnob({ x: 0, y: 0 });
    onMove(0, 0, braceOn);
  };

  // Right stick: directional charge-swing (hold to charge, release to cleave along direction)
  const handleRightDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerRef.current !== null) return;
    e.stopPropagation();
    rightPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    const v = computeVec(rightPadRef.current, e.clientX, e.clientY);
    const len = Math.hypot(v.nx, v.ny);
    const nx = len > 0.08 ? v.nx : 0;
    const ny = len > 0.08 ? v.ny : -1;
    rightVecRef.current = { x: nx, y: ny };
    setRightKnob({ x: v.dx, y: v.dy });
    onRightStick(nx, ny, true, false);
  };

  const handleRightMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    const v = computeVec(rightPadRef.current, e.clientX, e.clientY);
    const len = Math.hypot(v.nx, v.ny);
    if (len > 0.08) {
      rightVecRef.current = { x: v.nx, y: v.ny };
    }
    setRightKnob({ x: v.dx, y: v.dy });
    onRightStick(rightVecRef.current.x, rightVecRef.current.y, true, false);
  };

  const handleRightEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    rightPointerRef.current = null;
    const last = rightVecRef.current;
    setRightKnob({ x: 0, y: 0 });
    onRightStick(last.x, last.y, false, true);
  };

  const toggleBrace = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !braceOn;
    setBraceOn(next);
    onMove(leftVecRef.current.x, leftVecRef.current.y, next);
  };

  const fireSkill = (
    e: React.PointerEvent<HTMLButtonElement>,
    name: 'cleave' | 'slam' | 'rally' | 'volley' | 'dodge',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onCastSkill(name);
  };

  const can = (idx: number) => skills[idx]?.canCast ?? true;
  const cdText = (idx: number) => {
    const r = skills[idx]?.cooldownRemaining ?? 0;
    return r > 0.1 ? r.toFixed(0) : '';
  };

  const ringCirc = 2 * Math.PI * 41;
  const ringOffset = ringCirc * (1 - Math.max(0, Math.min(1, charge01)));
  const chargeStroke =
    charge01 >= 0.72 ? '#ef4444' : charge01 >= 0.36 ? '#f97316' : '#fbbf24';
  const aimAngleDeg =
    (Math.atan2(rightVecRef.current.y, rightVecRef.current.x) * 180) / Math.PI + 90;

  return (
    <div
      className="fixed inset-x-0 bottom-[62px] sm:bottom-[76px] px-2 sm:px-3.5 flex items-end justify-between pointer-events-none z-20 select-none"
      data-testid="mobile-controls"
      style={{ touchAction: 'none' }}
    >
      {/* Left Cluster: Brace/Pub pills + Movement Thumbstick */}
      <div className="flex flex-col items-start gap-1.5 pointer-events-auto">
        <div className="flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Hold Brace"
            onPointerDown={toggleBrace}
            className={`h-6 px-2 rounded-sm border text-[9px] font-display tracking-wider flex items-center gap-1 cursor-pointer ${
              braceOn
                ? 'bg-[#b45309]/90 border-[#fde047] text-amber-100'
                : 'hud-plate text-stone-200 border-[#6e522b]'
            }`}
          >
            <Shield className="w-3 h-3" />
            <span>{braceOn ? 'Braced' : 'Brace'}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Recall Wounded to Base or Pub"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRecallToPub();
            }}
            className={`h-6 px-2 rounded-sm border text-[9px] font-display tracking-wider flex items-center gap-1 cursor-pointer ${
              inStartingBase || commanderRecharging || squadRecharging > 0
                ? 'bg-emerald-900/90 border-emerald-400 text-emerald-100'
                : 'hud-plate text-emerald-200 border-emerald-700/70'
            }`}
          >
            <Home className="w-3 h-3" />
            <span>{inStartingBase ? 'Base' : 'Pub'}{squadRecharging > 0 ? `(${squadRecharging})` : ''}</span>
          </button>
        </div>

        <div
          ref={leftPadRef}
          role="application"
          aria-label="Movement Joystick"
          data-testid="left-thumbstick"
          onPointerDown={handleLeftDown}
          onPointerMove={handleLeftMove}
          onPointerUp={handleLeftEnd}
          onPointerCancel={handleLeftEnd}
          className="relative w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-full border-2 border-[#b88c46]/85 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
          style={{
            background: 'radial-gradient(circle, rgba(32,26,20,0.82) 0%, rgba(12,10,9,0.88) 100%)',
            touchAction: 'none',
          }}
        >
          <span className="absolute top-1.5 text-[8px] font-bold text-[#c9a15a]/70">▲</span>
          <span className="absolute bottom-1.5 text-[8px] font-bold text-[#c9a15a]/70">▼</span>
          <span className="absolute left-1.5 text-[8px] font-bold text-[#c9a15a]/70">◀</span>
          <span className="absolute right-1.5 text-[8px] font-bold text-[#c9a15a]/70">▶</span>

          <div
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#f0c77c] shadow-[0_4px_10px_rgba(0,0,0,0.85)] pointer-events-none"
            style={{
              background: 'radial-gradient(circle at 35% 30%, #8c6a34, #332616)',
              transform: `translate(${leftKnob.x}px, ${leftKnob.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Cluster: Compact multitouch skills row + Directional Charge-Swing Thumbstick */}
      <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
        <div className="flex items-center gap-1" style={{ touchAction: 'none' }}>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Cast Breach Slam"
            data-testid="mobile-slam-btn"
            onPointerDown={(e) => fireSkill(e, 'slam')}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-lg ${
              can(1) ? 'bg-[#3b1c0c]/92 border-[#f97316] text-orange-200' : 'bg-[#120e0c]/88 border-stone-700 text-stone-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="text-[7px] font-bold leading-none">{cdText(1) || 'Slam'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Cast Banner Rally"
            data-testid="mobile-rally-btn"
            onPointerDown={(e) => fireSkill(e, 'rally')}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-lg ${
              can(2) ? 'bg-[#36280d]/92 border-[#eab308] text-amber-200' : 'bg-[#120e0c]/88 border-stone-700 text-stone-500'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="text-[7px] font-bold leading-none">{cdText(2) || 'Rly'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Cast Siege Volley"
            data-testid="mobile-volley-btn"
            onPointerDown={(e) => fireSkill(e, 'volley')}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-lg ${
              can(3) ? 'bg-[#3d170c]/92 border-[#fb923c] text-orange-100' : 'bg-[#120e0c]/88 border-stone-700 text-stone-500'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span className="text-[7px] font-bold leading-none">{cdText(3) || 'Vly'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Dodge Roll"
            data-testid="mobile-dodge-btn"
            onPointerDown={(e) => fireSkill(e, 'dodge')}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-lg ${
              can(4) ? 'bg-[#18222f]/92 border-[#93c5fd] text-sky-200' : 'bg-[#120e0c]/88 border-stone-700 text-stone-500'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span className="text-[7px] font-bold leading-none">{cdText(4) || 'Ddg'}</span>
          </button>
        </div>

        {/* Right Directional Charge-Swing Thumbstick */}
        <div
          ref={rightPadRef}
          role="application"
          aria-label="Directional Charge-Swing Joystick"
          data-testid="right-thumbstick"
          onPointerDown={handleRightDown}
          onPointerMove={handleRightMove}
          onPointerUp={handleRightEnd}
          onPointerCancel={handleRightEnd}
          className="relative w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-full border-2 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
          style={{
            borderColor: isCharging ? chargeStroke : 'rgba(217, 119, 6, 0.85)',
            background: isCharging
              ? 'radial-gradient(circle, rgba(68,26,14,0.88) 0%, rgba(18,10,8,0.92) 100%)'
              : 'radial-gradient(circle, rgba(44,24,14,0.82) 0%, rgba(12,10,9,0.88) 100%)',
            touchAction: 'none',
          }}
        >
          {/* Radial Charge Progress Ring */}
          <svg
            viewBox="0 0 92 92"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="46"
              cy="46"
              r="41"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="4"
            />
            <circle
              cx="46"
              cy="46"
              r="41"
              fill="none"
              stroke={chargeStroke}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
            />
          </svg>

          {/* Directional aim chevron */}
          {isCharging && (
            <div
              className="absolute inset-0 flex justify-center pointer-events-none"
              style={{ transform: `rotate(${aimAngleDeg}deg)` }}
            >
              <div
                className="w-0 h-0 -mt-1.5 border-l-[6px] border-r-[6px] border-b-[10px] border-l-transparent border-r-transparent"
                style={{ borderBottomColor: chargeStroke }}
              />
            </div>
          )}

          {/* Thumbstick Strike Knob */}
          <div
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 flex flex-col items-center justify-center shadow-[0_4px_12px_rgba(0,0,0,0.85)] pointer-events-none"
            style={{
              borderColor: isCharging ? '#fef08a' : '#f59e0b',
              background: isCharging
                ? 'radial-gradient(circle at 35% 30%, #ea580c, #7f1d1d)'
                : 'radial-gradient(circle at 35% 30%, #7c2d12, #2b120a)',
              transform: `translate(${rightKnob.x}px, ${rightKnob.y}px)`,
            }}
          >
            <Swords className="w-4 h-4 text-amber-100" />
            <span className="text-[7px] font-mono-num font-bold leading-none text-amber-200">
              {isCharging ? `${Math.round(charge01 * 100)}%` : 'HOLD'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
