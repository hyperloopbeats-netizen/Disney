import { displayKey, KeyBindings } from '../game/core/keyBindings';
import { FormationShape, GameHudSnapshot } from '../game/core/types';

// First-match tutorial: three short steps, each cleared by doing it.
export type TutorialStep = 0 | 1 | 2 | 3; // 3 = finished

interface TutorialHintProps {
  step: TutorialStep;
  touch: boolean;
  keyBindings?: KeyBindings;
  onSkip: () => void;
}

/** Works out the next step from what the player has done so far. */
export function nextTutorialStep(step: TutorialStep, snap: GameHudSnapshot, startFormation: FormationShape): TutorialStep {
  if (step === 0 && snap.kills >= 1) return 1;
  if (step === 1) {
    const slam = snap.skills.find((s) => s.key === 'E');
    if (slam && slam.cooldownRemaining > 0) return 2;
  }
  if (step === 2 && snap.activeFormation !== startFormation) return 3;
  return step;
}

export function TutorialHint({ step, touch, keyBindings, onSkip }: TutorialHintProps) {
  if (step >= 3) return null;
  const k = (label: string) => displayKey(keyBindings, label);
  const lines = touch
    ? [
        'Drag the left stick to move. Drag and release the right stick to swing at an enemy.',
        'Tap Breach Slam to knock back a crowd. Dodge Roll gets you out of trouble.',
        'Use the formation buttons on the bar, or the Orders button, to change how your squad lines up.',
      ]
    : [
        `Move with ${k('W')} ${k('A')} ${k('S')} ${k('D')}. Press ${k('Q')} or click to cleave an enemy.`,
        `Press ${k('E')} for Breach Slam to knock back a crowd. ${k('Space')} dodges.`,
        `Press ${k('1')} to ${k('4')} to change your squad's formation, or ${k('G')} for the orders menu.`,
      ];
  return (
    <div className="fixed top-24 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,520px)] pointer-events-auto">
      <div role="status" className="hud-plate rounded-lg px-4 py-3 text-sm text-stone-100 flex items-start gap-3">
        <span className="font-mono-num text-xs text-[#f0c77c] pt-0.5">{step + 1}/3</span>
        <span className="flex-1">{lines[step]}</span>
        <button type="button" onClick={onSkip} className="text-xs text-stone-400 hover:text-stone-200 cursor-pointer">
          Skip
        </button>
      </div>
    </div>
  );
}
