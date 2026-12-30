// Rebindable keyboard controls. The engine keeps checking the default key
// codes; a pressed key is translated to the default code of the action it is
// bound to, so a custom layout needs no changes elsewhere.

export interface KeyAction {
  id: string;
  label: string;
  defaultCode: string;
}

export const KEY_ACTIONS: readonly KeyAction[] = [
  { id: 'moveUp', label: 'Move up', defaultCode: 'KeyW' },
  { id: 'moveLeft', label: 'Move left', defaultCode: 'KeyA' },
  { id: 'moveDown', label: 'Move down', defaultCode: 'KeyS' },
  { id: 'moveRight', label: 'Move right', defaultCode: 'KeyD' },
  { id: 'cleave', label: 'Cleave', defaultCode: 'KeyQ' },
  { id: 'slam', label: 'Breach Slam', defaultCode: 'KeyE' },
  { id: 'rally', label: 'Rally', defaultCode: 'KeyR' },
  { id: 'volley', label: 'Volley', defaultCode: 'KeyF' },
  { id: 'dodge', label: 'Dodge', defaultCode: 'Space' },
  { id: 'brace', label: 'Brace (hold)', defaultCode: 'ShiftLeft' },
  { id: 'shieldWall', label: 'Formation: Shield Wall', defaultCode: 'Digit1' },
  { id: 'wedge', label: 'Formation: Wedge', defaultCode: 'Digit2' },
  { id: 'crescent', label: 'Formation: Crescent', defaultCode: 'Digit3' },
  { id: 'ring', label: 'Formation: Ring', defaultCode: 'Digit4' },
  { id: 'advance', label: 'Stance: Advance', defaultCode: 'KeyZ' },
  { id: 'braced', label: 'Stance: Braced', defaultCode: 'KeyX' },
  { id: 'charging', label: 'Stance: Charging', defaultCode: 'KeyV' },
  { id: 'rallyStance', label: 'Stance: Rally', defaultCode: 'KeyB' },
  { id: 'recall', label: 'Recall wounded', defaultCode: 'KeyH' },
  { id: 'orders', label: 'Orders menu', defaultCode: 'KeyG' },
  { id: 'sanctum', label: 'Open Sanctum', defaultCode: 'KeyI' },
  { id: 'upgrades', label: 'Open Armory', defaultCode: 'KeyU' },
  { id: 'codex', label: 'Open Codex', defaultCode: 'KeyC' },
  { id: 'mute', label: 'Mute sound', defaultCode: 'KeyM' },
  { id: 'pause', label: 'Pause', defaultCode: 'KeyP' },
];

/** Action id -> chosen key code. Missing actions use their default. */
export type KeyBindings = Record<string, string>;

const UNBOUND = '__unbound';

export function boundCode(bindings: KeyBindings | undefined, action: KeyAction): string {
  return bindings?.[action.id] ?? action.defaultCode;
}

/** Physical key code -> the default code the engine checks for. */
export function buildKeyTranslation(bindings: KeyBindings | undefined): Map<string, string> {
  const map = new Map<string, string>();
  const bound = new Set<string>();
  for (const a of KEY_ACTIONS) {
    const code = boundCode(bindings, a);
    map.set(code, a.defaultCode);
    bound.add(code);
  }
  // A default key that was moved to another action, and isn't anyone's key now, does nothing.
  for (const a of KEY_ACTIONS) {
    if (!bound.has(a.defaultCode)) map.set(a.defaultCode, UNBOUND);
  }
  return map;
}

export function translateKey(map: Map<string, string>, code: string): string {
  return map.get(code) ?? code;
}

/** Binds `code` to `actionId`; an action that already used `code` takes the old key. */
export function rebind(bindings: KeyBindings | undefined, actionId: string, code: string): KeyBindings {
  const next: KeyBindings = { ...(bindings ?? {}) };
  const target = KEY_ACTIONS.find((a) => a.id === actionId);
  if (!target) return next;
  const previous = boundCode(next, target);
  for (const a of KEY_ACTIONS) {
    if (a.id !== actionId && boundCode(next, a) === code) next[a.id] = previous;
  }
  next[actionId] = code;
  return next;
}

/** Short label for a key code, e.g. KeyQ -> Q, Digit1 -> 1, ShiftLeft -> Shift. */
export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Shift')) return 'Shift';
  if (code.startsWith('Arrow')) return code.slice(5) + ' arrow';
  return code;
}

/** The key to show for an action the HUD labels by its default key, e.g. 'Q', '1', 'Space'. */
export function displayKey(bindings: KeyBindings | undefined, defaultLabel: string): string {
  const action = KEY_ACTIONS.find((a) => keyLabel(a.defaultCode) === defaultLabel);
  return action ? keyLabel(boundCode(bindings, action)) : defaultLabel;
}
