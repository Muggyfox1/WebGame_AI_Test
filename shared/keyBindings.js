export const DEFAULT_KEY_BINDINGS = Object.freeze({
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  jump: 'space',
  fire: 'x',
  fireAlternate: 'j',
  interact: 'e',
  dash: 'shift',
  grapple: 'g',
  switchWeapon: 'c',
  melee: 'z',
  charge: 'v'
});

export function normalizeKeyName(key) {
  const normalized = String(key);
  return normalized === ' ' || normalized.toLowerCase() === 'spacebar'
    ? 'space'
    : normalized.trim().toLowerCase();
}

export function normalizeKeyBindings(bindings = {}) {
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) {
    throw new Error('Key bindings must be an object.');
  }
  const normalized = { ...DEFAULT_KEY_BINDINGS };
  Object.entries(bindings).forEach(([action, key]) => {
    if (!Object.hasOwn(DEFAULT_KEY_BINDINGS, action)) throw new Error(`Unknown key binding action "${action}".`);
    if (typeof key !== 'string') throw new Error(`Key binding for "${action}" must be a string.`);
    const keyName = normalizeKeyName(key);
    if (!keyName) throw new Error(`Key binding for "${action}" must not be empty.`);
    normalized[action] = keyName;
  });
  const actionsByKey = new Map();
  Object.entries(normalized).forEach(([action, key]) => {
    const conflict = actionsByKey.get(key);
    if (conflict) throw new Error(`Key "${key}" is already assigned to "${conflict}".`);
    actionsByKey.set(key, action);
  });
  return normalized;
}
