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

export default class PlatformerController {
  constructor(target = window, config = {}) {
    this.target = target;
    this.configure(config);
    this.bindings = { ...DEFAULT_KEY_BINDINGS };
    this.gamepadActions = readGamepadActions([]);
    this.touchInput = null;
    this.touchActions = readGamepadActions([]);
    this.previousTouchActions = readGamepadActions([]);
    this.input = { left: false, right: false, jump: false, aimUp: false, down: false };
    this.facing = 'right';
    this.attackQueued = false;
    this.chargeHeld = false;
    this.chargeElapsed = 0;
    this.chargedAttackQueued = null;
    this.meleeQueued = false;
    this.meleeHeld = false;
    this.interactQueued = false;
    this.weaponSwitchQueued = false;
    this.weaponSwitchHeld = false;
    this.grappleQueued = false;
    this.grappleHeld = false;
    this.keyboardGrappleHeld = false;
    this.grappleTarget = null;
    this.keyboardChargeHeld = false;
    this.velocityY = 0;
    this.isGrounded = false;
    this.jumpBuffer = 0;
    this.coyoteTimeRemaining = 0;
    this.horizontalVelocity = 0;
    this.wallDirection = 0;
    this.dashQueued = false;
    this.dashRemaining = 0;
    this.dashCooldownRemaining = 0;
    this.dropThroughRemaining = 0;
    this.doubleJumpEnabled = false;
    this.ledgeGrabEnabled = false;
    this.ledgeGrabbed = false;
    this.ledgeHangPosition = null;
    this.ledgeClimbTarget = null;
    this.jumpsUsed = 2;
    this.boundKeyDown = (event) => this.handleKey(event, true);
    this.boundKeyUp = (event) => this.handleKey(event, false);
    this.boundBlur = () => this.clearInput();
    this.target.addEventListener('keydown', this.boundKeyDown);
    this.target.addEventListener('keyup', this.boundKeyUp);
    this.target.addEventListener('blur', this.boundBlur);
  }

  configure(config = {}) {
    this.baseGravity = Number(config.gravity) || 1400;
    this.gravity = this.baseGravity;
    this.jumpSpeed = Number(config.jumpSpeed) || 520;
    this.terminalVelocity = Number(config.terminalVelocity) || 900;
    this.coyoteTime = Number(config.coyoteTime) || 100;
    this.jumpCutMultiplier = Number(config.jumpCutMultiplier ?? 0.5);
    this.groundAcceleration = Math.max(0, Number(config.groundAcceleration) || 0);
    this.airAcceleration = Math.max(0, Number(config.airAcceleration) || 0);
    this.groundDeceleration = Math.max(0, Number(config.groundDeceleration) || 0);
    this.airDeceleration = Math.max(0, Number(config.airDeceleration) || 0);
    this.maxFallSpeedWhileSliding = Math.max(0, Number(config.maxFallSpeedWhileSliding) || 160);
    this.dashSpeed = Math.max(0, Number(config.dashSpeed) || 460);
    this.dashDuration = Math.max(0, Number(config.dashDuration) || 140);
    this.dashCooldown = Math.max(0, Number(config.dashCooldown) || 450);
  }

  handleKey(event, isPressed) {
    if (isPressed && isEditableTarget(event.target)) return;
    const key = normalizeKeyName(event.key);
    const action = Object.keys(this.bindings).find((candidate) => this.bindings[candidate] === key);
    const leftKey = action === 'left';
    const rightKey = action === 'right';
    const aimUpKey = action === 'up';
    const downKey = action === 'down';
    const jumpKey = action === 'jump';
    const attackKey = action === 'fire' || action === 'fireAlternate';
    const interactKey = action === 'interact';
    const dashKey = action === 'dash';
    const grappleKey = action === 'grapple';
    const weaponSwitchKey = action === 'switchWeapon';
    const meleeKey = action === 'melee';
    const chargeKey = action === 'charge';
    if (!leftKey && !rightKey && !aimUpKey && !downKey && !jumpKey && !attackKey
      && !interactKey && !dashKey && !grappleKey && !weaponSwitchKey && !meleeKey && !chargeKey) return;

    if (leftKey) this.input.left = isPressed;
    if (rightKey) this.input.right = isPressed;
    if (aimUpKey) this.input.aimUp = isPressed;
    if (downKey) this.input.down = isPressed;
    if (dashKey && isPressed) this.dashQueued = true;
    if (grappleKey) {
      if (isPressed && !this.keyboardGrappleHeld) this.grappleQueued = true;
      this.keyboardGrappleHeld = isPressed;
      this.grappleHeld = isPressed || this.gamepadActions.grapple;
      if (!this.grappleHeld) this.grappleTarget = null;
    }
    if (jumpKey) {
      if (isPressed && !this.input.jump) this.queueJump();
      if (!isPressed && this.input.jump && !this.gamepadActions.jump && this.velocityY < 0) {
        this.velocityY *= this.jumpCutMultiplier;
      }
      this.input.jump = isPressed;
    }
    if (attackKey && isPressed) this.attackQueued = true;
    if (chargeKey && isPressed && !this.keyboardChargeHeld) {
      this.keyboardChargeHeld = true;
      if (!this.chargeHeld) {
        this.chargeHeld = true;
        this.chargeElapsed = 0;
      }
    } else if (chargeKey && !isPressed && this.keyboardChargeHeld) {
      this.keyboardChargeHeld = false;
      if (!this.gamepadActions.charge && this.chargeHeld) {
        this.chargeHeld = false;
        this.chargedAttackQueued = this.chargeElapsed;
        this.chargeElapsed = 0;
      }
    }
    if (meleeKey && isPressed && !this.meleeHeld) this.meleeQueued = true;
    if (meleeKey) this.meleeHeld = isPressed;
    if (interactKey && isPressed) this.interactQueued = true;
    if (weaponSwitchKey && isPressed && !this.weaponSwitchHeld) this.weaponSwitchQueued = true;
    if (weaponSwitchKey) this.weaponSwitchHeld = isPressed;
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

  queueJump() {
    this.jumpBuffer = 120;
  }

  consumeAttack() {
    const queued = this.attackQueued;
    this.attackQueued = false;
    return queued;
  }

  consumeMelee() {
    const queued = this.meleeQueued;
    this.meleeQueued = false;
    return queued;
  }

  consumeChargedAttack() {
    const charge = this.chargedAttackQueued;
    this.chargedAttackQueued = null;
    return charge;
  }

  consumeInteract() {
    const queued = this.interactQueued;
    this.interactQueued = false;
    return queued;
  }

  consumeWeaponSwitch() {
    const queued = this.weaponSwitchQueued;
    this.weaponSwitchQueued = false;
    return queued;
  }

  isActionDown(action) {
    const inputAction = action === 'up' ? 'aimUp' : action;
    return Boolean(this.input[inputAction] || this.gamepadActions[action] || this.touchActions[action]);
  }

  setTouchInput(touchInput) {
    this.touchInput = touchInput;
  }

  updateGamepadActions() {
    this.previousTouchActions = this.touchActions;
    this.touchActions = this.touchInput?.getActions?.() || this.touchActions;
    const previous = this.gamepadActions;
    const current = getGamepadActions(this.target);
    this.gamepadActions = current;
    const pressed = (action) => (current[action] || this.touchActions[action])
      && !(previous[action] || this.previousTouchActions[action]);
    const released = (action) => !(current[action] || this.touchActions[action])
      && (previous[action] || this.previousTouchActions[action]);

    if (pressed('jump')) this.queueJump();
    if (released('jump') && !this.input.jump && this.velocityY < 0) {
      this.velocityY *= this.jumpCutMultiplier;
    }
    if (pressed('fire')) this.attackQueued = true;
    if (pressed('melee') && !this.meleeHeld) this.meleeQueued = true;
    if (pressed('interact')) this.interactQueued = true;
    if (pressed('switchWeapon') && !this.weaponSwitchHeld) this.weaponSwitchQueued = true;
    if (pressed('dash')) this.dashQueued = true;
    if (pressed('grapple')) this.grappleQueued = true;
    this.grappleHeld = this.keyboardGrappleHeld || current.grapple || this.touchActions.grapple;
    if (!this.grappleHeld) this.grappleTarget = null;
    if (pressed('charge') && !this.chargeHeld) {
      this.chargeHeld = true;
      this.chargeElapsed = 0;
    } else if (released('charge') && !this.keyboardChargeHeld && this.chargeHeld) {
      this.chargeHeld = false;
      this.chargedAttackQueued = this.chargeElapsed;
      this.chargeElapsed = 0;
    }
  }

  update(position, player, viewport, deltaTime, isColliding) {
    this.updateGamepadActions();
    if (this.chargeHeld) this.chargeElapsed += Math.max(0, deltaTime);
    const elapsed = Math.min(Math.max(deltaTime, 0), 50);
    const seconds = elapsed / 1000;
    const horizontalDirection = Number(this.isActionDown('right')) - Number(this.isActionDown('left'));
    if (horizontalDirection !== 0) this.facing = horizontalDirection > 0 ? 'right' : 'left';

    if (this.ledgeGrabbed) {
      const climbTarget = this.ledgeClimbTarget;
      const supportOptions = { verticalDirection: 1, previousY: climbTarget?.y };
      if (horizontalDirection === -this.wallDirection || this.isActionDown('down')) {
        this.ledgeGrabbed = false;
        this.ledgeHangPosition = null;
        this.ledgeClimbTarget = null;
      } else if (this.isActionDown('up') || this.jumpBuffer > 0) {
        if (climbTarget
          && !isColliding(climbTarget.x, climbTarget.y, player.size)
          && isColliding(climbTarget.x, climbTarget.y + 1, player.size, supportOptions)) {
          position.x = climbTarget.x;
          position.y = climbTarget.y;
          this.velocityY = 0;
          this.horizontalVelocity = 0;
          this.isGrounded = true;
          this.jumpsUsed = 0;
          this.jumpBuffer = 0;
          this.ledgeGrabbed = false;
          this.ledgeHangPosition = null;
          this.ledgeClimbTarget = null;
          return position;
        }
        this.ledgeGrabbed = false;
        this.ledgeHangPosition = null;
        this.ledgeClimbTarget = null;
      } else {
        if (this.ledgeHangPosition) {
          position.x = this.ledgeHangPosition.x;
          position.y = this.ledgeHangPosition.y;
        }
        this.velocityY = 0;
        this.horizontalVelocity = 0;
        this.isGrounded = false;
        return position;
      }
    }

    this.dashCooldownRemaining = Math.max(0, this.dashCooldownRemaining - elapsed);
    this.dropThroughRemaining = Math.max(0, this.dropThroughRemaining - elapsed);
    if (this.isActionDown('down') && this.isActionDown('jump') && this.isGrounded) {
      this.dropThroughRemaining = 160;
      this.jumpBuffer = 0;
    }
    if (this.dashQueued) {
      this.dashQueued = false;
      if (this.dashEnabled && this.dashCooldownRemaining === 0) {
        this.dashRemaining = this.dashDuration;
        this.dashCooldownRemaining = this.dashCooldown;
        this.horizontalVelocity = (this.facing === 'left' ? -1 : 1) * this.dashSpeed;
        this.velocityY = 0;
      }
    }

    if (this.dashRemaining > 0) {
      this.dashRemaining = Math.max(0, this.dashRemaining - elapsed);
    } else {
      const accelerating = this.isGrounded ? this.groundAcceleration : this.airAcceleration;
      const decelerating = this.isGrounded ? this.groundDeceleration : this.airDeceleration;
      if (horizontalDirection !== 0 && accelerating > 0) {
        this.horizontalVelocity += horizontalDirection * accelerating * seconds;
      } else if (horizontalDirection === 0 && decelerating > 0) {
        const amount = decelerating * seconds;
        this.horizontalVelocity = Math.abs(this.horizontalVelocity) <= amount
          ? 0
          : this.horizontalVelocity - Math.sign(this.horizontalVelocity) * amount;
      } else if (accelerating === 0) {
        this.horizontalVelocity = horizontalDirection * player.speed;
      }
      this.horizontalVelocity = Math.max(-player.speed, Math.min(player.speed, this.horizontalVelocity));
    }
    const horizontalDistance = (this.dashRemaining > 0
      ? (this.facing === 'left' ? -1 : 1) * this.dashSpeed
      : this.horizontalVelocity) * seconds;
    const horizontalSteps = Math.max(1, Math.ceil(Math.abs(horizontalDistance) / Math.max(2, player.size / 2)));
    const horizontalStep = horizontalDistance / horizontalSteps;
    this.wallDirection = 0;
    for (let step = 0; step < horizontalSteps; step += 1) {
      const nextX = Math.min(Math.max(0, position.x + horizontalStep), viewport.width - player.size);
      if (isColliding(nextX, position.y, player.size)) {
        let steppedOntoSlope = false;
        if (this.isGrounded && isColliding(nextX, position.y, player.size, { slopeOnly: true })) {
          for (let lift = 2; lift <= player.size / 2; lift += 2) {
            const candidateY = position.y - lift;
            if (isColliding(nextX, candidateY, player.size)) continue;
            if (!isColliding(nextX, candidateY + 1, player.size, {
              verticalDirection: 1,
              previousY: candidateY
            })) continue;
            position.x = nextX;
            position.y = candidateY;
            steppedOntoSlope = true;
            break;
          }
        }
        if (steppedOntoSlope) continue;
        this.horizontalVelocity = 0;
        this.dashRemaining = 0;
        const sign = Math.sign(horizontalStep);
        let safeX = position.x;
        let blockedX = nextX;
        for (let refinement = 0; refinement < 12; refinement += 1) {
          const midpoint = (safeX + blockedX) / 2;
          if (isColliding(midpoint, position.y, player.size)) blockedX = midpoint;
          else safeX = midpoint;
        }
        position.x = safeX;
        if (sign !== 0
          && isColliding(position.x + sign * (player.size + 1), position.y, player.size)) this.wallDirection = sign;
        break;
      }
      position.x = nextX;
    }

    this.jumpBuffer = Math.max(0, this.jumpBuffer - elapsed);
    this.coyoteTimeRemaining = this.isGrounded
      ? this.coyoteTime
      : Math.max(0, this.coyoteTimeRemaining - elapsed);
    if (this.jumpBuffer > 0
      && (this.isGrounded || this.coyoteTimeRemaining > 0 || this.wallDirection !== 0
        || (this.doubleJumpEnabled && this.jumpsUsed < 2))) {
      if (this.isGrounded) this.jumpsUsed = 0;
      this.velocityY = -this.jumpSpeed;
      if (!this.isGrounded && this.wallDirection !== 0) {
        this.horizontalVelocity = -this.wallDirection * player.speed;
      }
      this.isGrounded = false;
      this.jumpsUsed += 1;
      this.jumpBuffer = 0;
      this.coyoteTimeRemaining = 0;
    }

    if (this.dashRemaining === 0) {
      this.velocityY = Math.min(this.velocityY + this.gravity * seconds, this.terminalVelocity);
    }
    if (this.grappleHeld && this.grappleTarget) {
      const centerX = position.x + player.size / 2;
      const centerY = position.y + player.size / 2;
      const deltaX = this.grappleTarget.x - centerX;
      const deltaY = this.grappleTarget.y - centerY;
      const distance = Math.hypot(deltaX, deltaY);
      if (distance < 12) {
        this.grappleTarget = null;
      } else {
        const pullSpeed = Math.min(520, Math.max(220, distance * 2));
        this.horizontalVelocity = deltaX / distance * pullSpeed;
        this.velocityY = deltaY / distance * pullSpeed;
      }
    }
    if (this.ledgeGrabEnabled && this.velocityY > 0 && this.wallDirection !== 0
      && horizontalDirection === this.wallDirection) {
      const targetX = position.x + this.wallDirection * (player.size + 1);
      const maxClimbHeight = player.size * 2;
      for (let climbHeight = 0; climbHeight <= maxClimbHeight; climbHeight += 2) {
        const targetY = position.y - climbHeight;
        if (targetY < 0 || targetY + player.size > viewport.height) continue;
        if (isColliding(targetX, targetY, player.size)) continue;
        if (!isColliding(targetX, targetY + 1, player.size, {
          verticalDirection: 1,
          previousY: targetY
        })) continue;
        this.ledgeGrabbed = true;
        this.ledgeHangPosition = { x: position.x, y: position.y };
        this.ledgeClimbTarget = { x: targetX, y: targetY };
        this.velocityY = 0;
        this.horizontalVelocity = 0;
        this.isGrounded = false;
        return position;
      }
    }
    const verticalDistance = this.velocityY * seconds;
    const substepSize = Math.max(2, player.size / 2);
    const substeps = Math.max(1, Math.ceil(Math.abs(verticalDistance) / substepSize));
    const stepDistance = verticalDistance / substeps;
    this.isGrounded = false;

    let previousY = position.y;
    for (let step = 0; step < substeps; step += 1) {
      const nextY = position.y + stepDistance;
      const maxY = viewport.height - player.size;
      if (nextY >= maxY) {
        position.y = maxY;
        this.velocityY = 0;
        this.isGrounded = true;
        break;
      }
      if (nextY < 0) {
        position.y = 0;
        this.velocityY = 0;
        continue;
      }
      if (isColliding(position.x, nextY, player.size, {
        verticalDirection: Math.sign(stepDistance),
        previousY,
        dropThrough: this.dropThroughRemaining > 0
      })) {
        if (stepDistance > 0) this.isGrounded = true;
        let safeY = position.y;
        let blockedY = nextY;
        for (let refinement = 0; refinement < 12; refinement += 1) {
          const midpoint = (safeY + blockedY) / 2;
          if (isColliding(position.x, midpoint, player.size, {
            verticalDirection: Math.sign(stepDistance),
            previousY,
            dropThrough: this.dropThroughRemaining > 0
          })) blockedY = midpoint;
          else safeY = midpoint;
        }
        position.y = safeY;
        if (stepDistance < 0 && !this.isGrounded) {
          this.wallDirection = isColliding(position.x - 1, position.y, player.size) ? -1
            : isColliding(position.x + 1, position.y, player.size) ? 1 : this.wallDirection;
        }
        this.velocityY = 0;
        break;
      }
      previousY = position.y;
      position.y = nextY;
    }

    if (this.isGrounded) this.jumpsUsed = 0;
    if (this.velocityY > 0 && this.wallDirection !== 0
      && (this.wallDirection < 0 ? this.isActionDown('left') : this.isActionDown('right'))) {
      this.velocityY = Math.min(this.velocityY, this.maxFallSpeedWhileSliding);
    }
    return position;
  }

  setDoubleJumpEnabled(enabled) {
    this.doubleJumpEnabled = Boolean(enabled);
  }

  setDashEnabled(enabled) {
    this.dashEnabled = Boolean(enabled);
  }

  setLedgeGrabEnabled(enabled) {
    this.ledgeGrabEnabled = Boolean(enabled);
    if (!this.ledgeGrabEnabled) {
      this.ledgeGrabbed = false;
      this.ledgeHangPosition = null;
      this.ledgeClimbTarget = null;
    }
  }

  reset() {
    this.clearInput();
    this.velocityY = 0;
    this.horizontalVelocity = 0;
    this.isGrounded = false;
    this.jumpBuffer = 0;
    this.coyoteTimeRemaining = 0;
    this.wallDirection = 0;
    this.dashQueued = false;
    this.dashRemaining = 0;
    this.dashCooldownRemaining = 0;
    this.dropThroughRemaining = 0;
    this.ledgeGrabbed = false;
    this.ledgeHangPosition = null;
    this.ledgeClimbTarget = null;
    this.jumpsUsed = 2;
  }

  clearInput() {
    this.input = { left: false, right: false, jump: false, aimUp: false, down: false };
    this.attackQueued = false;
    this.chargeHeld = false;
    this.keyboardChargeHeld = false;
    this.chargeElapsed = 0;
    this.chargedAttackQueued = null;
    this.meleeQueued = false;
    this.meleeHeld = false;
    this.interactQueued = false;
    this.weaponSwitchQueued = false;
    this.grappleQueued = false;
    this.grappleHeld = false;
    this.keyboardGrappleHeld = false;
    this.gamepadActions = readGamepadActions([]);
    this.touchActions = readGamepadActions([]);
    this.previousTouchActions = readGamepadActions([]);
    this.grappleTarget = null;
    this.dashQueued = false;
  }

  destroy() {
    this.target.removeEventListener('keydown', this.boundKeyDown);
    this.target.removeEventListener('keyup', this.boundKeyUp);
    this.target.removeEventListener('blur', this.boundBlur);
    this.reset();
  }
}