import {
  DEFAULT_KEY_BINDINGS,
  normalizeKeyBindings,
  normalizeKeyName
} from '../../shared/keyBindings.js';
import { getGamepadActions, readGamepadActions } from '../../shared/gamepadInput.js';

function isEditableTarget(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export default class KeyboardTopDownController {
  constructor(target = window) {
    this.target = target;
    this.input = { up: false, down: false, left: false, right: false };
    this.gamepadActions = readGamepadActions([]);
    this.touchInput = null;
    this.touchActions = readGamepadActions([]);
    this.facing = 'right';
    this.bindings = { ...DEFAULT_KEY_BINDINGS };
    this.boundKeyDown = (event) => this.handleKey(event, true);
    this.boundKeyUp = (event) => this.handleKey(event, false);
    this.boundBlur = () => this.reset();
    this.target.addEventListener('keydown', this.boundKeyDown);
    this.target.addEventListener('keyup', this.boundKeyUp);
    this.target.addEventListener('blur', this.boundBlur);
  }

  handleKey(event, isPressed) {
    if (isPressed && isEditableTarget(event.target)) return;
    const key = normalizeKeyName(event.key);
    const direction = ['up', 'down', 'left', 'right']
      .find((action) => this.bindings[action] === key);
    if (!direction) return;
    this.input[direction] = isPressed;
    event.preventDefault();
  }

  setKeyBinding(action, key) {
    try {
      this.bindings = normalizeKeyBindings({ ...this.bindings, [action]: key });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  setKeyBindings(bindings) {
    this.bindings = normalizeKeyBindings(bindings);
  }

  update(position, player, viewport, deltaTime, isColliding) {
    const direction = this.getDirection();
    if (direction.x !== 0) this.facing = direction.x < 0 ? 'left' : 'right';
    const distance = player.speed * (deltaTime / 1000);
    const nextX = Math.min(Math.max(0, position.x + direction.x * distance), viewport.width - player.size);
    if (!isColliding(nextX, position.y, player.size)) position.x = nextX;
    const nextY = Math.min(Math.max(0, position.y + direction.y * distance), viewport.height - player.size);
    if (!isColliding(position.x, nextY, player.size)) position.y = nextY;
    return position;
  }

  getDirection() {
    this.gamepadActions = getGamepadActions(this.target);
    this.touchActions = this.touchInput?.getActions?.() || this.touchActions;
    let x = Number(this.input.right || this.gamepadActions.right || this.touchActions.right)
      - Number(this.input.left || this.gamepadActions.left || this.touchActions.left);
    let y = Number(this.input.down || this.gamepadActions.down || this.touchActions.down)
      - Number(this.input.up || this.gamepadActions.up || this.touchActions.up);
    const magnitude = Math.hypot(x, y);
    if (magnitude > 0) {
      x /= magnitude;
      y /= magnitude;
    }
    return { x, y };
  }

  isActionDown(action) {
    this.touchActions = this.touchInput?.getActions?.() || this.touchActions;
    return Boolean(this.input[action] || this.gamepadActions?.[action] || this.touchActions?.[action]);
  }

  setTouchInput(touchInput) {
    this.touchInput = touchInput;
  }

  reset() {
    this.clearInput();
  }

  clearInput() {
    this.input = { up: false, down: false, left: false, right: false };
    this.gamepadActions = readGamepadActions([]);
    this.touchActions = readGamepadActions([]);
  }

  destroy() {
    this.target.removeEventListener('keydown', this.boundKeyDown);
    this.target.removeEventListener('keyup', this.boundKeyUp);
    this.target.removeEventListener('blur', this.boundBlur);
    this.reset();
  }
}