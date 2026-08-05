export default class Engine {
    constructor(canvas = null) {
        this.canvas = canvas;
        this.context = this.canvas?.getContext('2d') ?? null;
        this.gameData = null;
        this.isRunning = false;
        this.lastFrameTime = 0;
        this.input = {
            up: false,
            down: false,
            left: false,
            right: false
        };
        this.playerPosition = { x: 0, y: 0 };
        this.hasWon = false;
        this.statusMessage = 'Loading game data...';
        this.boundHandleKeyDown = this.handleKeyDown.bind(this);
        this.boundHandleKeyUp = this.handleKeyUp.bind(this);
        this.bindInput();
        console.log('Engine initialized');
    }

    bindInput() {
        window.addEventListener('keydown', this.boundHandleKeyDown);
        window.addEventListener('keyup', this.boundHandleKeyUp);
    }

    handleKeyDown(event) {
        const key = event.key.toLowerCase();
        if (key === 'arrowup' || key === 'w') {
            this.input.up = true;
        }
        if (key === 'arrowdown' || key === 's') {
            this.input.down = true;
        }
        if (key === 'arrowleft' || key === 'a') {
            this.input.left = true;
        }
        if (key === 'arrowright' || key === 'd') {
            this.input.right = true;
        }

        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
            event.preventDefault();
        }
    }

    handleKeyUp(event) {
        const key = event.key.toLowerCase();
        if (key === 'arrowup' || key === 'w') {
            this.input.up = false;
        }
        if (key === 'arrowdown' || key === 's') {
            this.input.down = false;
        }
        if (key === 'arrowleft' || key === 'a') {
            this.input.left = false;
        }
        if (key === 'arrowright' || key === 'd') {
            this.input.right = false;
        }
    }

    setCanvas(canvas) {
        this.canvas = canvas;
        this.context = this.canvas?.getContext('2d') ?? null;
        this.syncCanvasSize();
        if (this.gameData) {
            this.render();
        }
    }

    loadGameData(data) {
        this.stop();
        this.gameData = this.normalizeGameData(data);
        this.resetRuntimeState();
        this.syncCanvasSize();
        this.render();
        console.log('Game data loaded:', this.gameData);
    }

    normalizeGameData(data) {
        const fallback = {
            meta: {
                name: 'Starter Level',
                description: 'A simple level placeholder.',
                source: 'sample'
            },
            viewport: {
                width: 720,
                height: 420
            },
            player: {
                x: 64,
                y: 64,
                size: 24,
                speed: 220,
                color: '#2563eb'
            },
            goal: {
                x: 620,
                y: 320,
                width: 36,
                height: 36,
                color: '#f59e0b'
            },
            obstacles: [],
            palette: {
                background: '#eef4ff',
                border: '#cbd5e1',
                text: '#0f172a',
                wall: '#475569'
            }
        };

        if (!data || typeof data !== 'object') {
            return fallback;
        }

        const viewport = data.viewport || {};
        const player = data.player || {};
        const goal = data.goal || {};
        const obstacles = Array.isArray(data.obstacles) ? data.obstacles : [];
        const palette = data.palette || {};

        const width = Number(viewport.width ?? data.width ?? fallback.viewport.width) || fallback.viewport.width;
        const height = Number(viewport.height ?? data.height ?? fallback.viewport.height) || fallback.viewport.height;

        return {
            ...fallback,
            ...data,
            meta: {
                ...fallback.meta,
                ...(data.meta || {})
            },
            viewport: {
                width,
                height
            },
            player: {
                ...fallback.player,
                ...player,
                x: Number(player.x ?? fallback.player.x),
                y: Number(player.y ?? fallback.player.y),
                size: Number(player.size ?? fallback.player.size),
                speed: Number(player.speed ?? fallback.player.speed)
            },
            goal: {
                ...fallback.goal,
                ...goal,
                x: Number(goal.x ?? fallback.goal.x),
                y: Number(goal.y ?? fallback.goal.y),
                width: Number(goal.width ?? fallback.goal.width),
                height: Number(goal.height ?? fallback.goal.height)
            },
            obstacles: obstacles.map((obstacle) => ({
                x: Number(obstacle.x ?? 0),
                y: Number(obstacle.y ?? 0),
                width: Number(obstacle.width ?? 24),
                height: Number(obstacle.height ?? 24),
                color: obstacle.color ?? palette.wall ?? fallback.palette.wall
            })),
            palette: {
                ...fallback.palette,
                ...palette
            }
        };
    }

    resetRuntimeState() {
        const player = this.gameData.player;
        this.playerPosition = { x: player.x, y: player.y };
        this.hasWon = false;
        this.statusMessage = `Use arrow keys or WASD to reach the goal.`;
        this.lastFrameTime = performance.now();
    }

    start() {
        if (!this.gameData) {
            console.warn('Engine start prevented: no game data loaded.');
            return;
        }

        if (this.isRunning) {
            console.log('Engine already running.');
            return;
        }

        this.isRunning = true;
        this.lastFrameTime = performance.now();
        this._runLoop();

        console.log('Engine started');
    }

    stop() {
        this.isRunning = false;
    }

    _runLoop() {
        if (!this.isRunning) {
            return;
        }

        requestAnimationFrame((timestamp) => {
            const deltaTime = timestamp - this.lastFrameTime;
            this.lastFrameTime = timestamp;
            this.update(deltaTime);
            this._runLoop();
        });
    }

    update(deltaTime) {
        if (!this.gameData) {
            return;
        }

        this.movePlayer(deltaTime);
        this.render();
    }

    movePlayer(deltaTime) {
        const player = this.gameData.player;
        const moveDistance = player.speed * (deltaTime / 1000);
        let dx = 0;
        let dy = 0;

        if (this.input.left) {
            dx -= 1;
        }
        if (this.input.right) {
            dx += 1;
        }
        if (this.input.up) {
            dy -= 1;
        }
        if (this.input.down) {
            dy += 1;
        }

        if (dx !== 0 || dy !== 0) {
            const magnitude = Math.hypot(dx, dy) || 1;
            const nextX = this.playerPosition.x + (dx / magnitude) * moveDistance;
            const nextY = this.playerPosition.y + (dy / magnitude) * moveDistance;

            if (!this.isColliding(nextX, nextY, player.size)) {
                this.playerPosition = {
                    x: nextX,
                    y: nextY
                };
            }
        }

        if (this.isInsideGoal(this.playerPosition.x, this.playerPosition.y, player.size)) {
            this.hasWon = true;
            this.statusMessage = 'You reached the goal!';
        }
    }

    isColliding(x, y, size) {
        const viewport = this.gameData.viewport;
        const left = Math.min(Math.max(x, 0), viewport.width - size);
        const top = Math.min(Math.max(y, 0), viewport.height - size);
        const right = left + size;
        const bottom = top + size;

        const walls = this.gameData.obstacles;
        for (const obstacle of walls) {
            if (right > obstacle.x && left < obstacle.x + obstacle.width && bottom > obstacle.y && top < obstacle.y + obstacle.height) {
                return true;
            }
        }

        return false;
    }

    isInsideGoal(x, y, size) {
        const goal = this.gameData.goal;
        const playerCenterX = x + size / 2;
        const playerCenterY = y + size / 2;
        const goalLeft = goal.x;
        const goalRight = goal.x + goal.width;
        const goalTop = goal.y;
        const goalBottom = goal.y + goal.height;

        return playerCenterX >= goalLeft && playerCenterX <= goalRight && playerCenterY >= goalTop && playerCenterY <= goalBottom;
    }

    syncCanvasSize() {
        if (!this.canvas) {
            return;
        }

        if (this.gameData) {
            this.canvas.width = this.gameData.viewport.width;
            this.canvas.height = this.gameData.viewport.height;
        }

        this.context = this.canvas.getContext('2d');
    }

    render() {
        if (!this.canvas || !this.context || !this.gameData) {
            return;
        }

        const { viewport, player, goal, palette } = this.gameData;
        this.context.clearRect(0, 0, viewport.width, viewport.height);
        this.context.fillStyle = palette.background;
        this.context.fillRect(0, 0, viewport.width, viewport.height);

        this.context.strokeStyle = palette.border;
        this.context.strokeRect(0.5, 0.5, viewport.width - 1, viewport.height - 1);

        this.context.font = '16px Arial';
        this.context.fillStyle = palette.text;
        this.context.fillText(this.gameData.meta.name, 20, 28);
        this.context.font = '12px Arial';
        this.context.fillText(this.gameData.meta.description, 20, 48);

        this.context.fillStyle = palette.wall;
        this.gameData.obstacles.forEach((obstacle) => {
            this.context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
        });

        this.context.fillStyle = goal.color;
        this.context.fillRect(goal.x, goal.y, goal.width, goal.height);

        this.context.fillStyle = player.color;
        this.context.fillRect(this.playerPosition.x, this.playerPosition.y, player.size, player.size);

        if (this.hasWon) {
            this.context.fillStyle = 'rgba(15, 23, 42, 0.72)';
            this.context.fillRect(0, 0, viewport.width, viewport.height);
            this.context.fillStyle = '#f8fafc';
            this.context.font = 'bold 24px Arial';
            this.context.fillText('Goal reached!', viewport.width / 2 - 70, viewport.height / 2 - 10);
            this.context.font = '14px Arial';
            this.context.fillText('Press the sample button to play again.', viewport.width / 2 - 95, viewport.height / 2 + 16);
        } else {
            this.context.fillStyle = palette.text;
            this.context.font = '12px Arial';
            this.context.fillText(this.statusMessage, 20, viewport.height - 24);
        }
    }
}
