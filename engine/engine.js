import KeyboardTopDownController from './controllers/keyboardTopDownController.js';
import PlatformerController from './controllers/platformerController.js';
import { normalizeLevelData } from '../shared/levelSchema.js';
import {
    createRuntimeSaveData,
    normalizeProjectData,
    normalizeRuntimeSaveData
} from '../shared/projectSchema.js';

const SAVE_KEY_PREFIX = 'game-runtime-save:';
const ENEMY_INVULNERABILITY = 800;

function overlaps(first, second) {
    return first.x < second.x + second.width && first.x + first.width > second.x
        && first.y < second.y + second.height && first.y + first.height > second.y;
}

function entityFlag(type, sceneId, entityId) {
    return `${type}:${sceneId}:${entityId}`;
}

export default class Engine {
    constructor(canvas = null) {
        this.canvas = canvas;
        this.context = this.canvas?.getContext('2d') ?? null;
        this.projectData = null;
        this.runtimeSaveData = null;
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
        this.health = 5;
        this.maxHealth = 5;
        this.invulnerabilityTime = 0;
        this.attackCooldown = 0;
        this.enemies = [];
        this.pickups = [];
        this.upgrades = [];
        this.switches = [];
        this.doors = [];
        this.checkpoints = [];
        this.projectiles = [];
        this.enemyProjectiles = [];
        this.elapsedTime = 0;
        this.hasWon = false;
        this.mapVisible = false;
        this.statusMessage = 'Loading game data...';
    }

    syncControllerAbilities() {
        if (this.controllerMode === 'platformer') {
            this.controller.setDoubleJumpEnabled(Boolean(this.runtimeSaveData?.abilities?.doubleJump));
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
        const project = normalizeProjectData(data);
        const scene = project.scenes.find((candidate) => candidate.id === project.startSceneId);
        const entryPoint = scene.entryPoints[0];
        const normalized = this.createSceneRuntimeData(scene, entryPoint);
        this.stop();
        this.projectData = project;
        this.runtimeSaveData = createRuntimeSaveData(project);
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

        this.recordCurrentSceneState();
        const normalized = this.createSceneRuntimeData(scene, entryPoint);
        this.stop();
        this.configureController(scene.controller);
        this.currentSceneId = scene.id;
        this.currentEntryPointId = entryPoint.id;
        this.gameData = normalized;
        this.resetRuntimeState();
        if (!this.runtimeSaveData.visitedScenes.includes(scene.id)) {
            this.runtimeSaveData.visitedScenes.push(scene.id);
        }
        if (this.controllerMode === 'platformer') {
            this.controller.facing = entryPoint.direction === 'left' ? 'left' : 'right';
        }
        this.updateSaveLocation(entryPoint);
        this.syncCanvasSize();
        this.render();
    }

    recordCurrentSceneState() {
        if (!this.runtimeSaveData || !this.currentSceneId || !this.gameData) return;
        const sceneState = this.runtimeSaveData.sceneStates[this.currentSceneId] || { flags: {} };
        this.runtimeSaveData.sceneStates[this.currentSceneId] = {
            ...sceneState,
            entryPointId: this.currentEntryPointId,
            playerPosition: { ...this.playerPosition }
        };
    }

    updateSaveLocation(entryPoint) {
        if (!this.runtimeSaveData) return;
        this.runtimeSaveData.currentSceneId = this.currentSceneId;
        this.runtimeSaveData.entryPointId = entryPoint.id;
        this.runtimeSaveData.playerPosition = { ...this.playerPosition };
    }

    createSaveData() {
        if (!this.projectData || !this.gameData) throw new Error('Load a project before saving progress.');
        this.recordCurrentSceneState();
        const scene = this.projectData.scenes.find((candidate) => candidate.id === this.currentSceneId);
        this.runtimeSaveData.currentSceneId = this.currentSceneId;
        this.runtimeSaveData.entryPointId = this.currentEntryPointId;
        this.runtimeSaveData.playerPosition = { ...this.playerPosition };
        this.runtimeSaveData.health = this.health;
        this.runtimeSaveData.maxHealth = this.maxHealth;
        return normalizeRuntimeSaveData(this.runtimeSaveData, this.projectData);
    }

    saveToStorage(storage = window.localStorage) {
        const saveData = this.createSaveData();
        storage.setItem(`${SAVE_KEY_PREFIX}${this.projectData.id}`, JSON.stringify(saveData));
        this.runtimeSaveData = saveData;
        return saveData;
    }

    loadSaveData(saveData) {
        const normalizedSave = normalizeRuntimeSaveData(saveData, this.projectData);
        const scene = this.projectData.scenes.find((candidate) => candidate.id === normalizedSave.currentSceneId);
        const entryPoint = scene.entryPoints.find((candidate) => candidate.id === normalizedSave.entryPointId);
        this.loadScene(scene.id, entryPoint.id);
        this.playerPosition = { ...normalizedSave.playerPosition };
        this.health = normalizedSave.health;
        this.maxHealth = normalizedSave.maxHealth;
        this.runtimeSaveData = normalizedSave;
        this.syncControllerAbilities();
        this.refreshSceneEntities();
        this.render();
        return normalizedSave;
    }

    loadFromStorage(storage = window.localStorage) {
        if (!this.projectData) throw new Error('Load a project before restoring progress.');
        const raw = storage.getItem(`${SAVE_KEY_PREFIX}${this.projectData.id}`);
        if (!raw) throw new Error('No saved progress was found for this project.');
        return this.loadSaveData(JSON.parse(raw));
    }

    restoreFromStorage(storage = window.localStorage) {
        try {
            this.loadFromStorage(storage);
            return true;
        } catch {
            return false;
        }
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
            ? 'Move Left/Right arrows  |  Jump Space  |  Aim Up arrow  |  Fire X/J'
            : 'Use the arrow keys to reach the goal.';
    }

    toggleMap() {
        this.mapVisible = !this.mapVisible;
        this.render();
        return this.mapVisible;
    }

    getRoomMap() {
        const visited = new Set(this.runtimeSaveData?.visitedScenes ?? []);
        const rooms = this.projectData.scenes
            .filter((scene) => visited.has(scene.id))
            .map((scene) => ({
                id: scene.id,
                name: scene.name,
                isCurrent: scene.id === this.currentSceneId
            }));
        const connections = [];
        this.projectData.scenes.filter((scene) => visited.has(scene.id)).forEach((scene) => {
            const targets = [
                ...(scene.level.entities.doors || []).map((door) => door.targetSceneId),
                ...(scene.transitions || []).map((transition) => transition.action.sceneId)
            ];
            targets.filter((sceneId) => visited.has(sceneId)).forEach((sceneId) => {
                connections.push({ source: scene.id, target: sceneId });
            });
        });
        return { rooms, connections };
    }

    resetRuntimeState() {
        this.controller.reset();
        this.syncControllerAbilities();
        const player = this.gameData.player;
        this.playerPosition = { x: player.x, y: player.y };
        this.maxHealth = player.maxHealth ?? 5;
        this.health = this.maxHealth;
        this.invulnerabilityTime = 0;
        this.attackCooldown = 0;
        this.projectiles = [];
        this.enemyProjectiles = [];
        this.elapsedTime = 0;
        this.refreshSceneEntities();
        this.hasWon = false;
        this.mapVisible = false;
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
        if (!this.isRunning || this.frameRequest !== null) {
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

    updateEnemyProjectiles(seconds) {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.enemyProjectiles = this.enemyProjectiles.filter((projectile) => {
            const distanceX = projectile.velocityX * seconds;
            const distanceY = projectile.velocityY * seconds;
            const distance = Math.hypot(distanceX, distanceY);
            const travelDistance = Math.min(distance, projectile.remainingRange);
            const steps = Math.max(1, Math.ceil(travelDistance / 4));
            const stepDistanceX = distance === 0 ? 0 : distanceX / distance * travelDistance / steps;
            const stepDistanceY = distance === 0 ? 0 : distanceY / distance * travelDistance / steps;
            for (let step = 0; step < steps; step += 1) {
                projectile.x += stepDistanceX;
                projectile.y += stepDistanceY;
                projectile.remainingRange -= Math.hypot(stepDistanceX, stepDistanceY);
                if (this.gameData.obstacles.some((wall) => overlaps(projectile, wall))) return false;
                if (overlaps(projectile, player)) {
                    this.takeDamage(projectile.damage, projectile.x + projectile.width / 2);
                    return false;
                }
                if (projectile.remainingRange <= 0) return false;
            }
            return true;
        });
    }

    update(deltaTime) {
        if (!this.gameData || this.state !== 'running') {
            return;
        }

        this.elapsedTime += deltaTime;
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

        if (this.trySceneTransition()) return;
        if (this.controllerMode === 'platformer') {
            this.updateMetroidvania(deltaTime);
            if (this.tryDoorTransition()) return;
        }

        if (this.isInsideGoal(this.playerPosition.x, this.playerPosition.y, player.size)) {
            this.hasWon = true;
            this.isRunning = false;
            this.state = 'complete';
            this.controller.reset();
            this.statusMessage = 'You reached the goal!';
        }
    }

    trySceneTransition() {
        const scene = this.projectData?.scenes.find((candidate) => candidate.id === this.currentSceneId);
        if (!scene) return false;
        const player = this.gameData.player;
        const playerRect = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: player.size,
            height: player.size
        };
        const transition = (scene.transitions || []).find((candidate) => {
            const trigger = candidate.trigger;
            return playerRect.x < trigger.x + trigger.width
                && playerRect.x + playerRect.width > trigger.x
                && playerRect.y < trigger.y + trigger.height
                && playerRect.y + playerRect.height > trigger.y;
        });
        if (!transition) return false;
        this.transitionTo(transition.action.sceneId, transition.action.entryPointId);
        return true;
    }

    transitionTo(sceneId, entryPointId) {
        const shouldResume = this.isRunning;
        const health = this.health;
        const maxHealth = this.maxHealth;
        this.recordCurrentSceneState();
        this.loadScene(sceneId, entryPointId);
        this.health = health;
        this.maxHealth = maxHealth;
        if (shouldResume) this.start();
        try {
            this.saveToStorage();
        } catch (error) {
            this.statusMessage = `Scene changed; progress not saved: ${error.message}`;
        }
    }

    isColliding(x, y, size) {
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

        if (this.controllerMode === 'platformer' && this.doors.some((door) => !door.open
            && overlaps({ x: left, y: top, width: size, height: size }, door))) return true;
        return false;
    }

    refreshSceneEntities() {
        const entities = this.gameData?.entities ?? {};
        const flags = this.runtimeSaveData?.worldFlags ?? {};
        const abilities = this.runtimeSaveData?.abilities ?? {};
        this.enemies = (entities.enemies || []).map((enemy) => ({
            ...enemy,
            direction: 1,
            hurtTime: 0,
            attackCooldownRemaining: 0,
            defeated: Boolean(flags[entityFlag('enemy', this.currentSceneId, enemy.id)])
        })).filter((enemy) => !enemy.defeated);
        this.pickups = (entities.pickups || []).map((pickup) => ({
            ...pickup,
            collected: Boolean(flags[entityFlag('pickup', this.currentSceneId, pickup.id)])
        })).filter((pickup) => !pickup.collected);
        this.upgrades = (entities.upgrades || []).map((upgrade) => ({
            ...upgrade,
            collected: Boolean(abilities[upgrade.abilityId])
        })).filter((upgrade) => !upgrade.collected);
        this.switches = (entities.switches || []).map((item) => ({
            ...item,
            active: Boolean(flags[entityFlag('switch', this.currentSceneId, item.id)])
        }));
        this.doors = (entities.doors || []).map((door) => ({
            ...door,
            currentHealth: flags[entityFlag('door', this.currentSceneId, door.id)] ? 0 : door.health,
            open: Boolean(flags[entityFlag('door', this.currentSceneId, door.id)])
        }));
        this.checkpoints = (entities.checkpoints || []).map((checkpoint) => ({
            ...checkpoint,
            active: this.runtimeSaveData?.checkpoint?.sceneId === this.currentSceneId
                && this.runtimeSaveData.checkpoint.checkpointId === checkpoint.id
        }));
    }

    updateMetroidvania(deltaTime) {
        const seconds = deltaTime / 1000;
        this.invulnerabilityTime = Math.max(0, this.invulnerabilityTime - deltaTime);
        this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime);

        if (this.controller.consumeAttack() && this.attackCooldown === 0) {
            this.fireProjectile();
            this.attackCooldown = 260;
        }

        this.updateEnemies(seconds);
        this.updateProjectiles(seconds);
        this.updateEnemyProjectiles(seconds);
        this.collectPickups();
        this.collectUpgrades();
        this.activateCheckpoints();
        this.checkEnemyContact();
    }

    activateCheckpoints() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        const checkpoint = this.checkpoints.find((item) => !item.active && overlaps(player, item));
        if (!checkpoint) return false;
        this.checkpoints.forEach((item) => { item.active = item === checkpoint; });
        this.runtimeSaveData.checkpoint = {
            sceneId: this.currentSceneId,
            entryPointId: this.currentEntryPointId,
            checkpointId: checkpoint.id,
            playerPosition: { x: checkpoint.x, y: checkpoint.y }
        };
        this.runtimeSaveData.worldFlags[entityFlag('checkpoint', this.currentSceneId, checkpoint.id)] = true;
        this.statusMessage = `Checkpoint reached: ${checkpoint.name || 'Checkpoint'}.`;
        return true;
    }

    fireProjectile() {
        const size = this.gameData.player.size;
        const direction = this.controller.facing === 'left' ? -1 : 1;
        const aimUp = Boolean(this.controller.input.aimUp);
        const missiles = Boolean(this.runtimeSaveData?.abilities?.missiles);
        const width = aimUp ? (missiles ? 8 : 6) : (missiles ? 18 : 14);
        const height = aimUp ? (missiles ? 18 : 14) : (missiles ? 8 : 6);
        this.projectiles.push({
            x: aimUp
                ? this.playerPosition.x + (size - width) / 2
                : this.playerPosition.x + (direction > 0 ? size : -width),
            y: aimUp
                ? this.playerPosition.y - height
                : this.playerPosition.y + size * 0.42,
            width,
            height,
            velocityX: aimUp ? 0 : direction * (missiles ? 360 : 480),
            velocityY: aimUp ? -(missiles ? 360 : 480) : 0,
            damage: missiles ? 2 : 1,
            abilityId: missiles ? 'missiles' : null,
            lifetime: 1100
        });
        this.statusMessage = aimUp
            ? (missiles ? 'Missile launched upward.' : 'Pulse shot fired upward.')
            : (missiles ? 'Missile launched.' : 'Pulse shot fired.');
    }

    updateEnemies(seconds) {
        this.enemies.forEach((enemy) => {
            if (enemy.hurtTime > 0) enemy.hurtTime = Math.max(0, enemy.hurtTime - seconds * 1000);
            if (enemy.behavior === 'flyer') {
                this.updateFlyingEnemy(enemy, seconds);
                return;
            }
            if (enemy.behavior === 'shooter') {
                this.updateShootingEnemy(enemy, seconds);
                return;
            }
            const patrol = enemy.patrol;
            if (!patrol || seconds === 0) return;
            const speed = enemy.speed ?? 48;
            enemy.x += enemy.direction * speed * seconds;
            if (enemy.x <= patrol.minX) {
                enemy.x = patrol.minX;
                enemy.direction = 1;
            } else if (enemy.x + enemy.width >= patrol.maxX) {
                enemy.x = patrol.maxX - enemy.width;
                enemy.direction = -1;
            }
        });
    }

    updateFlyingEnemy(enemy, seconds) {
        if (seconds === 0) return;
        const playerSize = this.gameData.player.size;
        const deltaX = this.playerPosition.x + playerSize / 2 - (enemy.x + enemy.width / 2);
        const deltaY = this.playerPosition.y + playerSize / 2 - (enemy.y + enemy.height / 2);
        const distance = Math.hypot(deltaX, deltaY);
        if (distance === 0) return;

        const travelDistance = Math.min(distance, (enemy.speed ?? 72) * seconds);
        enemy.x = Math.min(Math.max(0, enemy.x + deltaX / distance * travelDistance),
            this.gameData.viewport.width - enemy.width);
        enemy.y = Math.min(Math.max(0, enemy.y + deltaY / distance * travelDistance),
            this.gameData.viewport.height - enemy.height);
        enemy.direction = deltaX < 0 ? -1 : 1;
    }

    updateShootingEnemy(enemy, seconds) {
        enemy.attackCooldownRemaining = Math.max(0, enemy.attackCooldownRemaining - seconds * 1000);
        const playerSize = this.gameData.player.size;
        const deltaX = this.playerPosition.x + playerSize / 2 - (enemy.x + enemy.width / 2);
        const deltaY = this.playerPosition.y + playerSize / 2 - (enemy.y + enemy.height / 2);
        const distance = Math.hypot(deltaX, deltaY);
        if (deltaX !== 0) enemy.direction = deltaX < 0 ? -1 : 1;
        if (distance === 0 || distance > (enemy.attackRange ?? 180) || enemy.attackCooldownRemaining > 0) return;

        const projectileSpeed = enemy.projectileSpeed ?? 220;
        this.enemyProjectiles.push({
            x: enemy.x + enemy.width / 2 - 4,
            y: enemy.y + enemy.height / 2 - 4,
            width: 8,
            height: 8,
            velocityX: deltaX / distance * projectileSpeed,
            velocityY: deltaY / distance * projectileSpeed,
            damage: enemy.damage,
            remainingRange: enemy.attackRange ?? 180
        });
        enemy.attackCooldownRemaining = enemy.attackCooldown ?? 1400;
    }

    updateProjectiles(seconds) {
        this.projectiles = this.projectiles.filter((projectile) => {
            projectile.lifetime -= seconds * 1000;
            if (projectile.lifetime <= 0) return false;
            const distanceX = projectile.velocityX * seconds;
            const distanceY = (projectile.velocityY || 0) * seconds;
            const steps = Math.max(1, Math.ceil(Math.max(Math.abs(distanceX), Math.abs(distanceY)) / 4));
            const stepDistanceX = distanceX / steps;
            const stepDistanceY = distanceY / steps;
            for (let step = 0; step < steps; step += 1) {
                projectile.x += stepDistanceX;
                projectile.y += stepDistanceY;
                if (projectile.x + projectile.width < 0 || projectile.x > this.gameData.viewport.width
                    || projectile.y + projectile.height < 0 || projectile.y > this.gameData.viewport.height) return false;
                if (this.gameData.obstacles.some((wall) => overlaps(projectile, wall))) return false;

                const enemy = this.enemies.find((candidate) => overlaps(projectile, candidate));
                if (enemy) {
                    enemy.health -= projectile.damage;
                    enemy.hurtTime = ENEMY_INVULNERABILITY;
                    if (enemy.health <= 0) {
                        this.runtimeSaveData.worldFlags[entityFlag('enemy', this.currentSceneId, enemy.id)] = true;
                        this.enemies = this.enemies.filter((candidate) => candidate !== enemy);
                        this.statusMessage = 'Crawler defeated.';
                    } else {
                        this.statusMessage = `Crawler hit. ${enemy.health} hit${enemy.health === 1 ? '' : 's'} left.`;
                    }
                    return false;
                }

                const item = this.switches.find((candidate) => !candidate.active && overlaps(projectile, candidate));
                if (item) {
                    if (projectile.abilityId !== item.abilityId) {
                        this.statusMessage = `${item.name || 'Relay'} requires the ${item.abilityId} upgrade.`;
                    } else {
                        item.active = true;
                        this.runtimeSaveData.worldFlags[entityFlag('switch', this.currentSceneId, item.id)] = true;
                        this.statusMessage = `${item.name || 'Relay'} activated. The bulkhead lock disengaged.`;
                    }
                    return false;
                }

                const door = this.doors.find((candidate) => !candidate.open && overlaps(projectile, candidate));
                if (door) {
                    if (door.requiresAbility && !this.runtimeSaveData.abilities[door.requiresAbility]) {
                        const abilityName = {
                            missiles: 'Missiles',
                            doubleJump: 'Double Jump'
                        }[door.requiresAbility] || door.requiresAbility;
                        this.statusMessage = `Bulkhead sealed. Find the ${abilityName} upgrade.`;
                        return false;
                    }
                    const requiredSwitch = this.switches.find((item) => item.id === door.requiresSwitchId);
                    if (door.requiresSwitchId && !requiredSwitch?.active) {
                        this.statusMessage = 'Bulkhead locked. Activate its relay switch first.';
                        return false;
                    }
                    door.currentHealth = Math.max(0, door.currentHealth - projectile.damage);
                    if (door.currentHealth === 0) {
                        door.open = true;
                        this.runtimeSaveData.worldFlags[entityFlag('door', this.currentSceneId, door.id)] = true;
                        this.statusMessage = 'Bulkhead destroyed. Move through to enter the next room.';
                    } else {
                        this.statusMessage = `Bulkhead damaged. ${door.currentHealth} hit${door.currentHealth === 1 ? '' : 's'} left.`;
                    }
                    return false;
                }
            }
            return true;
        });
    }

    collectPickups() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.pickups = this.pickups.filter((pickup) => {
            if (this.health >= this.maxHealth || !overlaps(player, pickup)) return true;
            this.health = Math.min(this.maxHealth, this.health + pickup.amount);
            this.runtimeSaveData.worldFlags[entityFlag('pickup', this.currentSceneId, pickup.id)] = true;
            this.statusMessage = `Health restored. ${this.health}/${this.maxHealth} HP.`;
            return false;
        });
    }

    collectUpgrades() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.upgrades = this.upgrades.filter((upgrade) => {
            if (!overlaps(player, upgrade)) return true;
            this.runtimeSaveData.abilities[upgrade.abilityId] = true;
            this.syncControllerAbilities();
            if (upgrade.abilityId === 'doubleJump') {
                this.statusMessage = `${upgrade.name || 'Double Jump'} acquired! Jump again in midair.`;
            } else if (upgrade.abilityId === 'missiles') {
                this.statusMessage = `${upgrade.name || 'Missiles'} acquired! Fire with X or J.`;
            } else {
                this.statusMessage = `${upgrade.name || upgrade.abilityId} acquired!`;
            }
            return false;
        });
    }

    checkEnemyContact() {
        if (this.invulnerabilityTime > 0) return;
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        const enemy = this.enemies.find((candidate) => overlaps(player, candidate));
        if (enemy) this.takeDamage(enemy.damage, enemy.x + enemy.width / 2);
    }

    takeDamage(amount = 1, sourceX = null) {
        if (this.invulnerabilityTime > 0 || this.health <= 0) return false;
        const damage = Math.max(1, Math.floor(Number(amount) || 1));
        this.health = Math.max(0, this.health - damage);
        this.invulnerabilityTime = ENEMY_INVULNERABILITY;
        const direction = sourceX === null
            ? -(this.controller.facing === 'left' ? -1 : 1)
            : (this.playerPosition.x + this.gameData.player.size / 2 < sourceX ? -1 : 1);
        const knockbackX = this.playerPosition.x + direction * 18;
        if (!this.isColliding(knockbackX, this.playerPosition.y, this.gameData.player.size)) {
            this.playerPosition.x = knockbackX;
        }
        this.controller.velocityY = -180;
        if (this.health === 0) {
            this.health = this.maxHealth;
            const checkpoint = this.runtimeSaveData.checkpoint;
            if (checkpoint.sceneId !== this.currentSceneId) {
                this.loadScene(checkpoint.sceneId, checkpoint.entryPointId);
            }
            this.playerPosition = { ...checkpoint.playerPosition };
            this.controller.reset();
            this.statusMessage = checkpoint.checkpointId
                ? 'Downed. Returned to your checkpoint.'
                : 'Downed. Returned to the room entrance.';
            this.updateSaveLocation(this.projectData.scenes.find((scene) => scene.id === this.currentSceneId)
                .entryPoints.find((entry) => entry.id === this.currentEntryPointId));
            this.render();
        } else {
            this.statusMessage = `Ouch! ${this.health}/${this.maxHealth} HP. Find a heart pickup.`;
        }
        return true;
    }

    tryDoorTransition() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        const door = this.doors.find((candidate) => candidate.open && overlaps(player, candidate));
        if (!door) return false;
        this.transitionTo(door.targetSceneId, door.targetEntryPointId);
        return true;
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

        if (this.controllerMode === 'platformer') {
            this.renderPlatformer();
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

    renderPlatformer() {
        const context = this.context;
        const { viewport, player, palette } = this.gameData;
        context.clearRect(0, 0, viewport.width, viewport.height);
        context.fillStyle = palette.background;
        context.fillRect(0, 0, viewport.width, viewport.height);

        context.fillStyle = '#172739';
        for (let index = 0; index < 38; index += 1) {
            const x = (index * 97 + 31) % viewport.width;
            const y = 68 + ((index * 53) % 205);
            context.fillRect(x, y, index % 4 === 0 ? 3 : 2, 2);
        }
        context.fillStyle = 'rgba(116, 196, 203, 0.045)';
        for (let x = 0; x < viewport.width; x += 32) context.fillRect(x, 58, 1, viewport.height - 58);
        for (let y = 64; y < viewport.height; y += 32) context.fillRect(0, y, viewport.width, 1);

        this.gameData.obstacles.forEach((obstacle) => {
            context.fillStyle = obstacle.color || palette.wall;
            context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
            context.fillStyle = 'rgba(154, 197, 200, 0.22)';
            context.fillRect(obstacle.x, obstacle.y, obstacle.width, Math.min(3, obstacle.height));
            if (obstacle.height > 24) {
                context.fillStyle = 'rgba(7, 15, 25, 0.22)';
                for (let y = obstacle.y + 16; y < obstacle.y + obstacle.height; y += 16) {
                    context.fillRect(obstacle.x, y, obstacle.width, 1);
                }
            }
        });

        this.pickups.forEach((pickup) => {
            const pulse = Math.sin(this.elapsedTime / 160) * 2;
            context.fillStyle = 'rgba(108, 255, 195, 0.17)';
            context.fillRect(pickup.x - 5 - pulse, pickup.y - 5 - pulse, pickup.width + 10 + pulse * 2, pickup.height + 10 + pulse * 2);
            context.fillStyle = '#8fffd1';
            context.fillRect(pickup.x + pickup.width / 2 - 3, pickup.y + 3, 6, pickup.height - 6);
            context.fillRect(pickup.x + 3, pickup.y + pickup.height / 2 - 3, pickup.width - 6, 6);
        });

        this.upgrades.forEach((upgrade) => {
            const pulse = Math.sin(this.elapsedTime / 120) * 3;
            const doubleJump = upgrade.abilityId === 'doubleJump';
            context.fillStyle = 'rgba(107, 193, 255, 0.18)';
            context.fillRect(upgrade.x - 8 - pulse, upgrade.y - 8 - pulse, upgrade.width + 16 + pulse * 2, upgrade.height + 16 + pulse * 2);
            if (doubleJump) {
                context.fillStyle = '#b7a5ff';
                context.fillRect(upgrade.x + upgrade.width / 2 - 2, upgrade.y + 8, 4, 12);
                for (let row = 0; row < 3; row += 1) {
                    context.fillRect(upgrade.x + upgrade.width / 2 - 4 + row, upgrade.y + 3 + row * 2, 8 - row * 2, 2);
                }
                context.fillStyle = '#e5dcff';
                context.font = 'bold 8px monospace';
                context.fillText('JUMP', upgrade.x + 1, upgrade.y - 5);
            } else {
                context.fillStyle = '#ff9d62';
                context.fillRect(upgrade.x + 4, upgrade.y + upgrade.height / 2 - 4, upgrade.width - 8, 8);
                context.fillRect(upgrade.x + upgrade.width - 7, upgrade.y + upgrade.height / 2 - 6, 4, 12);
                context.fillStyle = '#ffe0a6';
                context.font = 'bold 8px monospace';
                context.fillText('MISSILE', upgrade.x - 8, upgrade.y - 5);
            }
        });

        this.enemies.forEach((enemy) => {
            const isFlyer = enemy.behavior === 'flyer';
            const isShooter = enemy.behavior === 'shooter';
            context.fillStyle = enemy.hurtTime > 0 ? '#fff1b8' : '#f07b67';
            context.fillRect(enemy.x, enemy.y + 8, enemy.width, enemy.height - 8);
            context.fillStyle = isFlyer ? '#7c68c8' : isShooter ? '#c45d47' : '#b94f58';
            context.fillRect(enemy.x + 4, enemy.y + 3, enemy.width - 8, 10);
            if (isFlyer) {
                context.fillStyle = '#a99aef';
                context.fillRect(enemy.x - 5, enemy.y + 10, 8, 5);
                context.fillRect(enemy.x + enemy.width - 3, enemy.y + 10, 8, 5);
            }
            context.fillStyle = '#fff4df';
            const eyeX = enemy.direction > 0 ? enemy.x + enemy.width - 9 : enemy.x + 5;
            context.fillRect(eyeX, enemy.y + 8, 4, 4);
            if (isShooter) {
                context.fillStyle = '#ffd587';
                context.fillRect(enemy.direction > 0 ? enemy.x + enemy.width - 2 : enemy.x - 3, enemy.y + 18, 5, 6);
            }
            context.fillStyle = '#422d39';
            context.fillRect(enemy.x + 4, enemy.y + enemy.height - 3, 6, 3);
            context.fillRect(enemy.x + enemy.width - 10, enemy.y + enemy.height - 3, 6, 3);
        });

        this.switches.forEach((item) => {
            context.fillStyle = item.active ? '#4ce0ba' : '#6650c9';
            context.fillRect(item.x, item.y, item.width, item.height);
            context.fillStyle = item.active ? '#c1ffe9' : '#cbbaff';
            context.fillRect(item.x + 4, item.y + 4, item.width - 8, item.height - 8);
            context.fillStyle = item.active ? '#42d8b1' : '#886dff';
            context.fillRect(item.x + item.width / 2 - 2, item.y + 2, 4, item.height - 4);
            context.fillRect(item.x + 2, item.y + item.height / 2 - 2, item.width - 4, 4);
            context.fillStyle = item.active ? '#92f5d6' : '#b5a5ff';
            context.font = '9px monospace';
            context.fillText(item.active ? 'LIVE' : 'RELAY', item.x - 2, item.y - 5);
        });

        this.doors.forEach((door) => {
            context.fillStyle = door.open ? '#1a3b43' : '#62463a';
            context.fillRect(door.x, door.y, door.width, door.height);
            context.strokeStyle = door.open ? '#64cfb2' : '#e8a467';
            context.lineWidth = 3;
            context.strokeRect(door.x + 1.5, door.y + 1.5, door.width - 3, door.height - 3);
            if (door.open) {
                context.fillStyle = 'rgba(111, 240, 197, 0.16)';
                context.fillRect(door.x + 5, door.y + 5, door.width - 10, door.height - 10);
                context.fillStyle = '#8effcf';
                context.font = '10px monospace';
                context.fillText('OPEN', door.x + 3, door.y - 7);
            } else {
                context.fillStyle = '#d99b69';
                for (let y = door.y + 7; y < door.y + door.height - 4; y += 12) {
                    context.fillRect(door.x + 6, y, door.width - 12, 4);
                }
                context.fillStyle = '#f6d69c';
                context.font = '10px monospace';
                context.fillText(`${door.currentHealth} HP`, door.x + 4, door.y - 7);
                if (door.requiresSwitchId && !this.switches.find((item) => item.id === door.requiresSwitchId)?.active) {
                    context.fillStyle = '#b7aaff';
                    context.fillText('LOCKED', door.x - 2, door.y + door.height + 12);
                }
            }
            context.lineWidth = 1;
        });

        this.checkpoints.forEach((checkpoint) => {
            context.fillStyle = checkpoint.active ? '#8effcf' : '#6a7891';
            context.fillRect(checkpoint.x + checkpoint.width / 2 - 3, checkpoint.y + 4, 6, checkpoint.height - 4);
            context.fillStyle = checkpoint.active ? '#d7fff1' : '#a9b5c8';
            context.fillRect(checkpoint.x + 2, checkpoint.y + 2, checkpoint.width - 4, 5);
            context.font = '9px monospace';
            context.fillText(checkpoint.active ? 'SAVED' : 'CHECKPOINT', checkpoint.x - 12, checkpoint.y - 5);
        });

        this.projectiles.forEach((projectile) => {
            const missile = projectile.abilityId === 'missiles';
            const upward = projectile.velocityY < 0;
            context.fillStyle = missile ? 'rgba(255, 146, 83, 0.45)' : 'rgba(105, 255, 220, 0.35)';
            context.fillRect(projectile.x - 4, projectile.y - 3, projectile.width + 8, projectile.height + 6);
            context.fillStyle = missile ? '#ffb36b' : '#baffec';
            context.fillRect(projectile.x, projectile.y, projectile.width, projectile.height);
            if (missile) {
                context.fillStyle = '#fff0bd';
                if (upward) {
                    context.fillRect(projectile.x + 2, projectile.y, projectile.width - 4, 4);
                } else {
                    context.fillRect(projectile.x + (projectile.velocityX > 0 ? projectile.width - 4 : 0), projectile.y + 2, 4, 4);
                }
            }
        });
        this.enemyProjectiles.forEach((projectile) => {
            context.fillStyle = 'rgba(255, 91, 112, 0.35)';
            context.fillRect(projectile.x - 3, projectile.y - 3, projectile.width + 6, projectile.height + 6);
            context.fillStyle = '#ff7185';
            context.fillRect(projectile.x, projectile.y, projectile.width, projectile.height);
        });

        const blinking = this.invulnerabilityTime > 0 && Math.floor(this.invulnerabilityTime / 70) % 2 === 0;
        if (!blinking) {
            const facingRight = this.controller.facing !== 'left';
            const lookingUp = this.controller.input.aimUp;
            const playerX = this.playerPosition.x;
            const playerY = this.playerPosition.y;
            context.fillStyle = '#193b4a';
            context.fillRect(playerX + 3, playerY + 2, player.size - 6, player.size - 2);
            context.fillStyle = player.color;
            context.fillRect(playerX + 5, playerY + 5, player.size - 10, player.size - 8);
            context.fillStyle = '#d7fff1';
            if (lookingUp) {
                context.fillRect(playerX + 8, playerY + 5, 3, 4);
                context.fillRect(playerX + player.size - 11, playerY + 5, 3, 4);
            } else {
                context.fillRect(playerX + (facingRight ? 15 : 5), playerY + 7, 4, 4);
            }
            context.fillStyle = '#f3bd83';
            context.fillRect(playerX + 6, playerY + 1, player.size - 12, 5);
            context.fillStyle = '#8af2d2';
            context.fillRect(playerX + 4, playerY + player.size - 4, 7, 4);
            context.fillRect(playerX + player.size - 11, playerY + player.size - 4, 7, 4);
            context.fillStyle = '#ffd587';
            if (lookingUp) {
                context.fillRect(playerX + player.size / 2 - 2, playerY - 4, 4, 8);
            } else {
                context.fillRect(playerX + (facingRight ? player.size - 2 : -4), playerY + 12, 6, 4);
            }
        }

        context.fillStyle = 'rgba(8, 17, 28, 0.92)';
        context.fillRect(0, 0, viewport.width, 58);
        context.fillStyle = '#d7e9ec';
        context.font = 'bold 15px monospace';
        context.fillText(this.gameData.meta.name.toUpperCase(), 16, 23);
        context.font = '11px monospace';
        context.fillStyle = '#85a5ad';
        context.fillText(this.gameData.meta.description, 16, 42);
        context.font = 'bold 15px monospace';
        context.fillStyle = '#f0d7b1';
        context.fillText('VITALS', 450, 22);
        context.fillStyle = '#ff8b79';
        context.fillText(`${'♥ '.repeat(this.health)}${'♡ '.repeat(Math.max(0, this.maxHealth - this.health))}`, 450, 44);
        context.fillStyle = '#78949c';
        context.font = '10px monospace';
        context.fillText('ROOM', 576, 20);
        context.fillStyle = '#b4d7d4';
        context.font = 'bold 12px monospace';
        context.fillText(`${this.projectData.scenes.findIndex((scene) => scene.id === this.currentSceneId) + 1} / ${this.projectData.scenes.length}`, 576, 40);
        if (this.runtimeSaveData?.abilities?.missiles) {
            context.fillStyle = '#ffad70';
            context.font = 'bold 10px monospace';
            context.fillText('MISSILES +2', 16, 72);
        }
        if (this.runtimeSaveData?.abilities?.doubleJump) {
            context.fillStyle = '#b7a5ff';
            context.font = 'bold 10px monospace';
            context.fillText('DOUBLE JUMP', 16, 84);
        }

        context.fillStyle = 'rgba(8, 17, 28, 0.82)';
        context.fillRect(0, viewport.height - 25, viewport.width, 25);
        context.fillStyle = this.statusMessage.startsWith('Ouch') ? '#ffae9f' : '#a9c5c6';
        context.font = '11px monospace';
        context.fillText(this.statusMessage, 14, viewport.height - 9);

        if (this.mapVisible) {
            const { rooms, connections } = this.getRoomMap();
            const panelWidth = Math.min(420, viewport.width - 40);
            const panelHeight = Math.min(250, viewport.height - 100);
            const panelX = (viewport.width - panelWidth) / 2;
            const panelY = 62;
            context.fillStyle = 'rgba(5, 12, 21, 0.94)';
            context.fillRect(panelX, panelY, panelWidth, panelHeight);
            context.strokeStyle = '#64cfb2';
            context.strokeRect(panelX, panelY, panelWidth, panelHeight);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 15px monospace';
            context.fillText('EXPLORED ROOMS', panelX + 16, panelY + 25);
            context.font = '12px monospace';
            rooms.forEach((room, index) => {
                context.fillStyle = room.isCurrent ? '#8effcf' : '#b4d7d4';
                context.fillText(`${room.isCurrent ? '▶ ' : '  '}${room.name}`, panelX + 18, panelY + 52 + index * 19);
            });
            context.fillStyle = '#85a5ad';
            context.font = '10px monospace';
            context.fillText(`${connections.length} known room connection${connections.length === 1 ? '' : 's'} · press MAP to close`,
                panelX + 16, panelY + panelHeight - 14);
        }

        context.strokeStyle = palette.border;
        context.strokeRect(0.5, 0.5, viewport.width - 1, viewport.height - 1);
        if (this.hasWon) {
            context.fillStyle = 'rgba(8, 17, 28, 0.82)';
            context.fillRect(0, 58, viewport.width, viewport.height - 83);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 24px monospace';
            context.fillText('ROOM CLEARED', viewport.width / 2 - 94, viewport.height / 2);
        }
    }
}
