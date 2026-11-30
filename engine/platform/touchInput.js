const ACTIONS = [
    'up', 'down', 'left', 'right', 'jump', 'fire', 'melee', 'interact',
    'dash', 'grapple', 'switchWeapon', 'charge'
];

function emptyActions() {
    return Object.fromEntries(ACTIONS.map((action) => [action, false]));
}

export default class TouchInput {
    constructor(root) {
        this.root = root;
        this.actions = emptyActions();
        this.joystick = root?.querySelector('[data-touch-joystick]');
        this.stick = root?.querySelector('[data-touch-stick]');
        this.pointerId = null;
        this.boundMove = (event) => this.moveJoystick(event);
        this.boundEnd = (event) => this.endJoystick(event);
        this.boundBlur = () => this.reset();
        this.joystick?.addEventListener('pointerdown', (event) => this.startJoystick(event));
        this.joystick?.addEventListener('pointermove', this.boundMove);
        this.joystick?.addEventListener('pointerup', this.boundEnd);
        this.joystick?.addEventListener('pointercancel', this.boundEnd);
        this.joystick?.addEventListener('lostpointercapture', this.boundEnd);
        root?.querySelectorAll('[data-touch-action]').forEach((button) => {
            const action = button.dataset.touchAction;
            if (!Object.hasOwn(this.actions, action)) return;
            const press = (event) => {
                event.preventDefault();
                button.setPointerCapture?.(event.pointerId);
                this.actions[action] = true;
            };
            const release = (event) => {
                event.preventDefault();
                this.actions[action] = false;
            };
            button.addEventListener('pointerdown', press);
            button.addEventListener('pointerup', release);
            button.addEventListener('pointercancel', release);
            button.addEventListener('lostpointercapture', release);
        });
        window.addEventListener('blur', this.boundBlur);
    }

    startJoystick(event) {
        event.preventDefault();
        this.pointerId = event.pointerId;
        this.joystick?.setPointerCapture?.(event.pointerId);
        this.moveJoystick(event);
    }

    moveJoystick(event) {
        if (this.pointerId !== event.pointerId || !this.joystick) return;
        const bounds = this.joystick.getBoundingClientRect();
        const radius = Math.max(1, Math.min(bounds.width, bounds.height) / 2);
        const x = event.clientX - (bounds.left + bounds.width / 2);
        const y = event.clientY - (bounds.top + bounds.height / 2);
        const distance = Math.min(radius, Math.hypot(x, y));
        const angle = Math.atan2(y, x);
        const normalizedX = Math.cos(angle) * distance / radius;
        const normalizedY = Math.sin(angle) * distance / radius;
        const deadZone = 0.2;
        const activeX = Math.abs(normalizedX) > deadZone ? normalizedX : 0;
        const activeY = Math.abs(normalizedY) > deadZone ? normalizedY : 0;
        this.actions.left = activeX < 0;
        this.actions.right = activeX > 0;
        this.actions.up = activeY < 0;
        this.actions.down = activeY > 0;
        if (this.stick) this.stick.style.transform = `translate(${normalizedX * 34}px, ${normalizedY * 34}px)`;
    }

    endJoystick(event) {
        if (this.pointerId !== event.pointerId) return;
        this.pointerId = null;
        this.actions.left = false;
        this.actions.right = false;
        this.actions.up = false;
        this.actions.down = false;
        if (this.stick) this.stick.style.transform = '';
    }

    getActions() {
        return { ...this.actions };
    }

    reset() {
        this.pointerId = null;
        this.actions = emptyActions();
        if (this.stick) this.stick.style.transform = '';
    }

    destroy() {
        window.removeEventListener('blur', this.boundBlur);
        this.reset();
    }
}
