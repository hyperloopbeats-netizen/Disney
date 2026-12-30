// Ornate circular dark-gothic tactical minimap scaled for the 10.5x expanded BreachLedger world,
// showing roads, curtain wall with open flank breaches, 3 Recharge Pubs, 5 Enemy Legions, allies, loot & boss.

import { TeamId } from '../game/core/types';
import {
  GATE_HALF_OPENING,
  GATE_Z,
  MAP_HALF_W,
  MAP_MAX_Z,
  MAP_MIN_Z,
  WALL_SEGMENT_MAX_X,
} from '../game/core/worldMap';

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'ally' | 'enemy' | 'boss' | 'loot' | 'pub' | 'legion';
  label?: string;
}

interface GothicMinimapProps {
  commanderX: number;
  commanderZ: number;
  commanderYaw: number;
  gateBreached: boolean;
  playerTeam: TeamId;
  wallMaxX?: number;
  gateZ?: number;
  gateHalfOpening?: number;
  entities: MinimapEntity[];
}

const WORLD_SPAN_X = MAP_HALF_W * 2; // 180
const WORLD_SPAN_Z = MAP_MAX_Z - MAP_MIN_Z; // 170
const WORLD_CENTER_Z = (MAP_MAX_Z + MAP_MIN_Z) * 0.5; // -10
const SIZE = 148;

function toMap(wx: number, wz: number): [number, number] {
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const px = cx + (wx / WORLD_SPAN_X) * (SIZE * 0.78);
  const py = cy + ((wz - WORLD_CENTER_Z) / WORLD_SPAN_Z) * (SIZE * 0.78);
  return [px, py];
}

export function GothicMinimap({
  commanderX,
  commanderZ,
  commanderYaw,
  gateBreached,
  wallMaxX = WALL_SEGMENT_MAX_X,
  gateZ = GATE_Z,
  gateHalfOpening = GATE_HALF_OPENING,
  entities,
}: GothicMinimapProps) {
  const [px, py] = toMap(commanderX, commanderZ);
  const [wallEndL, wallY] = toMap(-wallMaxX, gateZ);
  const [wallEndR] = toMap(wallMaxX, gateZ);
  const [gateL] = toMap(-gateHalfOpening, gateZ);
  const [gateR] = toMap(gateHalfOpening, gateZ);
  const [roadL] = toMap(-4.5, 0);
  const [roadR] = toMap(4.5, 0);
  const [, southRoadY] = toMap(0, 20);
  const [, northRoadY] = toMap(0, -34);
  const [westRoadX] = toMap(-46, 0);
  const [eastRoadX] = toMap(46, 0);

  const headingDeg = (-commanderYaw * 180) / Math.PI + 180;

  return (
    <div
      className="relative w-[104px] h-[104px] sm:w-[144px] sm:h-[144px] select-none pointer-events-none"
      aria-label="Battlefield Minimap"
      data-testid="gothic-minimap"
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]">
        <defs>
          <clipPath id="mmClip">
            <circle cx={SIZE / 2} cy={SIZE / 2} r={60} />
          </clipPath>
          <radialGradient id="mmGround" cx="50%" cy="46%" r="60%">
            <stop offset="0%" stopColor="#3c342b" />
            <stop offset="68%" stopColor="#231f1b" />
            <stop offset="100%" stopColor="#12100e" />
          </radialGradient>
          <linearGradient id="mmRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#b88c46" />
            <stop offset="35%" stopColor="#5c4624" />
            <stop offset="70%" stopColor="#8c6831" />
            <stop offset="100%" stopColor="#332616" />
          </linearGradient>
        </defs>

        <circle cx={SIZE / 2} cy={SIZE / 2} r={69} fill="#14110f" stroke="#080706" strokeWidth="3" />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={64} fill="url(#mmGround)" stroke="url(#mmRing)" strokeWidth="4.5" />

        {Array.from({ length: 16 }).map((_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const inner = i % 4 === 0 ? 59 : 61;
          return (
            <line
              key={i}
              x1={SIZE / 2 + Math.cos(a) * inner}
              y1={SIZE / 2 + Math.sin(a) * inner}
              x2={SIZE / 2 + Math.cos(a) * 65}
              y2={SIZE / 2 + Math.sin(a) * 65}
              stroke={i % 4 === 0 ? '#f0c77c' : '#8a6b3a'}
              strokeWidth={i % 4 === 0 ? 1.8 : 1}
              opacity={0.85}
            />
          );
        })}

        <g clipPath="url(#mmClip)">
          {/* Interconnected cobblestone road network */}
          <rect x={roadL} y={14} width={Math.max(4, roadR - roadL)} height={SIZE - 28} fill="#50463b" opacity={0.72} />
          <rect x={22} y={southRoadY - 2} width={SIZE - 44} height={4} fill="#50463b" opacity={0.62} />
          <rect x={28} y={northRoadY - 2} width={SIZE - 56} height={4} fill="#50463b" opacity={0.62} />
          <rect x={westRoadX - 2} y={24} width={4} height={SIZE - 48} fill="#50463b" opacity={0.55} />
          <rect x={eastRoadX - 2} y={24} width={4} height={SIZE - 48} fill="#50463b" opacity={0.55} />

          {/* Curtain wall segment [-32..32] showing OPEN FLANK PASSAGES beyond! */}
          <rect x={wallEndL} y={wallY - 2.5} width={Math.max(2, gateL - wallEndL)} height={5} fill="#181615" stroke="#7d6748" strokeWidth="0.9" />
          <rect x={gateR} y={wallY - 2.5} width={Math.max(2, wallEndR - gateR)} height={5} fill="#181615" stroke="#7d6748" strokeWidth="0.9" />

          {/* Flank end bastion dots */}
          <circle cx={wallEndL} cy={wallY} r={2.8} fill="#383028" stroke="#a6895b" strokeWidth="0.7" />
          <circle cx={wallEndR} cy={wallY} r={2.8} fill="#383028" stroke="#a6895b" strokeWidth="0.7" />

          {/* Outer Gate indicator */}
          <line
            x1={gateL}
            y1={wallY}
            x2={gateR}
            y2={wallY}
            stroke={gateBreached ? '#fb923c' : '#ff6b1a'}
            strokeWidth={gateBreached ? 1.8 : 3.6}
            strokeDasharray={gateBreached ? '2 2' : undefined}
          />

          {/* Live entities: Pubs, Legion camps, Allies, Enemies, Loot, Boss */}
          {entities.map((e, idx) => {
            const [ex, ey] = toMap(e.x, e.z);
            if (e.kind === 'pub') {
              return (
                <g key={`p_${idx}`} transform={`translate(${ex},${ey})`}>
                  <circle r="5.6" fill="#34d399" opacity={0.22} />
                  <polygon points="0,-4 4.2,0 3,0 3,3.6 -3,3.6 -3,0 -4.2,0" fill="#fbbf24" stroke="#0c0a08" strokeWidth="0.8" />
                </g>
              );
            }
            if (e.kind === 'legion') {
              return (
                <g key={`lg_${idx}`} transform={`translate(${ex},${ey})`}>
                  <polygon points="0,-4.4 4.4,0 0,4.4 -4.4,0" fill="none" stroke="#f87171" strokeWidth="1.2" opacity={0.85} />
                </g>
              );
            }
            if (e.kind === 'loot') {
              return (
                <g key={`l_${idx}`} transform={`translate(${ex},${ey})`}>
                  <polygon points="0,-4.5 1.5,-1.5 4.5,0 1.5,1.5 0,4.5 -1.5,1.5 -4.5,0 -1.5,-1.5" fill="#fb923c" stroke="#fff7ed" strokeWidth="0.5" />
                </g>
              );
            }
            if (e.kind === 'boss') {
              return (
                <g key={`b_${idx}`} transform={`translate(${ex},${ey})`}>
                  <circle r="5.6" fill="#dc2626" opacity={0.94} stroke="#fde047" strokeWidth="1.1" />
                  <circle cx="-1.6" cy="-0.8" r="1.1" fill="#09090b" />
                  <circle cx="1.6" cy="-0.8" r="1.1" fill="#09090b" />
                </g>
              );
            }
            if (e.kind === 'ally') {
              return <circle key={`a_${idx}`} cx={ex} cy={ey} r={1.8} fill="#60a5fa" />;
            }
            return <circle key={`e_${idx}`} cx={ex} cy={ey} r={1.9} fill="#ef4444" />;
          })}

          {/* Commander directional chevron */}
          <g transform={`translate(${px},${py}) rotate(${headingDeg})`}>
            <circle r="4.6" fill="#fde047" opacity={0.3} />
            <polygon points="0,-5.2 3.8,3.8 0,1.8 -3.8,3.8" fill="#fef08a" stroke="#18120c" strokeWidth="1" />
          </g>
        </g>

        <polygon points={`${SIZE / 2},3 ${SIZE / 2 + 4.5},11 ${SIZE / 2 - 4.5},11`} fill="#c9973b" stroke="#0f0b07" strokeWidth="1" />
        <polygon points={`${SIZE / 2},${SIZE - 3} ${SIZE / 2 + 3.5},${SIZE - 10} ${SIZE / 2 - 3.5},${SIZE - 10}`} fill="#6e5429" />
        <polygon points={`3,${SIZE / 2} 10,${SIZE / 2 - 3.5} 10,${SIZE / 2 + 3.5}`} fill="#6e5429" />
        <polygon points={`${SIZE - 3},${SIZE / 2} ${SIZE - 10},${SIZE / 2 - 3.5} ${SIZE - 10},${SIZE / 2 + 3.5}`} fill="#6e5429" />
      </svg>
    </div>
  );
}
