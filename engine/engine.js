import KeyboardTopDownController from './controllers/keyboardTopDownController.js';
import PlatformerController from './controllers/platformerController.js';
import { normalizeLevelData } from '../shared/levelSchema.js';
import { normalizeProjectData } from '../shared/projectSchema.js';

export default class Engine {
    constructor(canvas = null) {
        this.canvas = canvas;
        this.context = this.canvas?.getContext('2d') ?? null;
        this.projectData = null;
        this.currentSceneId = null;
        this.currentEntryPointId = null;
        this.gameData = null;
        this.controller = new KeyboardTopDownController();
        this.controllerMode = 'topDown';
        this.state = 'ready';
        this.isRunning = false;
        this.lastFrameTime = 0;
        this.frameRequest = null;
        this.playerPosition = { x: 0, y: 0 };
        this.hasWon = false;
        this.statusMessage = 'Loading game data...';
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
        const project = normalizeProjectData(data);
        const scene = project.scenes.find((candidate) => candidate.id === project.startSceneId);
        const entryPoint = scene.entryPoints[0];
        const normalized = this.createSceneRuntimeData(scene, entryPoint);
        this.stop();
        this.projectData = project;
        this.configureController(scene.controller);
        this.currentSceneId = scene.id;
        this.currentEntryPointId = entryPoint.id;
        this.gameData = normalized;
        this.resetRuntimeState();
        this.syncCanvasSize();
        this.render();
    }

    loadScene(sceneId, entryPointId = null) {
        if (!this.projectData) throw new Error('Load a project before changing scenes.');
        const scene = this.projectData.scenes.find((candidate) => candidate.id === sceneId);
        if (!scene) throw new Error(`Scene "${sceneId}" does not exist in this project.`);
        const entryPoint = scene.entryPoints.find((candidate) => candidate.id === entryPointId)
            || (entryPointId === null ? scene.entryPoints[0] : null);
        if (!entryPoint) throw new Error(`Entry point "${entryPointId}" does not exist in scene "${sceneId}".`);

        const normalized = this.createSceneRuntimeData(scene, entryPoint);
        this.stop();
        this.configureController(scene.controller);
        this.currentSceneId = scene.id;
        this.currentEntryPointId = entryPoint.id;
        this.gameData = normalized;
        this.resetRuntimeState();
        this.syncCanvasSize();
        this.render();
    }

    createSceneRuntimeData(scene, entryPoint) {
        const level = normalizeLevelData(scene.level);
        level.player.x = entryPoint.x;
        level.player.y = entryPoint.y;
        return level;
    }

    configureController(config = { type: 'topDown' }) {
        const type = config.type || 'topDown';
        if (type === this.controllerMode) {
            if (type === 'platformer') this.controller.configure(config);
            this.controller.reset();
            return;
        }

        this.controller.destroy();
        this.controller = type === 'platformer'
            ? new PlatformerController(window, config)
            : new KeyboardTopDownController();
        this.controllerMode = type;
    }

    getMovementInstructions() {
        return this.controllerMode === 'platformer'
            ? 'Move with A/D or arrows; jump with W, Up, or Space.'
            : 'Use arrow keys or WASD to reach the goal.';
    }

    resetRuntimeState() {
        this.controller.reset();
        const player = this.gameData.player;
        this.playerPosition = { x: player.x, y: player.y };
        this.hasWon = false;
        this.state = 'ready';
        this.statusMessage = this.getMovementInstructions();
        this.lastFrameTime = performance.now();
    }

    start() {
        if (!this.gameData) {
            console.warn('Engine start prevented: no game data loaded.');
            return;
        }

        if (this.isRunning || this.state === 'complete') return;
        this.isRunning = true;
        this.state = 'running';
        this.statusMessage = this.getMovementInstructions();
        this.lastFrameTime = performance.now();
        this._runLoop();
    }

    stop() {
        this.isRunning = false;
        if (this.frameRequest !== null) {
            cancelAnimationFrame(this.frameRequest);
            this.frameRequest = null;
        }
        if (this.state === 'running') this.state = 'ready';
    }

    pause() {
        if (this.state !== 'running') return;
        this.isRunning = false;
        this.state = 'paused';
        if (this.frameRequest !== null) {
            cancelAnimationFrame(this.frameRequest);
            this.frameRequest = null;
        }
        this.controller.clearInput();
        this.statusMessage = 'Paused.';
        this.render();
    }

    restart() {
        if (!this.gameData) return;
        this.stop();
        this.resetRuntimeState();
        this.render();
        this.start();
    }

    destroy() {
        this.stop();
        this.controller.destroy();
    }

    _runLoop() {
        if (!this.isRunning) {
            return;
        }

        this.frameRequest = requestAnimationFrame((timestamp) => {
            this.frameRequest = null;
            if (!this.isRunning) return;
            const deltaTime = Math.min(timestamp - this.lastFrameTime, 50);
            this.lastFrameTime = timestamp;
            this.update(deltaTime);
            if (this.isRunning) this._runLoop();
        });
    }

    update(deltaTime) {
        if (!this.gameData || this.state !== 'running') {
            return;
        }

        this.movePlayer(deltaTime);
        this.render();
    }

    movePlayer(deltaTime) {
        const player = this.gameData.player;
        const viewport = this.gameData.viewport;
        this.playerPosition = this.controller.update(
            this.playerPosition,
            player,
            viewport,
            deltaTime,
            (x, y, size) => this.isColliding(x, y, size)
        );

        if (this.isInsideGoal(this.playerPosition.x, this.playerPosition.y, player.size)) {
            this.hasWon = true;
            this.isRunning = false;
            this.state = 'complete';
            this.controller.reset();
            this.statusMessage = 'You reached the goal!';
        }
    }

    isColliding(x, y, size) {
        const viewport = this.gameData.viewport;
        const left = x;
        const top = y;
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
            this.context.fillText('Use Restart to play again.', viewport.width / 2 - 85, viewport.height / 2 + 16);
        } else {
            this.context.fillStyle = palette.text;
            this.context.font = '12px Arial';
            this.context.fillText(this.statusMessage, 20, viewport.height - 24);
        }
    }
}
