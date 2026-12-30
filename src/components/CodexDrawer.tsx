import { useState } from 'react';
import { CheckCircle2, Play, X, XCircle } from 'lucide-react';
import {
  AUDIO_VFX_CUES,
  COMMANDER_CLASSES,
  GDD_FORMULAS,
  GODOT_BLUEPRINT,
  LEGENDARY_ASPECTS,
  SIEGE_DAMAGE_TABLE,
  SQUAD_ARCHETYPES,
  TTK_TABLE,
} from '../game/core/content';
import { HarnessResult, runAllHarnesses } from '../game/core/harnesses';

interface CodexDrawerProps {
  onClose: () => void;
}

type CodexTab = 'gdd' | 'blueprint' | 'content' | 'tests';

export function CodexDrawer({ onClose }: CodexDrawerProps) {
  const [tab, setTab] = useState<CodexTab>('gdd');
  const [results, setResults] = useState<HarnessResult[] | null>(null);

  const handleRunHarnesses = () => {
    setResults(runAllHarnesses());
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4">
      <div
        role="dialog"
        aria-label="Field Codex and Blueprint"
        className="hud-plate rounded-lg w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800">
          <div>
            <h2 className="font-display text-xl text-[#f0c77c] tracking-wide">
              BreachLedger Design Codex &amp; Blueprint
            </h2>
            <p className="text-xs text-stone-400">
              Complete GDD formulas, Godot 4 / C# architecture, content pack, and live verification harnesses.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Codex"
            className="h-9 w-9 rounded border border-stone-700 flex items-center justify-center text-stone-300 hover:text-white hover:border-[#e0a751] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-6 py-2.5 border-b border-stone-800 bg-stone-950/60 overflow-x-auto">
          {(
            [
              { id: 'gdd', label: 'GDD & Balance' },
              { id: 'blueprint', label: 'Engine Blueprint' },
              { id: 'content', label: 'Content Pack' },
              { id: 'tests', label: 'Live Harnesses' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-[#c88d3a]/25 border-[#e0a751] text-[#f5d59c]'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto drawer-scroll p-6 text-sm">
          {tab === 'gdd' && (
            <div className="flex flex-col gap-6">
              <section>
                <h3 className="font-display text-base text-[#f0c77c] mb-3">Combat &amp; Anatomy Formulas</h3>
                <div className="flex flex-col gap-2">
                  {GDD_FORMULAS.map((f) => (
                    <div key={f.name} className="p-3 rounded bg-stone-900/70 border border-stone-800">
                      <div className="text-xs font-semibold text-stone-100 mb-1">{f.name}</div>
                      <code className="block font-mono-num text-xs text-amber-300/95 mb-1">{f.formula}</code>
                      <div className="text-xs text-stone-400">{f.notes}</div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-display text-base text-[#f0c77c] mb-2">TTK Targets</h3>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-700 text-stone-400 text-left">
                        <th className="py-1.5 pr-2">Matchup</th>
                        <th className="py-1.5 pr-2">Target TTK</th>
                        <th className="py-1.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TTK_TABLE.map((row) => (
                        <tr key={row.matchup} className="border-b border-stone-800/80 text-stone-300">
                          <td className="py-2 pr-2 font-medium text-stone-100">{row.matchup}</td>
                          <td className="py-2 pr-2 font-mono-num text-amber-300 whitespace-nowrap">{row.targetTtk}</td>
                          <td className="py-2 text-stone-400">{row.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h3 className="font-display text-base text-[#f0c77c] mb-2">Siege &amp; Channel Table</h3>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-stone-700 text-stone-400 text-left">
                        <th className="py-1.5 pr-2">Channel</th>
                        <th className="py-1.5 pr-2">Pen</th>
                        <th className="py-1.5 pr-2">Guard</th>
                        <th className="py-1.5">Gate Mult</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SIEGE_DAMAGE_TABLE.map((row) => (
                        <tr key={row.channel} className="border-b border-stone-800/80 text-stone-300">
                          <td className="py-2 pr-2 font-medium text-stone-100">{row.channel}</td>
                          <td className="py-2 pr-2 font-mono-num">{row.effectivePen}</td>
                          <td className="py-2 pr-2 font-mono-num">{row.guardFactor}</td>
                          <td className="py-2 font-mono-num text-orange-400">{row.gateMult}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === 'blueprint' && (
            <div className="flex flex-col gap-6">
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-display text-base text-[#f0c77c] mb-2">Godot 4 / .NET Project Tree</h3>
                  <pre className="p-3.5 rounded bg-stone-950 border border-stone-800 font-mono-num text-[11px] text-stone-300 overflow-x-auto leading-relaxed">
                    {GODOT_BLUEPRINT.folderTree}
                  </pre>
                </div>
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="font-display text-base text-[#f0c77c] mb-2">Physics Collision Layers</h3>
                    <div className="flex flex-col gap-1.5">
                      {GODOT_BLUEPRINT.collisionLayers.map((l) => (
                        <div key={l.layer} className="flex items-start gap-3 text-xs p-2 rounded bg-stone-900/60 border border-stone-800">
                          <span className="font-mono-num text-amber-300 w-5 shrink-0">L{l.layer}</span>
                          <div>
                            <span className="font-semibold text-stone-100 mr-2">{l.name}</span>
                            <span className="text-stone-400">{l.masks}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-display text-base text-[#f0c77c] mb-2">Siege Map Flow</h3>
                    <div className="flex flex-col gap-2 text-xs text-stone-300">
                      {GODOT_BLUEPRINT.siegeMapFlow.map((phase) => (
                        <p key={phase} className="p-2.5 rounded bg-stone-900/60 border border-stone-800 leading-relaxed">
                          {phase}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === 'content' && (
            <div className="flex flex-col gap-6">
              <section>
                <h3 className="font-display text-base text-[#f0c77c] mb-2">3 Commander Classes</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {COMMANDER_CLASSES.map((c) => (
                    <div key={c.id} className="p-3 rounded bg-stone-900/70 border border-stone-800 text-xs">
                      <div className="font-semibold text-stone-100 text-sm mb-0.5">{c.name}</div>
                      <div className="text-amber-300/90 mb-1.5">{c.role}</div>
                      <p className="text-stone-400 leading-relaxed">{c.summary}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-display text-base text-[#f0c77c] mb-2">6 Squad Archetypes</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {SQUAD_ARCHETYPES.map((s) => (
                    <div key={s.id} className="p-3 rounded bg-stone-900/70 border border-stone-800 text-xs">
                      <div className="font-semibold text-stone-100">{s.name}</div>
                      <div className="text-stone-400 mb-1">{s.roleLabel}</div>
                      <div className="font-mono-num text-[11px] text-amber-300 mb-1">
                        {s.headcount} units · Reach {s.reachMeters}m · Siege {s.siegeMult}×
                      </div>
                      <p className="text-stone-400 leading-snug">{s.summary}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-display text-base text-[#f0c77c] mb-2">12 Legendary Aspects</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {LEGENDARY_ASPECTS.map((a) => (
                    <div key={a.id} className="p-2.5 rounded bg-stone-900/70 border border-stone-800 text-xs">
                      <div className="font-medium text-amber-200">{a.name}</div>
                      <div className="text-stone-300 mt-0.5">{a.summary}</div>
                      <div className="text-stone-500 mt-0.5 text-[11px]">{a.squadEffect}</div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="font-display text-base text-[#f0c77c] mb-2">Audio &amp; VFX Cue Sheet</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {AUDIO_VFX_CUES.map((c) => (
                    <div key={c.event} className="p-2.5 rounded bg-stone-900/70 border border-stone-800">
                      <div className="font-semibold text-stone-100">{c.event}</div>
                      <div className="text-stone-400 mt-0.5">VFX: {c.vfx}</div>
                      <div className="text-stone-400">Audio: {c.audio}</div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'tests' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-stone-400 max-w-xl">
                  Executes the deterministic C# master test harnesses directly in TypeScript:
                  SHA-256 checkpoint tamper detection, ShieldWall guard mitigation vs flank bypass,
                  bounded feedback DrainBatch(48), and formation/anatomy cripple solvers.
                </p>
                <button
                  type="button"
                  onClick={handleRunHarnesses}
                  className="px-4 py-2 text-xs font-semibold rounded bg-[#e0a751] text-stone-950 hover:bg-[#f0be6e] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run All Harnesses
                </button>
              </div>

              {!results ? (
                <div className="p-6 rounded bg-stone-900/50 border border-stone-800 text-xs text-stone-400 text-center">
                  Click &ldquo;Run All Harnesses&rdquo; to execute the deterministic test suite.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {results.map((r) => (
                    <div
                      key={r.name}
                      className={`p-3 rounded border flex items-start gap-3 ${
                        r.passed
                          ? 'bg-emerald-950/35 border-emerald-700/60'
                          : 'bg-rose-950/35 border-rose-700/60'
                      }`}
                    >
                      {r.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-xs font-semibold font-mono-num text-stone-100">
                          {r.passed ? 'PASS' : 'FAIL'} · {r.name}
                        </div>
                        <div className="text-xs text-stone-300 mt-0.5">{r.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
