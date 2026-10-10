const MOVEMENT_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd']);

function isEditableTarget(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export default class KeyboardTopDownController {
  constructor(target = window) {
    this.target = target;
    this.input = { up: false, down: false, left: false, right: false };
    this.boundKeyDown = (event) => this.handleKey(event, true);
    this.boundKeyUp = (event) => this.handleKey(event, false);
    this.boundBlur = () => this.reset();
    this.target.addEventListener('keydown', this.boundKeyDown);
    this.target.addEventListener('keyup', this.boundKeyUp);
    this.target.addEventListener('blur', this.boundBlur);
  }

  handleKey(event, isPressed) {
    if (isPressed && isEditableTarget(event.target)) return;
    const key = event.key.toLowerCase();
    const directionByKey = {
      arrowup: 'up',
      w: 'up',
      arrowdown: 'down',
      s: 'down',
      arrowleft: 'left',
      a: 'left',
      arrowright: 'right',
      d: 'right'
    };
    if (!MOVEMENT_KEYS.has(key)) return;
    this.input[directionByKey[key]] = isPressed;
    if (key.startsWith('arrow')) event.preventDefault();
  }

  getDirection() {
    let x = Number(this.input.right) - Number(this.input.left);
    let y = Number(this.input.down) - Number(this.input.up);
    const magnitude = Math.hypot(x, y);
    if (magnitude > 0) {
      x /= magnitude;
      y /= magnitude;
    }
    return { x, y };
  }

  reset() {
    this.input = { up: false, down: false, left: false, right: false };
  }

  destroy() {
    this.target.removeEventListener('keydown', this.boundKeyDown);
    this.target.removeEventListener('keyup', this.boundKeyUp);
    this.target.removeEventListener('blur', this.boundBlur);
    this.reset();
  }
}