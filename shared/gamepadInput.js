function buttonPressed(button) {
  return Boolean(button && (button.pressed || Number(button.value) >= 0.5));
}

export function readGamepadActions(gamepads) {
  const gamepad = Array.from(gamepads || []).find((candidate) => candidate?.connected !== false);
  const actions = {
    up: false,
    down: false,
    left: false,
    right: false,
    jump: false,
    fire: false,
    melee: false,
    interact: false,
    dash: false,
    grapple: false,
    switchWeapon: false,
    charge: false
  };
  if (!gamepad) return actions;

  const axes = gamepad.axes || [];
  const buttons = gamepad.buttons || [];
  actions.left = Number(axes[0]) < -0.5 || buttonPressed(buttons[14]);
  actions.right = Number(axes[0]) > 0.5 || buttonPressed(buttons[15]);
  actions.up = Number(axes[1]) < -0.5 || buttonPressed(buttons[12]);
  actions.down = Number(axes[1]) > 0.5 || buttonPressed(buttons[13]);
  actions.jump = buttonPressed(buttons[0]);
  actions.melee = buttonPressed(buttons[1]);
  actions.fire = buttonPressed(buttons[2]) || buttonPressed(buttons[7]);
  actions.switchWeapon = buttonPressed(buttons[3]);
  actions.dash = buttonPressed(buttons[4]);
  actions.grapple = buttonPressed(buttons[5]);
  actions.charge = buttonPressed(buttons[6]);
  actions.interact = buttonPressed(buttons[9]);
  return actions;
}

export function getGamepadActions(target = globalThis) {
  const getGamepads = target?.navigator?.getGamepads;
  return typeof getGamepads === 'function'
    ? readGamepadActions(getGamepads.call(target.navigator))
    : readGamepadActions([]);
}
