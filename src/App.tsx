/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CodexDrawer } from './components/CodexDrawer';
import { PlayingHud } from './components/PlayingHud';
import { SanctumDrawer } from './components/SanctumDrawer';
import { StatusModal } from './components/StatusModal';
import { RadialOrdersMenu } from './components/RadialOrdersMenu';
import { SettingsModal } from './components/SettingsModal';
import { TitleOverlay } from './components/TitleOverlay';
import { nextTutorialStep, TutorialHint, TutorialStep } from './components/TutorialHint';
import { ArmoryTab, UpgradesModal } from './components/UpgradesModal';
import { BreachLedgerSimulation } from './game/core/simulation';
import { bankMatchResult } from './game/core/banking';
import { KeyBindings } from './game/core/keyBindings';
import { LedgerKernel } from './game/core/ledger';
import { defaultGraphicsQuality, loadSave, writeSave } from './game/core/storage';
import {
  CombatStance,
  CommanderClassId,
  FormationShape,
  GameHudSnapshot,
  GraphicsQuality,
  LootItem,
  PersistedLedgerSave,
  SquadArchetypeId,
  TeamId,
} from './game/core/types';
import { BattlefieldEngine, ProjectedCallout, ProjectedLootLabel } from './game/scene/BattlefieldEngine';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BattlefieldEngine | null>(null);
  const simRef = useRef<BreachLedgerSimulation | null>(null);

  const [save, setSave] = useState<PersistedLedgerSave>(() => loadSave());
  const [snap, setSnap] = useState<GameHudSnapshot | null>(null);
  const [callouts, setCallouts] = useState<ProjectedCallout[]>([]);
  const [lootLabels, setLootLabels] = useState<ProjectedLootLabel[]>([]);
  const [sanctumOpen, setSanctumOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [upgradesOpen, setUpgradesOpen] = useState(false);
  const [armoryTab, setArmoryTab] = useState<ArmoryTab>('upgrades');
  const [muted, setMuted] = useState(false);
  const wantsTouchControls = () =>
    typeof window !== 'undefined'
      ? window.innerWidth <= 900 || window.matchMedia?.('(pointer: coarse)').matches === true
      : false;
  const [showMobileControls, setShowMobileControls] = useState(wantsTouchControls);
  // Once the player toggles touch controls by hand, resizing no longer changes them.
  const mobileControlsManualRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tutorialStep, setTutorialStep] = useState<TutorialStep>(() => (loadSave().tutorialDone ? 3 : 0));
  const tutorialStartFormationRef = useRef<FormationShape | null>(null);

  // Save-integrity check on startup: the last committed checkpoint must still
  // match the chain head that was saved with it.
  const [saveWarning] = useState<string | null>(() => {
    if (!save.lastCheckpointDigest || !save.lastCheckpointPayload) return null;
    const head = save.lastCheckpointHead ?? save.ledgerHeadHash;
    return LedgerKernel.verifyFor(head, save.lastCheckpointPayload, save.lastCheckpointDigest)
      ? null
      : 'Your last ledger checkpoint no longer matches this save. It may have been edited outside the game.';
  });
  const saveRef = useRef(save);
  const matchBankedRef = useRef(false);
  saveRef.current = save;

  useEffect(() => {
    const onResize = () => {
      if (!mobileControlsManualRef.current) setShowMobileControls(wantsTouchControls());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const persist = (next: PersistedLedgerSave) => {
    saveRef.current = next;
    setSave(next);
    writeSave(next);
  };

  const showNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? null : cur)), 6000);
  };

  // Saves a match's rewards. Items past the inventory limit are salvaged for
  // Scrap, which goes to the simulation too, since it holds the running total.
  const bankMatch = (snapNow: GameHudSnapshot) => {
    const sim = simRef.current;
    if (!sim) return;
    const result = bankMatchResult(saveRef.current, snapNow, sim.collectedItems);
    sim.collectedItems = [];
    sim.scrap += result.salvagedScrap;
    persist(result.save);
    if (result.salvaged.length > 0) {
      showNotice(
        `Inventory full: salvaged ${result.salvaged.length} weaker item${result.salvaged.length === 1 ? '' : 's'} for ${result.salvagedScrap} Scrap.`,
      );
    }
  };

  // Leaving a match early (title, restart, closing the tab) still keeps its loot.
  const bankIfMidMatch = () => {
    const sim = simRef.current;
    if (!sim || matchBankedRef.current) return;
    if (sim.phase !== 'playing' && sim.phase !== 'paused') return;
    bankMatch(sim.getHudSnapshot());
  };

  const restartMatch = () => {
    bankIfMidMatch();
    engineRef.current?.triggerRematchReset(true);
  };

  const handleVolume = (v: number) => {
    engineRef.current?.audio.setVolume(v);
    persist({ ...saveRef.current, volume: v });
  };

  const handleGraphicsQuality = (q: GraphicsQuality) => {
    engineRef.current?.setGraphicsQuality(q);
    persist({ ...saveRef.current, graphicsQuality: q });
  };

  const handleKeyBindings = (b: KeyBindings) => {
    engineRef.current?.setKeyBindings(b);
    persist({ ...saveRef.current, keyBindings: b });
  };

  const closeOrders = useCallback(() => setOrdersOpen(false), []);

  const onKeyCaptureChange = useCallback((capturing: boolean) => {
    if (engineRef.current) engineRef.current.keyCaptureActive = capturing;
  }, []);

  const handleSkipTutorial = () => {
    setTutorialStep(3);
    persist({ ...saveRef.current, tutorialDone: true });
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSave = saveRef.current;
    const sim = new BreachLedgerSimulation({
      playerTeam: initialSave.playerTeam,
      commanderClass: initialSave.commanderClass,
      squadArchetype: initialSave.squadArchetype,
      equippedAspects: initialSave.equippedAspects,
      equippedGear: initialSave.equippedGear,
      riftTier: 1,
      lowGoreMode: false,
      bestScore: initialSave.bestScore,
      initialScrap: initialSave.scrap,
      initialHeroLevel: initialSave.heroLevel,
      initialHeroXp: initialSave.heroXp,
      initialUpgrades: initialSave.upgrades,
      initialCatalog: initialSave.catalog,
      initialStory: initialSave.story,
      levelSeed: initialSave.levelSeed,
    });
    simRef.current = sim;

    const engine = new BattlefieldEngine(container, sim, {
      onHudUpdate: (nextSnap) => {
        setSnap(nextSnap);
        if (nextSnap.phase === 'playing') {
          if (tutorialStartFormationRef.current === null) tutorialStartFormationRef.current = nextSnap.activeFormation;
          setTutorialStep((step) => {
            const next = nextTutorialStep(step, nextSnap, tutorialStartFormationRef.current ?? nextSnap.activeFormation);
            if (next === 3 && step !== 3) persist({ ...saveRef.current, tutorialDone: true });
            return next;
          });
        }
        // Bank the match once, on the first HUD update after it ends. The HUD
        // keeps updating ten times a second on the victory and defeat screens,
        // so without this guard the save was rewritten (and Scrap added) on
        // every tick.
        if (nextSnap.phase === 'victory' || nextSnap.phase === 'defeat') {
          if (!matchBankedRef.current) {
            matchBankedRef.current = true;
            bankMatch(nextSnap);
          }
        } else if (nextSnap.phase === 'playing' || nextSnap.phase === 'title') {
          matchBankedRef.current = false;
        }
      },
      // Skip the re-render when both the old and new lists are empty.
      onCalloutsUpdate: (next) => setCallouts((prev) => (prev.length === 0 && next.length === 0 ? prev : next)),
      onLootLabelsUpdate: (next) => setLootLabels((prev) => (prev.length === 0 && next.length === 0 ? prev : next)),
      onAudioMuteChange: setMuted,
      onToggleSanctum: () => {
        setCodexOpen(false);
        setUpgradesOpen(false);
        setSanctumOpen((v) => !v);
      },
      onToggleCodex: () => {
        setSanctumOpen(false);
        setUpgradesOpen(false);
        setCodexOpen((v) => !v);
      },
      onToggleOrders: () => setOrdersOpen((v) => !v),
      onToggleUpgrades: () => {
        setSanctumOpen(false);
        setCodexOpen(false);
        setUpgradesOpen((v) => !v);
      },
    });
    engineRef.current = engine;
    engine.setGraphicsQuality(initialSave.graphicsQuality ?? defaultGraphicsQuality());
    engine.setKeyBindings(initialSave.keyBindings);
    engine.audio.setVolume(initialSave.volume ?? 1);

    // Keep loot from a match the player closes the tab on.
    const onPageHide = () => bankIfMidMatch();
    window.addEventListener('pagehide', onPageHide);

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    }

    return () => {
      window.removeEventListener('pagehide', onPageHide);
      engine.dispose();
      engineRef.current = null;
      simRef.current = null;
    };
  }, []);

  const syncSimFromSave = (next: PersistedLedgerSave, resetScene = false) => {
    const sim = simRef.current;
    const eng = engineRef.current;
    if (!sim || !eng) return;
    sim.updateConfig({
      playerTeam: next.playerTeam,
      commanderClass: next.commanderClass,
      squadArchetype: next.squadArchetype,
      equippedAspects: next.equippedAspects,
      equippedGear: next.equippedGear,
      bestScore: next.bestScore,
    });
    if (resetScene) {
      eng.triggerRematchReset(sim.phase === 'playing');
    } else {
      eng.syncCommanderTeamColors();
      setSnap(sim.getHudSnapshot());
    }
  };

  const handleSelectTeam = (team: TeamId) => {
    const next = { ...save, playerTeam: team };
    persist(next);
    syncSimFromSave(next, true);
  };

  const handleSelectClass = (id: CommanderClassId) => {
    const next = { ...save, commanderClass: id };
    persist(next);
    syncSimFromSave(next, false);
  };

  const handleSelectSquad = (id: SquadArchetypeId) => {
    const next = { ...save, squadArchetype: id };
    persist(next);
    syncSimFromSave(next, false);
  };

  const handleToggleAspect = (aspectId: string) => {
    const exists = save.equippedAspects.includes(aspectId);
    const updated = exists
      ? save.equippedAspects.filter((a) => a !== aspectId)
      : [...save.equippedAspects.slice(-2), aspectId];
    const next = { ...save, equippedAspects: updated };
    persist(next);
    syncSimFromSave(next, false);
  };

  const handleEquipLoot = (item: LootItem) => {
    const next: PersistedLedgerSave = {
      ...save,
      equippedGear: { ...save.equippedGear, [item.slot]: item },
      equippedAspects:
        item.aspectId && !save.equippedAspects.includes(item.aspectId)
          ? [...save.equippedAspects.slice(-2), item.aspectId]
          : save.equippedAspects,
    };
    persist(next);
    syncSimFromSave(next, false);
  };

  const handleCommitCheckpoint = (payload: string, digest: string, headHash: string) => {
    const sim = simRef.current;
    if (!sim) return;
    persist({
      ...save,
      lastCheckpointPayload: payload,
      lastCheckpointDigest: digest,
      lastCheckpointHead: headHash,
      ledgerHeadHash: sim.ledger.headHash,
      ledgerCount: sim.ledger.count,
    });
  };

  const handleNextRift = () => {
    const sim = simRef.current;
    const eng = engineRef.current;
    if (!sim || !eng) return;
    sim.updateConfig({ riftTier: sim.config.riftTier + 1 });
    eng.triggerRematchReset(true);
  };

  const handleToggleLowGore = () => {
    const sim = simRef.current;
    const eng = engineRef.current;
    if (!sim || !eng) return;
    sim.updateConfig({ lowGoreMode: !sim.config.lowGoreMode });
    eng.syncCommanderTeamColors();
    setSnap(sim.getHudSnapshot());
  };

  const persistCatalogAndStory = () => {
    const sim = simRef.current;
    const eng = engineRef.current;
    if (!sim) return;
    if (eng) eng.syncHud();
    const nextSnap = sim.getHudSnapshot();
    setSnap(nextSnap);
    persist({
      ...saveRef.current,
      scrap: nextSnap.scrap,
      heroLevel: nextSnap.heroLevel,
      heroXp: nextSnap.heroXp,
      upgrades: nextSnap.upgrades,
      catalog: {
        unlockedWeapons: nextSnap.unlockedWeapons,
        equippedWeaponId: nextSnap.equippedWeaponId,
        ownedBonuses: nextSnap.ownedBonuses,
        upgradeRanks: nextSnap.catalogUpgradeRanks,
      },
      story: {
        currentAct: nextSnap.storyAct,
        completedActs: nextSnap.storyCompletedActs,
        actBannerDismissed: sim.story.actBannerDismissed,
        campaignComplete: nextSnap.storyCampaignComplete,
      },
    });
  };

  const handleBuyCatalogUpgrade = (id: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (!sim.buyCatalogUpgrade(id).ok) return;
    persistCatalogAndStory();
  };

  const handleBuyOrEquipWeapon = (id: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (!sim.buyOrEquipWeapon(id).ok) return;
    persistCatalogAndStory();
  };

  const handleBuyBonus = (id: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (!sim.buyBonus(id).ok) return;
    persistCatalogAndStory();
  };

  const handleSelectStoryAct = (act: number) => {
    const sim = simRef.current;
    if (!sim) return;
    sim.selectStoryAct(act);
    persistCatalogAndStory();
    setUpgradesOpen(false);
  };

  const handleDismissActBanner = () => {
    const sim = simRef.current;
    if (!sim) return;
    sim.dismissActBanner();
    persistCatalogAndStory();
  };

  const handleGenerateLevel = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const nextSeed = ((saveRef.current.levelSeed * 1103515245 + 12345) >>> 16) % 9999 + 1;
    eng.rebuildLevel(nextSeed, true);
    persist({ ...saveRef.current, levelSeed: nextSeed });
  };

  const handleReturnTitle = () => {
    setSanctumOpen(false);
    setCodexOpen(false);
    setUpgradesOpen(false);
    bankIfMidMatch();
    engineRef.current?.triggerRematchReset(false);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0c0d10]">
      {/* Isolated WebGL Canvas Container (never unmounts on HUD state updates) */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* Title Screen */}
      {snap && snap.phase === 'title' && !sanctumOpen && !codexOpen && (
        <TitleOverlay
          playerTeam={save.playerTeam}
          bestScore={save.bestScore}
          highestRift={save.highestRift}
          onStart={() => engineRef.current?.startGame()}
          onOpenSanctum={() => setSanctumOpen(true)}
          onOpenCodex={() => setCodexOpen(true)}
          onSwitchTeam={handleSelectTeam}
          saveWarning={saveWarning}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Active Gameplay HUD */}
      {snap && snap.phase === 'playing' && (
        <PlayingHud
          snap={snap}
          keyBindings={save.keyBindings}
          callouts={callouts}
          lootLabels={lootLabels}
          muted={muted}
          showMobileControls={showMobileControls}
          onToggleMobileControls={() => {
            mobileControlsManualRef.current = true;
            setShowMobileControls((v) => !v);
          }}
          onToggleMute={() => {
            const m = engineRef.current?.audio.toggleMute() ?? false;
            setMuted(m);
          }}
          onPause={() => {
            simRef.current?.togglePause();
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onReset={restartMatch}
          onToggleLowGore={handleToggleLowGore}
          onOpenSanctum={() => {
            setCodexOpen(false);
            setUpgradesOpen(false);
            setSanctumOpen(true);
          }}
          onOpenCodex={() => {
            setSanctumOpen(false);
            setUpgradesOpen(false);
            setCodexOpen(true);
          }}
          onOpenUpgrades={(tab) => {
            setSanctumOpen(false);
            setCodexOpen(false);
            setArmoryTab(tab ?? 'upgrades');
            setUpgradesOpen(true);
          }}
          onDismissActBanner={handleDismissActBanner}
          onGenerateLevel={handleGenerateLevel}
          onFormation={(f: FormationShape) => {
            simRef.current?.setFormation(f);
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onStance={(s: CombatStance) => {
            simRef.current?.setStance(s);
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onCastSkill={(name) => engineRef.current?.triggerSkill(name)}
          onRecallToPub={() => engineRef.current?.triggerRecallToPub()}
          onOpenOrders={() => setOrdersOpen(true)}
          onVirtualMove={(x, z, brace) => engineRef.current?.setVirtualInput(x, z, brace)}
          onRightStick={(x, y, held, released) => engineRef.current?.setRightStickInput(x, y, held, released)}
        />
      )}

      {/* Pause / Victory / Defeat Modal */}
      {snap && (snap.phase === 'paused' || snap.phase === 'victory' || snap.phase === 'defeat') && !sanctumOpen && !codexOpen && (
        <StatusModal
          snap={snap}
          onResume={() => {
            simRef.current?.togglePause();
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onRestart={restartMatch}
          onReturnTitle={handleReturnTitle}
          onOpenSettings={() => setSettingsOpen(true)}
          onNextRift={handleNextRift}
        />
      )}

      {/* Sanctum & Loadout Drawer */}
      {sanctumOpen && snap && simRef.current && (
        <SanctumDrawer
          save={save}
          snap={snap}
          ledger={simRef.current.ledger}
          onClose={() => setSanctumOpen(false)}
          onSelectClass={handleSelectClass}
          onSelectSquad={handleSelectSquad}
          onSelectTeam={handleSelectTeam}
          onToggleAspect={handleToggleAspect}
          onEquipLoot={handleEquipLoot}
          onCommitCheckpoint={handleCommitCheckpoint}
        />
      )}

      {/* Codex & Live Verification Harnesses Drawer */}
      {codexOpen && <CodexDrawer onClose={() => setCodexOpen(false)} />}

      {/* Radial squad orders */}
      {ordersOpen && snap && snap.phase === 'playing' && (
        <RadialOrdersMenu
          activeFormation={snap.activeFormation}
          activeStance={snap.activeStance}
          keyBindings={save.keyBindings}
          onFormation={(f) => {
            simRef.current?.setFormation(f);
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onStance={(s) => {
            simRef.current?.setStance(s);
            if (simRef.current) setSnap(simRef.current.getHudSnapshot());
          }}
          onRecall={() => engineRef.current?.triggerRecallToPub()}
          onClose={closeOrders}
        />
      )}

      {/* First-match tutorial */}
      {snap && snap.phase === 'playing' && !settingsOpen && (
        <TutorialHint step={tutorialStep} touch={showMobileControls} keyBindings={save.keyBindings} onSkip={handleSkipTutorial} />
      )}

      {notice && (
        <div role="status" className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 hud-plate rounded px-4 py-2 text-sm text-amber-200">
          {notice}
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          volume={save.volume ?? 1}
          graphicsQuality={save.graphicsQuality ?? defaultGraphicsQuality()}
          keyBindings={save.keyBindings}
          onVolume={handleVolume}
          onGraphicsQuality={handleGraphicsQuality}
          onKeyBindings={handleKeyBindings}
          onCaptureChange={onKeyCaptureChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Armory, 50-Item Upgrades/Weapons/Bonuses & 5-Act Storyline Modal */}
      {upgradesOpen && snap && (
        <UpgradesModal
          snap={snap}
          initialTab={armoryTab}
          onClose={() => setUpgradesOpen(false)}
          onBuyCatalogUpgrade={handleBuyCatalogUpgrade}
          onBuyOrEquipWeapon={handleBuyOrEquipWeapon}
          onBuyBonus={handleBuyBonus}
          onSelectStoryAct={handleSelectStoryAct}
        />
      )}
    </div>
  );
}
