function isEditableTarget(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export default class PlatformerController {
  constructor(target = window, config = {}) {
    this.target = target;
    this.configure(config);
    this.input = { left: false, right: false, jump: false, aimUp: false };
    this.facing = 'right';
    this.attackQueued = false;
    this.velocityY = 0;
    this.isGrounded = false;
    this.jumpBuffer = 0;
    this.coyoteTimeRemaining = 0;
    this.doubleJumpEnabled = false;
    this.jumpsUsed = 2;
    this.boundKeyDown = (event) => this.handleKey(event, true);
    this.boundKeyUp = (event) => this.handleKey(event, false);
    this.boundBlur = () => this.clearInput();
    this.target.addEventListener('keydown', this.boundKeyDown);
    this.target.addEventListener('keyup', this.boundKeyUp);
    this.target.addEventListener('blur', this.boundBlur);
  }

  configure(config = {}) {
    this.gravity = Number(config.gravity) || 1400;
    this.jumpSpeed = Number(config.jumpSpeed) || 520;
    this.terminalVelocity = Number(config.terminalVelocity) || 900;
    this.coyoteTime = Number(config.coyoteTime) || 100;
    this.jumpCutMultiplier = Number(config.jumpCutMultiplier ?? 0.5);
  }

  handleKey(event, isPressed) {
    if (isPressed && isEditableTarget(event.target)) return;
    const key = event.key.toLowerCase();
    const leftKey = key === 'arrowleft';
    const rightKey = key === 'arrowright';
    const aimUpKey = key === 'arrowup';
    const jumpKey = key === ' ';
    const attackKey = key === 'x' || key === 'j';
    if (!leftKey && !rightKey && !aimUpKey && !jumpKey && !attackKey) return;

    if (leftKey) this.input.left = isPressed;
    if (rightKey) this.input.right = isPressed;
    if (aimUpKey) this.input.aimUp = isPressed;
    if (jumpKey) {
      if (isPressed && !this.input.jump) this.queueJump();
      if (!isPressed && this.input.jump && this.velocityY < 0) {
        this.velocityY *= this.jumpCutMultiplier;
      }
      this.input.jump = isPressed;
    }
    if (attackKey && isPressed) this.attackQueued = true;
    if (key.startsWith('arrow') || key === ' ') event.preventDefault();
  }

  queueJump() {
    this.jumpBuffer = 120;
  }

  consumeAttack() {
    const queued = this.attackQueued;
    this.attackQueued = false;
    return queued;
  }

  update(position, player, viewport, deltaTime, isColliding) {
    const elapsed = Math.min(Math.max(deltaTime, 0), 50);
    const seconds = elapsed / 1000;
    const horizontalDirection = Number(this.input.right) - Number(this.input.left);
    if (horizontalDirection !== 0) this.facing = horizontalDirection > 0 ? 'right' : 'left';
    const nextX = Math.min(Math.max(0, position.x + horizontalDirection * player.speed * seconds), viewport.width - player.size);
    if (!isColliding(nextX, position.y, player.size)) position.x = nextX;

    this.jumpBuffer = Math.max(0, this.jumpBuffer - elapsed);
    this.coyoteTimeRemaining = this.isGrounded
      ? this.coyoteTime
      : Math.max(0, this.coyoteTimeRemaining - elapsed);
    if (this.jumpBuffer > 0
      && (this.isGrounded || this.coyoteTimeRemaining > 0
        || (this.doubleJumpEnabled && this.jumpsUsed < 2))) {
      if (this.isGrounded) this.jumpsUsed = 0;
      this.velocityY = -this.jumpSpeed;
      this.isGrounded = false;
      this.jumpsUsed += 1;
      this.jumpBuffer = 0;
      this.coyoteTimeRemaining = 0;
    }

    this.velocityY = Math.min(this.velocityY + this.gravity * seconds, this.terminalVelocity);
    const verticalDistance = this.velocityY * seconds;
    const substepSize = Math.max(2, player.size / 2);
    const substeps = Math.max(1, Math.ceil(Math.abs(verticalDistance) / substepSize));
    const stepDistance = verticalDistance / substeps;
    this.isGrounded = false;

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
      if (isColliding(position.x, nextY, player.size)) {
        if (stepDistance > 0) this.isGrounded = true;
        let safeY = position.y;
        let blockedY = nextY;
        for (let refinement = 0; refinement < 12; refinement += 1) {
          const midpoint = (safeY + blockedY) / 2;
          if (isColliding(position.x, midpoint, player.size)) blockedY = midpoint;
          else safeY = midpoint;
        }
        position.y = safeY;
        this.velocityY = 0;
        break;
      }
      position.y = nextY;
    }

    if (this.isGrounded) this.jumpsUsed = 0;
    return position;
  }

  setDoubleJumpEnabled(enabled) {
    this.doubleJumpEnabled = Boolean(enabled);
  }

  reset() {
    this.clearInput();
    this.velocityY = 0;
    this.isGrounded = false;
    this.jumpBuffer = 0;
    this.coyoteTimeRemaining = 0;
    this.jumpsUsed = 2;
  }

  clearInput() {
    this.input = { left: false, right: false, jump: false, aimUp: false };
    this.attackQueued = false;
  }

  destroy() {
    this.target.removeEventListener('keydown', this.boundKeyDown);
    this.target.removeEventListener('keyup', this.boundKeyUp);
    this.target.removeEventListener('blur', this.boundBlur);
    this.reset();
  }
}