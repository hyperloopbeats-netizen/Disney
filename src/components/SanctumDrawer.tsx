import { useState } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import {
  COMMANDER_CLASSES,
  getAspectById,
  LEGENDARY_ASPECTS,
  RARITY_COLOR,
  SQUAD_ARCHETYPES,
} from '../game/core/content';
import { LedgerKernel } from '../game/core/ledger';
import {
  CommanderClassId,
  GameHudSnapshot,
  LootItem,
  PersistedLedgerSave,
  SquadArchetypeId,
  TeamId,
} from '../game/core/types';

interface SanctumDrawerProps {
  save: PersistedLedgerSave;
  snap: GameHudSnapshot;
  ledger: LedgerKernel;
  onClose: () => void;
  onSelectClass: (id: CommanderClassId) => void;
  onSelectSquad: (id: SquadArchetypeId) => void;
  onSelectTeam: (team: TeamId) => void;
  onToggleAspect: (aspectId: string) => void;
  onEquipLoot: (item: LootItem) => void;
  onCommitCheckpoint: (payload: string, digest: string, headHash: string) => void;
}

const ZONE_LABELS = ['Head (0–5)', 'Torso (6–17)', 'Off-Hand (18–27)', 'Sword Arm (28–32)', 'Legs (33–43)', 'Banner (44–49)'];

export function SanctumDrawer({
  save,
  snap,
  ledger,
  onClose,
  onSelectClass,
  onSelectSquad,
  onSelectTeam,
  onToggleAspect,
  onEquipLoot,
  onCommitCheckpoint,
}: SanctumDrawerProps) {
  const [ledgerMsg, setLedgerMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Checkpoints saved before this field existed were hashed with the head saved beside them.
  const savedHead = save.lastCheckpointHead ?? save.ledgerHeadHash;

  const buildPayload = () =>
    JSON.stringify({
      class: save.commanderClass,
      squad: save.squadArchetype,
      team: save.playerTeam,
      morale: Number(snap.squadMorale01.toFixed(2)),
      scrap: Math.round(snap.scrap),
      kills: snap.kills,
      score: Math.round(snap.score),
    });

  const handleCommit = () => {
    const payload = buildPayload();
    const head = ledger.headHash;
    const digest = LedgerKernel.digestFor(head, payload);
    onCommitCheckpoint(payload, digest, head);
    setLedgerMsg({ ok: true, text: `Checkpoint committed · SHA-256 ${digest.slice(0, 16)}…` });
  };

  const handleVerify = () => {
    if (!save.lastCheckpointDigest || !save.lastCheckpointPayload) {
      setLedgerMsg({ ok: false, text: 'No committed checkpoint yet. Click Commit Checkpoint first.' });
      return;
    }
    const ok = LedgerKernel.verifyFor(savedHead, save.lastCheckpointPayload, save.lastCheckpointDigest);
    setLedgerMsg({
      ok,
      text: ok
        ? `Integrity VALID · Hash matches ${save.lastCheckpointDigest.slice(0, 16)}…`
        : 'Integrity MISMATCH · The save was changed after this checkpoint.',
    });
  };

  const handleTamperTest = () => {
    if (!save.lastCheckpointDigest || !save.lastCheckpointPayload) {
      const payload = buildPayload();
      const digest = ledger.computeCheckpointDigest(payload);
      const tampered = payload.replace('"morale":', '"morale":9.99, "orig":');
      const rejected = !ledger.verifyCheckpoint(tampered, digest);
      setLedgerMsg({
        ok: rejected,
        text: rejected
          ? 'TAMPER DETECTED & REJECTED · Mutated morale failed SHA-256 check.'
          : 'Tamper test failed to reject mutation.',
      });
      return;
    }
    const tampered = save.lastCheckpointPayload.replace(/("scrap":\d+)/, '"scrap":999999');
    const rejected = !LedgerKernel.verifyFor(savedHead, tampered, save.lastCheckpointDigest);
    setLedgerMsg({
      ok: rejected,
      text: rejected
        ? 'TAMPER DETECTED & REJECTED · Forged scrap value failed SHA-256 verification.'
        : 'Tamper test failed to reject mutation.',
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-label="Sanctum and Loadout"
        className="hud-plate rounded-lg w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800">
          <div>
            <h2 className="font-display text-xl text-[#f0c77c] tracking-wide">
              Sanctum &amp; Warband Loadout
            </h2>
            <p className="text-xs text-stone-400">
              Changes apply on next Rematch Reset · Scrap {Math.round(snap.scrap)} · Ledger Entries {snap.ledgerCount}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sanctum"
            className="h-9 w-9 rounded border border-stone-700 flex items-center justify-center text-stone-300 hover:text-white hover:border-[#e0a751] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto drawer-scroll p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Column 1: Class, Faction, Squad */}
          <div className="flex flex-col gap-5">
            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-stone-200">Faction Identity</h3>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectTeam(TeamId.IronDawn)}
                    className={`px-3 py-1 text-xs rounded border cursor-pointer ${
                      save.playerTeam === TeamId.IronDawn
                        ? 'bg-[#c88d3a]/25 border-[#e0a751] text-[#f5d59c]'
                        : 'border-stone-700 text-stone-400'
                    }`}
                  >
                    Iron Dawn
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTeam(TeamId.AbyssalCrown)}
                    className={`px-3 py-1 text-xs rounded border cursor-pointer ${
                      save.playerTeam === TeamId.AbyssalCrown
                        ? 'bg-purple-600/25 border-purple-400 text-purple-200'
                        : 'border-stone-700 text-stone-400'
                    }`}
                  >
                    Abyssal Crown
                  </button>
                </div>
              </div>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-stone-200 mb-2">Commander Class</h3>
              <div className="flex flex-col gap-2">
                {COMMANDER_CLASSES.map((c) => {
                  const active = save.commanderClass === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClass(c.id)}
                      className={`text-left p-3 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#c88d3a]/18 border-[#e0a751]'
                          : 'bg-stone-900/60 border-stone-800 hover:border-stone-600'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="font-medium text-sm text-stone-100">{c.name}</span>
                        <span className="text-xs text-stone-400">{c.role}</span>
                      </div>
                      <p className="text-xs text-stone-400 leading-relaxed">{c.summary}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-stone-200 mb-2">Warband Retinue</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SQUAD_ARCHETYPES.map((sq) => {
                  const active = save.squadArchetype === sq.id;
                  return (
                    <button
                      key={sq.id}
                      type="button"
                      onClick={() => onSelectSquad(sq.id)}
                      className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#c88d3a]/18 border-[#e0a751]'
                          : 'bg-stone-900/60 border-stone-800 hover:border-stone-600'
                      }`}
                    >
                      <div className="text-xs font-semibold text-stone-100">{sq.name}</div>
                      <div className="text-[11px] text-stone-400 mb-1">
                        {sq.roleLabel} · {sq.headcount} units
                      </div>
                      <div className="text-[11px] text-stone-500 font-mono-num">
                        Reach {sq.reachMeters}m · Siege {sq.siegeMult}×
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Column 2: Legendary Aspects, Anatomy, SHA-256 Ledger & Loot Bag */}
          <div className="flex flex-col gap-5">
            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-stone-200">
                  Squad-Linking Legendary Aspects ({save.equippedAspects.length}/3)
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto drawer-scroll pr-1">
                {LEGENDARY_ASPECTS.map((a) => {
                  const active = save.equippedAspects.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onToggleAspect(a.id)}
                      className={`text-left p-2 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 border-[#e0a751]'
                          : 'bg-stone-900/60 border-stone-800 hover:border-stone-600'
                      }`}
                    >
                      <div className="text-xs font-medium" style={{ color: active ? '#f5d59c' : '#e7e5e4' }}>
                        {a.name}
                      </div>
                      <div className="text-[11px] text-stone-400 leading-snug mt-0.5">{a.summary}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 50-part Anatomy Status */}
            <section className="p-3.5 rounded bg-stone-900/60 border border-stone-800">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-stone-200">50-Part Anatomy Integrity</h3>
                <span className="text-xs font-mono-num text-stone-400">
                  Detached {snap.commanderDetachedParts}/50
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ZONE_LABELS.map((label, i) => {
                  const ratio = snap.commanderAnatomyPreview[i] ?? 1;
                  return (
                    <div key={label} className="text-[11px]">
                      <div className="flex justify-between text-stone-400 mb-0.5">
                        <span>{label}</span>
                        <span className="font-mono-num">{Math.round(ratio * 100)}%</span>
                      </div>
                      <div className="h-1.5 bg-stone-950 rounded-sm overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${ratio * 100}%`,
                            backgroundColor: ratio > 0.7 ? '#c88d3a' : ratio > 0.4 ? '#f97316' : '#dc2626',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Loot Bag */}
            <section>
              <h3 className="text-sm font-semibold text-stone-200 mb-2">
                Loot Cache ({save.inventory.length})
              </h3>
              <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto drawer-scroll pr-1">
                {save.inventory.slice(0, 12).map((item) => {
                  const eq = save.equippedGear[item.slot]?.id === item.id;
                  const asp = getAspectById(item.aspectId);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-stone-900/70 border border-stone-800"
                    >
                      <div className="min-w-0">
                        <div
                          className="text-xs font-medium truncate"
                          style={{ color: RARITY_COLOR[item.rarity] }}
                        >
                          {item.name}
                        </div>
                        <div className="text-[11px] text-stone-400 truncate">
                          {item.slot} · Power {item.power}
                          {asp ? ` · ${asp.name}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEquipLoot(item)}
                        className={`px-2.5 py-1 text-xs rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                          eq
                            ? 'border-[#e0a751] text-[#f5d59c] bg-[#c88d3a]/20'
                            : 'border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {eq ? 'Equipped' : 'Equip'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* SHA-256 Ledger Checkpoint */}
            <section className="p-3.5 rounded bg-stone-950/70 border border-stone-800">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-stone-200">SHA-256 Ledger Checkpoint</h3>
                <span className="font-mono-num text-[11px] text-stone-400">
                  Head: {snap.ledgerHeadHash.slice(0, 12)}…
                </span>
              </div>
              <div className="flex flex-wrap gap-2 mb-2">
                <button
                  type="button"
                  onClick={handleCommit}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-[#e0a751] text-stone-950 hover:bg-[#f0be6e] cursor-pointer"
                >
                  Commit Checkpoint
                </button>
                <button
                  type="button"
                  onClick={handleVerify}
                  className="px-3 py-1.5 text-xs font-medium rounded border border-stone-700 text-stone-200 hover:border-[#e0a751] cursor-pointer"
                >
                  Verify Integrity
                </button>
                <button
                  type="button"
                  onClick={handleTamperTest}
                  className="px-3 py-1.5 text-xs font-medium rounded border border-rose-800 text-rose-300 hover:border-rose-500 cursor-pointer"
                >
                  Simulate Tamper
                </button>
              </div>
              {ledgerMsg && (
                <div
                  className={`flex items-center gap-2 text-xs font-mono-num ${
                    ledgerMsg.ok ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {ledgerMsg.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{ledgerMsg.text}</span>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
