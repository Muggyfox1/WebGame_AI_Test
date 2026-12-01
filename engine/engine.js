import KeyboardTopDownController from './controllers/keyboardTopDownController.js';
import PlatformerController from './controllers/platformerController.js';
import { syncCanvasSize } from './rendering/canvasViewport.js';
import { activateUpgradeStation, findNearbyInteractable, resolveInteractableMessage } from './interactions.js';
import { addMapMarkerToSave, buildProgressionSummary, buildRoomMap } from './mapProgression.js';
import {
    createNormalizedSaveData,
    readSaveFromStorage,
    recordSceneState,
    updateSaveLocation
} from './saveState.js';
import { normalizeLevelData } from '../shared/levelSchema.js';
import {
    createRuntimeSaveData,
    normalizeProjectData,
    normalizeRuntimeSaveData
} from '../shared/projectSchema.js';
import { createPerformanceMetrics } from '../shared/performanceMetrics.js';

const SAVE_KEY_PREFIX = 'game-runtime-save:';
const ENEMY_INVULNERABILITY = 800;

function overlaps(first, second) {
    return first.x < second.x + second.width && first.x + first.width > second.x
        && first.y < second.y + second.height && first.y + first.height > second.y;
}

function entityFlag(type, sceneId, entityId) {
    return `${type}:${sceneId}:${entityId}`;
}

function sanitizeLocalizedValue(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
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
        this.touchInput = null;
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
        this.meleeCooldown = 0;
        this.meleeActiveTime = 0;
        this.meleeHitEnemies = new Set();
        this.enemies = [];
        this.bosses = [];
        this.breakableWalls = [];
        this.damageIndicators = [];
        this.pickups = [];
        this.upgrades = [];
        this.switches = [];
        this.doors = [];
        this.checkpoints = [];
        this.activeZones = [];
        this.environmentMovementMultiplier = 1;
        this.projectiles = [];
        this.enemyProjectiles = [];
        this.elapsedTime = 0;
        this.hasWon = false;
        this.mapVisible = false;
        this.progressionVisible = false;
        this.settingsMenuVisible = false;
        this.resumeAfterSettingsMenu = false;
        this.cameraShakeTime = 0;
        this.cameraShakeStrength = 0;
        this.activeNotifications = [];
        this.queuedAudioCues = [];
        this.requestedAudioCues = [];
        this.activeDialogueId = null;
        this.activeDialogue = null;
        this.suppressNotifications = false;
        this.statusMessage = 'Loading game data...';
        this.metrics = createPerformanceMetrics('runtime');
    }

    syncControllerAbilities() {
        if (this.controllerMode === 'platformer') {
            this.controller.setDoubleJumpEnabled(Boolean(this.runtimeSaveData?.abilities?.doubleJump));
            this.controller.setDashEnabled(Boolean(this.runtimeSaveData?.abilities?.dash));
            this.controller.setLedgeGrabEnabled(Boolean(this.runtimeSaveData?.abilities?.ledgeGrab));
        }
    }

    syncControllerBindings() {
        if (this.runtimeSaveData?.settings?.keyBindings && this.controller?.setKeyBindings) {
            this.controller.setKeyBindings(this.runtimeSaveData.settings.keyBindings);
        }
    }

    rebindControl(action, key) {
        if (!this.runtimeSaveData) throw new Error('Load a project before rebinding controls.');
        const result = this.controller.setKeyBinding(action, key);
        if (result.ok) {
            this.runtimeSaveData.settings.keyBindings = { ...this.controller.bindings };
        }
        return result;
    }

    setAccessibilityOption(option, enabled) {
        const accessibility = this.runtimeSaveData?.settings?.accessibility;
        if (!accessibility) throw new Error('Load a project before changing accessibility settings.');
        if (!Object.hasOwn(accessibility, option)) throw new Error(`Unknown accessibility setting "${option}".`);
        if (typeof enabled !== 'boolean') throw new Error(`Accessibility setting "${option}" must be a boolean.`);
        accessibility[option] = enabled;
        this.render();
        return { ...accessibility };
    }

    setAimAssist(enabled, options = {}) {
        const aimAssist = this.runtimeSaveData?.settings?.aimAssist;
        if (!aimAssist) throw new Error('Load a project before changing aim-assist settings.');
        if (typeof enabled !== 'boolean') throw new Error('Aim assist enabled must be a boolean.');
        if (!options || typeof options !== 'object' || Array.isArray(options)) {
            throw new Error('Aim assist options must be an object.');
        }
        Object.keys(options).forEach((option) => {
            if (!['angleDegrees', 'range'].includes(option)) {
                throw new Error(`Unknown aim assist setting "${option}".`);
            }
        });
        const next = { ...aimAssist, ...options, enabled };
        if (!Number.isFinite(Number(next.angleDegrees))
            || Number(next.angleDegrees) <= 0 || Number(next.angleDegrees) > 90
            || !Number.isFinite(Number(next.range)) || Number(next.range) <= 0) {
            throw new Error('Aim assist angle must be from zero to 90 and range must be positive.');
        }
        next.angleDegrees = Number(next.angleDegrees);
        next.range = Number(next.range);
        Object.assign(aimAssist, next);
        this.render();
        return { ...aimAssist };
    }

    setDifficulty(difficulty) {
        const gameplay = this.runtimeSaveData?.settings?.gameplay;
        if (!gameplay) throw new Error('Load a project before changing gameplay settings.');
        if (!['easy', 'normal', 'hard'].includes(difficulty)) {
            throw new Error('Difficulty must be easy, normal, or hard.');
        }
        gameplay.difficulty = difficulty;
        return { ...gameplay };
    }

    setAudioBus(bus, options = {}) {
        const audio = this.runtimeSaveData?.settings?.audio;
        if (!audio) throw new Error('Load a project before changing audio settings.');
        if (!['master', 'music', 'sfx'].includes(bus)) {
            throw new Error(`Unknown audio bus "${bus}".`);
        }
        if (!options || typeof options !== 'object' || Array.isArray(options)) {
            throw new Error('Audio options must be an object.');
        }
        if (Object.hasOwn(options, 'volume')) {
            const volume = Number(options.volume);
            if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
                throw new Error(`Audio bus "${bus}" volume must be between 0 and 1.`);
            }
            audio[bus].volume = volume;
        }
        if (Object.hasOwn(options, 'muted')) {
            if (typeof options.muted !== 'boolean') {
                throw new Error(`Audio bus "${bus}" muted must be a boolean.`);
            }
            audio[bus].muted = options.muted;
        }
        return structuredClone(audio);
    }

    getAvailableLocales() {
        const locales = Object.keys(this.projectData?.localization?.locales || {});
        return locales.length ? locales.sort() : ['en'];
    }

    setLocale(locale) {
        const localization = this.runtimeSaveData?.settings?.localization;
        if (!localization) throw new Error('Load a project before changing localization settings.');
        if (typeof locale !== 'string' || !locale.trim()) {
            throw new Error('Locale must be a non-empty string.');
        }
        const normalized = locale.trim();
        if (!this.getAvailableLocales().includes(normalized)) {
            throw new Error(`Locale "${normalized}" is not available in this project.`);
        }
        localization.locale = normalized;
        return { ...localization };
    }

    localizeText(key, params = {}, fallback = null) {
        const localization = this.runtimeSaveData?.settings?.localization
            || { locale: 'en', fallbackLocale: 'en' };
        const defaultLocale = this.projectData?.localization?.defaultLocale || 'en';
        const locales = this.projectData?.localization?.locales || {};
        const message = locales[localization.locale]?.[key]
            || locales[localization.fallbackLocale]?.[key]
            || locales[defaultLocale]?.[key]
            || fallback
            || key;
        return String(message).replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name) => {
            if (!Object.hasOwn(params, name)) return `{${name}}`;
            return sanitizeLocalizedValue(params[name]);
        });
    }

    damageBreakableWall(wall, damage) {
        if (wall.requiresAbility && !this.runtimeSaveData.abilities[wall.requiresAbility]) {
            this.statusMessage = `Wall requires the ${wall.requiresAbility} upgrade.`;
            return false;
        }
        wall.currentHealth -= damage;
        if (wall.currentHealth <= 0) {
            this.runtimeSaveData.worldFlags[entityFlag('breakableWall', this.currentSceneId, wall.id)] = true;
            this.breakableWalls = this.breakableWalls.filter((candidate) => candidate !== wall);
            this.statusMessage = `${wall.name || 'Breakable wall'} destroyed.`;
        } else {
            this.statusMessage = `${wall.name || 'Breakable wall'} damaged. ${wall.currentHealth} hit${wall.currentHealth === 1 ? '' : 's'} left.`;
        }
        return true;
    }

    applyEnemyProjectileEffects(enemy, projectile) {
        if (projectile.burnDuration > 0) {
            enemy.burnTime = Math.max(enemy.burnTime || 0, projectile.burnDuration);
            enemy.burnTickRemaining = enemy.burnTickRemaining || 500;
        }
        if (projectile.slowDuration > 0) {
            enemy.slowTime = Math.max(enemy.slowTime || 0, projectile.slowDuration);
        }
        if (projectile.ruptureDuration > 0) {
            enemy.ruptureTime = Math.max(enemy.ruptureTime || 0, projectile.ruptureDuration);
            enemy.ruptureTickRemaining = enemy.ruptureTickRemaining || 300;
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

    setTouchInput(touchInput) {
        this.touchInput = touchInput;
        this.controller?.setTouchInput?.(touchInput);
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
            if (!this.suppressNotifications) {
                this.notifyOnce(`room:${scene.id}`, `Discovered room: ${scene.name}.`, 'discovery');
            }
        }
        if (this.controllerMode === 'platformer') {
            this.controller.facing = entryPoint.direction === 'left' ? 'left' : 'right';
        }
        this.updateSaveLocation(entryPoint);
        this.syncCanvasSize();
        this.render();
    }

    recordCurrentSceneState() {
        recordSceneState(
            this.runtimeSaveData,
            this.currentSceneId,
            this.currentEntryPointId,
            this.playerPosition,
            this.gameData
        );
    }

    updateSaveLocation(entryPoint) {
        updateSaveLocation(
            this.runtimeSaveData,
            this.currentSceneId,
            entryPoint.id,
            this.playerPosition
        );
    }

    createSaveData() {
        return createNormalizedSaveData({
            runtimeSaveData: this.runtimeSaveData,
            projectData: this.projectData,
            currentSceneId: this.currentSceneId,
            currentEntryPointId: this.currentEntryPointId,
            playerPosition: this.playerPosition,
            health: this.health,
            maxHealth: this.maxHealth,
            gameData: this.gameData
        });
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
        this.suppressNotifications = true;
        try {
            this.loadScene(scene.id, entryPoint.id);
        } finally {
            this.suppressNotifications = false;
        }
        this.playerPosition = { ...normalizedSave.playerPosition };
        this.health = normalizedSave.health;
        this.maxHealth = normalizedSave.maxHealth;
        this.runtimeSaveData = normalizedSave;
        this.activeNotifications = [];
        this.queuedAudioCues = [];
        this.requestedAudioCues = [];
        this.activeDialogueId = null;
        this.activeDialogue = null;
        this.syncControllerAbilities();
        this.syncControllerBindings();
        this.refreshSceneEntities();
        this.render();
        return normalizedSave;
    }

    loadFromStorage(storage = window.localStorage) {
        if (!this.projectData) throw new Error('Load a project before restoring progress.');
        const saveData = readSaveFromStorage(storage, SAVE_KEY_PREFIX, this.projectData.id);
        return this.loadSaveData(saveData);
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
            this.syncControllerBindings();
            return;
        }

        this.controller.destroy();
        this.controller = type === 'platformer'
            ? new PlatformerController(window, config)
            : new KeyboardTopDownController();
        this.controllerMode = type;
        this.controller.setTouchInput?.(this.touchInput);
        this.syncControllerBindings();
    }

    getMovementInstructions() {
        const fallback = this.controllerMode === 'platformer'
            ? 'Move ←/→  |  Jump Space  |  Melee Z  |  Fire X/J  |  Charge V  |  Drop ↓+Space  |  Dash Shift  |  Grapple G  |  Weapon C  |  Interact E'
            : 'Use the arrow keys to reach the goal.';
        const key = this.controllerMode === 'platformer'
            ? 'instructions.platformer'
            : 'instructions.topDown';
        return this.localizeText(key, {}, fallback);
    }

    toggleMap() {
        this.mapVisible = !this.mapVisible;
        if (this.mapVisible) this.progressionVisible = false;
        this.render();
        return this.mapVisible;
    }

    toggleProgression() {
        this.progressionVisible = !this.progressionVisible;
        if (this.progressionVisible) this.mapVisible = false;
        this.render();
        return this.progressionVisible;
    }

    getProgressionSummary() {
        return buildProgressionSummary(this.runtimeSaveData, this.health, this.maxHealth);
    }

    getHudSnapshot() {
        const abilities = Object.entries(this.runtimeSaveData?.abilities || {})
            .filter(([, enabled]) => Boolean(enabled))
            .map(([id]) => id)
            .sort();
        const objectives = this.runtimeSaveData?.objectives || {};
        const completedObjectives = Object.values(objectives)
            .filter((status) => status === 'completed').length;
        return {
            health: this.health,
            maxHealth: this.maxHealth,
            roomId: this.currentSceneId,
            roomIndex: this.projectData?.scenes.findIndex((scene) => scene.id === this.currentSceneId) ?? -1,
            roomTotal: this.projectData?.scenes.length ?? 0,
            selectedWeapon: this.runtimeSaveData?.selectedWeapon || 'pulse',
            abilities,
            objectiveTotal: Object.keys(objectives).length,
            objectiveCompleted: completedObjectives,
            activeDialogueId: this.activeDialogueId,
            locale: this.runtimeSaveData?.settings?.localization?.locale || 'en',
            mapVisible: this.mapVisible,
            progressionVisible: this.progressionVisible,
            settingsMenuVisible: this.settingsMenuVisible,
            paused: this.state === 'paused',
            statusMessage: this.statusMessage
        };
    }

    getAccessibilitySnapshot() {
        const settings = this.runtimeSaveData?.settings?.accessibility || {
            reducedMotion: false,
            reduceFlashes: false,
            highContrast: false,
            screenShake: true
        };
        const highContrast = Boolean(settings.highContrast);
        return {
            ...settings,
            useAnimatedDarkness: !settings.reducedMotion,
            useInvulnerabilityBlink: !settings.reduceFlashes,
            palette: {
                hudTopBackground: highContrast ? '#000000' : 'rgba(8, 17, 28, 0.92)',
                hudTopText: highContrast ? '#ffffff' : '#d7e9ec',
                hudBottomBackground: highContrast ? '#000000' : 'rgba(8, 17, 28, 0.82)',
                hudBottomText: highContrast ? '#ffffff' : '#a9c5c6'
            }
        };
    }

    openSettingsMenu() {
        if (this.settingsMenuVisible) return true;
        this.resumeAfterSettingsMenu = this.state === 'running';
        if (this.resumeAfterSettingsMenu) this.pause();
        this.settingsMenuVisible = true;
        return true;
    }

    closeSettingsMenu() {
        if (!this.settingsMenuVisible) return false;
        this.settingsMenuVisible = false;
        if (this.resumeAfterSettingsMenu && this.state === 'paused') this.start();
        this.resumeAfterSettingsMenu = false;
        return true;
    }

    toggleSettingsMenu() {
        return this.settingsMenuVisible
            ? this.closeSettingsMenu()
            : this.openSettingsMenu();
    }

    getRoomMap() {
        return buildRoomMap(this.projectData, this.runtimeSaveData, this.currentSceneId);
    }

    getNotifications() {
        return this.activeNotifications.map((notification) => ({ ...notification }));
    }

    getDialogueState() {
        return this.activeDialogue
            ? structuredClone(this.activeDialogue)
            : null;
    }

    dismissNotification(notificationId) {
        if (!this.runtimeSaveData?.notifications?.dismissed) return false;
        const index = this.activeNotifications.findIndex((item) => item.id === notificationId);
        if (index < 0) return false;
        this.activeNotifications.splice(index, 1);
        this.runtimeSaveData.notifications.dismissed[notificationId] = true;
        return true;
    }

    notifyOnce(notificationId, message, type = 'discovery') {
        if (!this.runtimeSaveData?.notifications?.seen) return false;
        if (this.runtimeSaveData.notifications.seen[notificationId]) return false;
        this.runtimeSaveData.notifications.seen[notificationId] = true;
        if (!this.runtimeSaveData.notifications.dismissed[notificationId]) {
            this.activeNotifications.push({ id: notificationId, type, message });
        }
        return true;
    }

    setObjective(objectiveId, status = 'completed', message = null) {
        if (typeof objectiveId !== 'string' || !objectiveId.trim()) {
            return { handled: false, statusMessage: 'Objective update is missing objectiveId.' };
        }
        if (!['active', 'completed'].includes(status)) {
            return { handled: false, statusMessage: `Objective status "${status}" is invalid.` };
        }
        if (!this.runtimeSaveData.objectives) this.runtimeSaveData.objectives = {};
        this.runtimeSaveData.objectives[objectiveId] = status;
        const statusMessage = message
            || (status === 'completed'
                ? `Objective complete: ${objectiveId}.`
                : `Objective added: ${objectiveId}.`);
        return { handled: true, statusMessage };
    }

    startDialogue(dialogueId, message = null) {
        if (typeof dialogueId !== 'string' || !dialogueId.trim()) {
            return { handled: false, statusMessage: 'Dialogue action is missing dialogueId.' };
        }
        const dialogue = (this.gameData?.dialogues || []).find((item) => item.id === dialogueId);
        if (dialogue) {
            if (!this.runtimeSaveData.dialogueProgress) this.runtimeSaveData.dialogueProgress = {};
            const nodeId = this.runtimeSaveData.dialogueProgress[dialogueId] || dialogue.startNodeId;
            const node = dialogue.nodes.find((item) => item.id === nodeId)
                || dialogue.nodes.find((item) => item.id === dialogue.startNodeId);
            this.runtimeSaveData.dialogueProgress[dialogueId] = node.id;
            this.activeDialogue = {
                dialogueId,
                nodeId: node.id,
                text: node.text,
                choices: node.choices.map((choice) => ({
                    id: choice.id,
                    label: choice.label
                }))
            };
        }
        this.activeDialogueId = dialogueId;
        return {
            handled: true,
            statusMessage: message
                || this.activeDialogue?.text
                || `Dialogue started: ${dialogueId}.`
        };
    }

    consumeDialogueChoice(choiceId) {
        if (!this.activeDialogue || !this.activeDialogueId) {
            return { handled: false, statusMessage: 'No active dialogue.' };
        }
        const dialogue = (this.gameData?.dialogues || []).find((item) => item.id === this.activeDialogueId);
        if (!dialogue) {
            return { handled: false, statusMessage: `Dialogue "${this.activeDialogueId}" is missing.` };
        }
        const node = dialogue.nodes.find((item) => item.id === this.activeDialogue.nodeId);
        if (!node) {
            return { handled: false, statusMessage: `Dialogue node "${this.activeDialogue.nodeId}" is missing.` };
        }
        const choice = node.choices.find((item) => item.id === choiceId);
        if (!choice) {
            return { handled: false, statusMessage: `Dialogue choice "${choiceId}" is missing.` };
        }
        if (choice.actions?.length) {
            const actionResult = resolveInteractableMessage({
                name: dialogue.id,
                message: this.statusMessage,
                actions: choice.actions
            }, this.runtimeSaveData, this.getScriptedActionHandlers());
            if (!actionResult.handled) return actionResult;
            this.statusMessage = actionResult.statusMessage;
        }
        const nextNode = choice.nextNodeId
            ? dialogue.nodes.find((item) => item.id === choice.nextNodeId)
            : null;
        if (nextNode) {
            this.runtimeSaveData.dialogueProgress[this.activeDialogueId] = nextNode.id;
            this.activeDialogue = {
                dialogueId: this.activeDialogueId,
                nodeId: nextNode.id,
                text: nextNode.text,
                choices: nextNode.choices.map((item) => ({
                    id: item.id,
                    label: item.label
                }))
            };
            this.statusMessage = nextNode.text;
            return { handled: true, statusMessage: this.statusMessage };
        }
        this.activeDialogue = null;
        this.activeDialogueId = null;
        return { handled: true, statusMessage: this.statusMessage };
    }

    playAudioCue(cueId, message = null, bus = 'sfx', volume = 1) {
        if (typeof cueId !== 'string' || !cueId.trim()) {
            return { handled: false, statusMessage: 'Audio cue action is missing cueId.' };
        }
        if (!['music', 'sfx'].includes(bus)) {
            return { handled: false, statusMessage: `Audio cue "${cueId}" has unknown bus "${bus}".` };
        }
        const normalizedVolume = Number.isFinite(Number(volume))
            ? Math.max(0, Math.min(1, Number(volume)))
            : 1;
        const settings = this.runtimeSaveData?.settings?.audio || {};
        const master = settings.master || { volume: 1, muted: false };
        const channel = settings[bus] || { volume: 1, muted: false };
        const effectiveVolume = Math.max(0, Math.min(1,
            normalizedVolume * Number(master.volume ?? 1) * Number(channel.volume ?? 1)));
        const muted = Boolean(master.muted || channel.muted || effectiveVolume <= 0);
        const cue = { id: cueId, bus, volume: effectiveVolume, muted };
        this.requestedAudioCues.push(cue);
        if (!muted) this.queuedAudioCues.push(cue);
        return {
            handled: true,
            statusMessage: message || `Audio cue queued: ${cueId}.`
        };
    }

    consumeAudioCues() {
        const cues = [...this.queuedAudioCues];
        this.queuedAudioCues.length = 0;
        return cues;
    }

    consumeRequestedAudioCues() {
        const cues = [...this.requestedAudioCues];
        this.requestedAudioCues.length = 0;
        return cues;
    }

    getScriptedActionHandlers() {
        return {
            openDoor: (action) => this.openDoorById(action.doorId),
            activateSwitch: (action) => this.activateSwitchById(action.switchId),
            setObjective: (action) =>
                this.setObjective(action.objectiveId, action.status ?? 'completed', action.message),
            startDialogue: (action) => this.startDialogue(action.dialogueId, action.message),
            playAudioCue: (action) => this.playAudioCue(
                action.cueId,
                action.message,
                action.bus || 'sfx',
                action.volume ?? 1
            ),
            changeScene: (action) => {
                this.transitionTo(action.sceneId, action.entryPointId);
                return {
                    handled: true,
                    statusMessage: action.message || this.statusMessage
                };
            }
        };
    }

    addMapMarker(sceneId, marker) {
        return addMapMarkerToSave(this.projectData, this.runtimeSaveData, sceneId, marker);
    }

    resetRuntimeState() {
        this.controller.reset();
        this.syncControllerAbilities();
        this.syncControllerBindings();
        const player = this.gameData.player;
        this.playerPosition = { x: player.x, y: player.y };
        this.maxHealth = player.maxHealth ?? 5;
        this.health = this.maxHealth;
        this.invulnerabilityTime = 0;
        this.attackCooldown = 0;
        this.meleeCooldown = 0;
        this.meleeActiveTime = 0;
        this.cameraShakeTime = 0;
        this.cameraShakeStrength = 0;
        this.meleeHitEnemies.clear();
        this.projectiles = [];
        this.enemyProjectiles = [];
        this.elapsedTime = 0;
        this.refreshSceneEntities();
        this.hasWon = false;
        this.mapVisible = false;
        this.progressionVisible = false;
        this.settingsMenuVisible = false;
        this.resumeAfterSettingsMenu = false;
        this.activeNotifications = [];
        this.queuedAudioCues = [];
        this.requestedAudioCues = [];
        this.activeDialogueId = null;
        this.activeDialogue = null;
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

    togglePause() {
        if (this.state === 'running') this.pause();
        else if (this.state === 'paused') this.start();
        return this.state;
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
                if (this.doors.some((door) => door.hidden && overlaps(projectile, door))) return false;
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

        const frameStart = this.metrics.beginFrame();
        this.cameraShakeTime = Math.max(0, this.cameraShakeTime - deltaTime);
        if (this.cameraShakeTime === 0) this.cameraShakeStrength = 0;
        this.elapsedTime += deltaTime;
        this.movePlayer(deltaTime);
        this.render();
        this.metrics.endFrame(frameStart);
    }

    getPerformanceMetrics() {
        return this.metrics.snapshot({
            sceneId: this.currentSceneId,
            entities: this.enemies.length + this.pickups.length + this.upgrades.length
                + this.switches.length + this.doors.length + this.checkpoints.length
        });
    }

    movePlayer(deltaTime) {
        this.advanceMovingPlatforms(deltaTime);
        this.updateEnvironment();
        this.updateGrappleTarget();
        const player = this.gameData.player;
        const viewport = this.gameData.viewport;
        this.playerPosition = this.controller.update(
            this.playerPosition,
            { ...player, speed: player.speed * this.environmentMovementMultiplier },
            viewport,
            deltaTime,
            (x, y, size, options) => this.isColliding(x, y, size, options)
        );
        if (this.controllerMode === 'platformer') this.updatePushableObjects(deltaTime);
        if (this.controllerMode === 'platformer') this.applySpecialPlatformEffects(deltaTime);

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

    updateGrappleTarget() {
        if (this.controllerMode !== 'platformer' || !this.controller.grappleHeld) {
            if (this.controllerMode === 'platformer') this.controller.grappleTarget = null;
            return false;
        }
        const player = this.gameData.player;
        const origin = {
            x: this.playerPosition.x + player.size / 2,
            y: this.playerPosition.y + player.size / 2
        };
        const points = this.gameData.entities.grapplePoints || [];
        if (this.controller.grappleQueued) {
            this.controller.grappleQueued = false;
            const target = points.map((point) => ({
                point,
                x: point.x + point.width / 2,
                y: point.y + point.height / 2
            })).map((candidate) => ({
                ...candidate,
                distance: Math.hypot(candidate.x - origin.x, candidate.y - origin.y)
            })).filter((candidate) => candidate.distance <= candidate.point.range
                && this.hasLineOfSight(origin, candidate))
                .sort((first, second) => first.distance - second.distance)[0];
            this.controller.grappleTarget = target ? { x: target.x, y: target.y } : null;
        }
        if (!this.controller.grappleTarget) return false;
        const target = this.controller.grappleTarget;
        const distance = Math.hypot(target.x - origin.x, target.y - origin.y);
        if (distance > 520 || !this.hasLineOfSight(origin, target)) {
            this.controller.grappleTarget = null;
            this.statusMessage = 'Grapple released.';
            return false;
        }
        return true;
    }

    hasLineOfSight(start, end) {
        const distance = Math.hypot(end.x - start.x, end.y - start.y);
        const steps = Math.max(1, Math.ceil(distance / 8));
        for (let step = 1; step < steps; step += 1) {
            const progress = step / steps;
            const x = start.x + (end.x - start.x) * progress;
            const y = start.y + (end.y - start.y) * progress;
            if (this.gameData.obstacles.some((wall) =>
                x >= wall.x && x <= wall.x + wall.width && y >= wall.y && y <= wall.y + wall.height)
                || this.breakableWalls.some((wall) =>
                x >= wall.x && x <= wall.x + wall.width && y >= wall.y && y <= wall.y + wall.height)) return false;
        }
        return true;
    }

    updateEnvironment() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.activeZones = (this.gameData.entities.zones || []).filter((zone) => overlaps(player, zone));
        this.environmentMovementMultiplier = this.activeZones.reduce(
            (multiplier, zone) => multiplier * zone.movementMultiplier, 1
        );
        if (this.controllerMode === 'platformer') {
            const gravityMultiplier = this.activeZones.reduce(
                (multiplier, zone) => multiplier * zone.gravityMultiplier, 1
            );
            this.controller.gravity = this.controller.baseGravity * gravityMultiplier;
        }
    }

    advanceMovingPlatforms(deltaTime) {
        const seconds = Math.min(Math.max(deltaTime, 0), 50) / 1000;
        this.movingPlatforms.forEach((platform) => {
            platform.previousX = platform.x;
            platform.previousY = platform.y;
            const coordinate = platform.axis === 'horizontal' ? platform.x : platform.y;
            const next = coordinate + platform.direction * platform.speed * seconds;
            if (next >= platform.max) {
                platform.direction = -1;
                if (platform.axis === 'horizontal') platform.x = platform.max;
                else platform.y = platform.max;
            } else if (next <= platform.min) {
                platform.direction = 1;
                if (platform.axis === 'horizontal') platform.x = platform.min;
                else platform.y = platform.min;
            } else if (platform.axis === 'horizontal') platform.x = next;
            else platform.y = next;
            platform.deltaX = platform.x - platform.previousX;
            platform.deltaY = platform.y - platform.previousY;
            if (this.controller.isGrounded
                && Math.abs(this.playerPosition.y + this.gameData.player.size - platform.previousY) < 1
                && this.playerPosition.x + this.gameData.player.size > platform.previousX
                && this.playerPosition.x < platform.previousX + platform.width
                && !this.isColliding(this.playerPosition.x + platform.deltaX,
                    this.playerPosition.y + platform.deltaY, this.gameData.player.size)) {
                this.playerPosition.x += platform.deltaX;
                this.playerPosition.y += platform.deltaY;
            }
        });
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

    isColliding(x, y, size, options = {}) {
        return this.isRectColliding({ x, y, width: size, height: size }, options);
    }

    isRectColliding(rect, options = {}) {
        const left = rect.x;
        const top = rect.y;
        const right = left + rect.width;
        const bottom = top + rect.height;
        const slopeCollision = (slope) => {
            if (right <= slope.x || left >= slope.x + slope.width
                || bottom <= slope.y || top >= slope.y + slope.height) return false;
            const sampleXs = [
                Math.max(left, slope.x) + 0.01,
                Math.max(left, slope.x) + (Math.min(right, slope.x + slope.width) - Math.max(left, slope.x)) / 2,
                Math.min(right, slope.x + slope.width) - 0.01
            ];
            return sampleXs.some((sampleX) => {
                const progress = Math.max(0, Math.min(1, (sampleX - slope.x) / slope.width));
                const surfaceY = slope.direction === 'risingRight'
                    ? slope.y + slope.height * (1 - progress)
                    : slope.y + slope.height * progress;
                return bottom >= surfaceY - 1 && top < slope.y + slope.height;
            });
        };
        const slopes = this.controllerMode === 'platformer' ? (this.gameData.entities.slopes || []) : [];
        if (slopes.some(slopeCollision)) return true;
        if (options.slopeOnly) return false;

        const walls = this.gameData.obstacles;
        for (const obstacle of walls) {
            if (right > obstacle.x && left < obstacle.x + obstacle.width && bottom > obstacle.y && top < obstacle.y + obstacle.height) {
                return true;
            }
        }
        if (this.breakableWalls.some((wall) => overlaps(
            rect, wall
        ))) return true;
        if (this.controllerMode === 'platformer' && this.movingPlatforms.some((platform) => overlaps(
            rect, platform
        ))) return true;
        if (this.controllerMode === 'platformer' && (this.pushableObjects || []).some((object) =>
            object.id !== options.ignorePushableId
            && overlaps(rect, object))) return true;

        if (this.controllerMode === 'platformer' && options.verticalDirection > 0
            && !options.dropThrough) {
            const previousBottom = Number(options.previousY) + rect.height;
            const crossesOneWay = (this.gameData.entities.oneWayPlatforms || []).some((platform) => {
                const crossesTop = previousBottom <= platform.y && bottom >= platform.y;
                const horizontalOverlap = right > platform.x && left < platform.x + platform.width;
                return crossesTop && horizontalOverlap;
            });
            const crossesSpecialPlatform = (this.specialPlatforms || []).some((platform) => {
                const crossesTop = previousBottom <= platform.y && bottom >= platform.y;
                const horizontalOverlap = right > platform.x && left < platform.x + platform.width;
                return crossesTop && horizontalOverlap;
            });
            if (crossesOneWay || crossesSpecialPlatform) return true;
        }

        if (this.controllerMode === 'platformer' && this.doors.some((door) => !door.open
            && overlaps(rect, door))) return true;
        return false;
    }

    applySpecialPlatformEffects(deltaTime) {
        const size = this.gameData.player.size;
        const feet = this.playerPosition.y + size;
        const standingOn = this.specialPlatforms.find((platform) =>
            Math.abs(feet - platform.y) < 1.5
            && this.playerPosition.x + size > platform.x
            && this.playerPosition.x < platform.x + platform.width);
        if (!standingOn) return;

        if (standingOn.type === 'bounce') {
            this.controller.velocityY = -standingOn.bounceSpeed;
            this.controller.isGrounded = false;
        } else if (standingOn.type === 'conveyor') {
            const direction = standingOn.direction === 'left' ? -1 : 1;
            const nextX = this.playerPosition.x + direction * standingOn.speed * deltaTime / 1000;
            if (!this.isColliding(nextX, this.playerPosition.y, size)) {
                this.playerPosition.x = Math.max(0, Math.min(this.gameData.viewport.width - size, nextX));
            }
        }
    }

    updatePushableObjects(deltaTime) {
        const direction = Math.sign(this.controller.wallDirection);
        const playerSize = this.gameData.player.size;
        if (direction === 0 || direction !== Math.sign(
            Number(this.controller.isActionDown('right')) - Number(this.controller.isActionDown('left'))
        )) return;
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: playerSize,
            height: playerSize
        };
        const object = this.pushableObjects.find((candidate) => {
            const verticalOverlap = player.y + player.height > candidate.y
                && player.y < candidate.y + candidate.height;
            const touching = direction > 0
                ? Math.abs(player.x + player.width - candidate.x) < 1.5
                : Math.abs(player.x - candidate.x - candidate.width) < 1.5;
            return verticalOverlap && touching;
        });
        if (!object) return;

        const distance = this.gameData.player.speed * Math.min(Math.max(deltaTime, 0), 50) / 1000;
        const steps = Math.max(1, Math.ceil(distance / Math.max(2, Math.min(object.width, object.height) / 2)));
        const stepDistance = direction * distance / steps;
        let moved = 0;
        for (let step = 0; step < steps; step += 1) {
            const nextX = object.x + stepDistance;
            if (nextX < 0 || nextX + object.width > this.gameData.viewport.width
                || this.isRectColliding({
                    x: nextX, y: object.y, width: object.width, height: object.height
                }, { ignorePushableId: object.id })) break;
            const nextPlayerX = this.playerPosition.x + stepDistance;
            if (this.isColliding(nextPlayerX, this.playerPosition.y, playerSize, { ignorePushableId: object.id })) break;
            object.x = nextX;
            this.playerPosition.x = nextPlayerX;
            moved += Math.abs(stepDistance);
        }
        if (moved > 0) this.controller.horizontalVelocity = direction * this.gameData.player.speed;
    }

    updatePressurePlates() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.pressurePlates.forEach((plate) => {
            let weight = overlaps(player, plate) ? Number(plate.playerWeight ?? 1) : 0;
            this.enemies.filter((enemy) => overlaps(enemy, plate))
                .forEach((enemy) => { weight += Number(enemy.weight ?? 1); });
            this.pushableObjects.filter((object) => overlaps(object, plate))
                .forEach((object) => { weight += Number(object.weight ?? 1); });
            const active = weight >= plate.weightThreshold;
            if (active !== plate.active) {
                plate.active = active;
                this.statusMessage = active
                    ? `${plate.name || 'Pressure plate'} activated.`
                    : `${plate.name || 'Pressure plate'} released.`;
            }
        });
    }

    refreshSceneEntities() {
        const entities = this.gameData?.entities ?? {};
        const flags = this.runtimeSaveData?.worldFlags ?? {};
        const abilities = this.runtimeSaveData?.abilities ?? {};
        this.enemies = (entities.enemies || []).map((enemy) => ({
            ...enemy,
            direction: 1,
            state: enemy.patrol ? 'patrol' : 'idle',
            hurtTime: 0,
            stunTime: 0,
            attackCooldownRemaining: 0,
            defeated: Boolean(flags[entityFlag('enemy', this.currentSceneId, enemy.id)])
        })).filter((enemy) => !enemy.defeated);
        this.bosses = (entities.bosses || []).filter((boss) => !flags[entityFlag('boss', this.currentSceneId, boss.id)])
            .map((boss) => ({
                ...boss,
                maxHealth: boss.health,
                phase: 1,
                attackCooldownRemaining: 0,
                telegraphTimeRemaining: 0
            }));
        this.breakableWalls = (entities.breakableWalls || [])
            .filter((wall) => !flags[entityFlag('breakableWall', this.currentSceneId, wall.id)])
            .map((wall) => ({ ...wall, currentHealth: wall.health }));
        this.pickups = (entities.pickups || []).map((pickup) => ({
            ...pickup,
            collected: Boolean(flags[entityFlag('pickup', this.currentSceneId, pickup.id)])
        })).filter((pickup) => !pickup.collected);
        (entities.enemies || []).filter((enemy) => flags[entityFlag('enemy', this.currentSceneId, enemy.id)])
            .flatMap((enemy) => (enemy.drops || []).map((drop) => this.createEnemyDropPickup(enemy, drop)))
            .filter((pickup) => !flags[entityFlag('pickup', this.currentSceneId, pickup.id)])
            .forEach((pickup) => this.pickups.push(pickup));
        this.upgrades = (entities.upgrades || []).map((upgrade) => ({
            ...upgrade,
            collected: Boolean(abilities[upgrade.abilityId])
        })).filter((upgrade) => !upgrade.collected);
        this.switches = (entities.switches || []).map((item) => ({
            ...item,
            active: item.durationMs === undefined
                && Boolean(flags[entityFlag('switch', this.currentSceneId, item.id)]),
            timerRemaining: 0
        }));
        this.doors = (entities.doors || []).map((door) => ({
            ...door,
            currentHealth: flags[entityFlag('door', this.currentSceneId, door.id)] ? 0 : door.health,
            open: Boolean(flags[entityFlag('door', this.currentSceneId, door.id)]),
            hidden: Boolean(door.hiddenUntilFlag && !flags[door.hiddenUntilFlag])
        }));
        this.checkpoints = (entities.checkpoints || []).map((checkpoint) => ({
            ...checkpoint,
            active: this.runtimeSaveData?.checkpoint?.sceneId === this.currentSceneId
                && this.runtimeSaveData.checkpoint.checkpointId === checkpoint.id
        }));
        this.oneWayPlatforms = entities.oneWayPlatforms || [];
        this.pressurePlates = (entities.pressurePlates || []).map((plate) => ({
            ...plate,
            active: false
        }));
        this.pushableObjects = (entities.pushableObjects || []).map((object) => ({ ...object }));
        this.specialPlatforms = entities.specialPlatforms || [];
        this.hazards = (entities.hazards || []).map((hazard) => ({ ...hazard }));
        this.collectibles = (entities.collectibles || []).filter((item) => {
            const flag = item.type === 'worldFlag' ? item.flagId
                : entityFlag(item.type, this.currentSceneId, item.id);
            return !flags[flag];
        });
        this.movingPlatforms = (entities.movingPlatforms || []).map((platform) => ({
            ...platform,
            direction: 1,
            previousX: platform.x,
            previousY: platform.y,
            deltaX: 0,
            deltaY: 0
        }));
        this.saveStations = (entities.saveStations || []).map((station) => ({
            ...station,
            active: Boolean(flags[entityFlag('saveStation', this.currentSceneId, station.id)])
        }));
        this.interactables = (entities.interactables || []).map((item) => ({ ...item }));
        this.upgradeStations = (entities.upgradeStations || []).map((station) => ({
            ...station,
            active: Boolean(abilities[station.abilityId])
        }));
        this.grapplePoints = entities.grapplePoints || [];
        this.cameraLocks = entities.cameraLocks || [];
        this.activeZones = [];
        this.environmentMovementMultiplier = 1;
        if (this.controllerMode === 'platformer') this.controller.gravity = this.controller.baseGravity;
    }

    createEnemyDropPickup(enemy, drop) {
        return {
            id: `drop:${enemy.id}:${drop.id}`,
            type: 'health',
            x: enemy.x + Number(drop.offsetX ?? (enemy.width - 16) / 2),
            y: enemy.y + Number(drop.offsetY ?? (enemy.height - 16) / 2),
            width: 16,
            height: 16,
            amount: Number(drop.amount)
        };
    }

    defeatEnemy(enemy, message = 'Crawler defeated.') {
        enemy.state = 'defeated';
        this.runtimeSaveData.worldFlags[entityFlag('enemy', this.currentSceneId, enemy.id)] = true;
        this.enemies = this.enemies.filter((candidate) => candidate !== enemy);
        (enemy.drops || []).map((drop) => this.createEnemyDropPickup(enemy, drop))
            .filter((pickup) => !this.runtimeSaveData.worldFlags[entityFlag('pickup', this.currentSceneId, pickup.id)]
                && !this.pickups.some((candidate) => candidate.id === pickup.id))
            .forEach((pickup) => this.pickups.push(pickup));
        this.playAudioCue('enemy.defeat', null, 'sfx', 0.75);
        this.statusMessage = message;
    }

    resetDeathScopedProgress() {
        const categories = [
            ['enemies', 'enemy'],
            ['bosses', 'boss'],
            ['breakableWalls', 'breakableWall'],
            ['pickups', 'pickup'],
            ['doors', 'door'],
            ['switches', 'switch']
        ];
        this.projectData.scenes.forEach((scene) => {
            const entities = scene.level.entities || {};
            categories.forEach(([collection, category]) => {
                (entities[collection] || []).filter((item) => item.resetOnDeath).forEach((item) => {
                    delete this.runtimeSaveData.worldFlags[entityFlag(category, scene.id, item.id)];
                    if (collection === 'bosses' && item.rewardFlag) {
                        delete this.runtimeSaveData.worldFlags[item.rewardFlag];
                        delete this.runtimeSaveData.worldFlags[entityFlag('door', scene.id, item.shortcutDoorId)];
                    }
                    if (collection === 'enemies') {
                        (item.drops || []).forEach((drop) => {
                            delete this.runtimeSaveData.worldFlags[
                                entityFlag('pickup', scene.id, `drop:${item.id}:${drop.id}`)
                            ];
                        });
                    }
                });
            });
        });

        const checkpoint = this.runtimeSaveData.checkpoint;
        const checkpointScene = this.projectData.scenes.find((scene) => scene.id === checkpoint.sceneId);
        const resetCheckpoint = checkpointScene?.level.entities.checkpoints
            ?.find((item) => item.id === checkpoint.checkpointId && item.resetOnDeath);
        if (resetCheckpoint) {
            const entryPoint = checkpointScene.entryPoints.find((entry) => entry.id === checkpoint.entryPointId)
                || checkpointScene.entryPoints[0];
            this.runtimeSaveData.checkpoint = {
                sceneId: checkpointScene.id,
                entryPointId: entryPoint.id,
                checkpointId: null,
                playerPosition: { x: entryPoint.x, y: entryPoint.y }
            };
        }
        this.refreshSceneEntities();
    }

    refreshHiddenDoors() {
        const flags = this.runtimeSaveData?.worldFlags ?? {};
        this.doors.forEach((door) => {
            door.hidden = Boolean(door.hiddenUntilFlag && !flags[door.hiddenUntilFlag]);
        });
    }

    openDoorById(doorId) {
        const door = this.doors.find((item) => item.id === doorId);
        if (!door) return { handled: false, statusMessage: `Door "${doorId}" is missing.` };
        if (door.hidden) return { handled: false, statusMessage: `${door.name || 'Door'} is hidden.` };
        if (door.open) {
            return { handled: true, statusMessage: `${door.name || 'Door'} is already open.` };
        }
        door.open = true;
        door.currentHealth = 0;
        this.runtimeSaveData.worldFlags[entityFlag('door', this.currentSceneId, door.id)] = true;
        this.playAudioCue('door.open', null, 'sfx', 0.8);
        return { handled: true, statusMessage: `${door.name || 'Door'} opened.` };
    }

    activateSwitchById(switchId) {
        const relay = this.switches.find((item) => item.id === switchId);
        if (!relay) return { handled: false, statusMessage: `Switch "${switchId}" is missing.` };
        const handled = this.activateSwitch(relay);
        return { handled, statusMessage: this.statusMessage };
    }

    activateSwitch(item) {
        if (item.sequenceGroup) {
            const sequence = this.switches
                .filter((candidate) => candidate.sequenceGroup === item.sequenceGroup)
                .sort((first, second) => first.sequenceOrder - second.sequenceOrder);
            const nextStep = sequence.find((candidate) => !candidate.active);
            if (nextStep !== item) {
                sequence.forEach((candidate) => {
                    candidate.active = false;
                    delete this.runtimeSaveData.worldFlags[
                        entityFlag('switch', this.currentSceneId, candidate.id)
                    ];
                });
                this.statusMessage = `${item.name || 'Relay'} sequence reset. Start with ${sequence[0].name || 'the first relay'}.`;
                return false;
            }
        }
        item.active = true;
        if (item.durationMs !== undefined) {
            item.timerRemaining = item.durationMs;
            delete this.runtimeSaveData.worldFlags[entityFlag('switch', this.currentSceneId, item.id)];
        } else {
            this.runtimeSaveData.worldFlags[entityFlag('switch', this.currentSceneId, item.id)] = true;
        }
        if (item.sequenceGroup) {
            const sequence = this.switches
                .filter((candidate) => candidate.sequenceGroup === item.sequenceGroup);
            const complete = item.sequenceOrder === sequence.length;
            this.statusMessage = complete
                ? `${item.name || 'Relay'} activated. Sequence complete; the bulkhead lock disengaged.`
                : `${item.name || 'Relay'} activated. Sequence step ${item.sequenceOrder}/${sequence.length}.`;
        } else {
            this.statusMessage = item.durationMs === undefined
                ? `${item.name || 'Relay'} activated. The bulkhead lock disengaged.`
                : `${item.name || 'Relay'} activated for ${item.durationMs} ms.`;
        }
        return true;
    }

    updateSwitchTimers(deltaTime) {
        this.switches.forEach((item) => {
            if (!item.active || item.durationMs === undefined) return;
            item.timerRemaining = Math.max(0, item.timerRemaining - deltaTime);
            if (item.timerRemaining === 0) {
                item.active = false;
                this.statusMessage = `${item.name || 'Relay'} timed out.`;
            }
        });
    }

    damageEnemy(enemy, damage, abilityId = null, stunDuration = 0, hitMessage = 'Enemy hit.',
        ignoreShield = false, impactX = null) {
        if (enemy.shielded && !ignoreShield && abilityId !== enemy.weaknessAbilityId) {
            this.statusMessage = `Shielded enemy requires ${enemy.weaknessAbilityId}.`;
            return false;
        }
        const appliedDamage = Math.max(1, Math.floor(Number(damage) || 1));
        enemy.health -= appliedDamage;
        if (enemy.state !== 'hurt') {
            enemy.stateBeforeHurt = enemy.state === 'stunned'
                ? (enemy.stateBeforeStun || 'idle')
                : enemy.state;
        }
        enemy.state = 'hurt';
        enemy.hurtStateTime = 120;
        enemy.hurtTime = ENEMY_INVULNERABILITY;
        if (stunDuration > 0) {
            enemy.stateBeforeStun = enemy.stateBeforeHurt;
            enemy.stunTime = Math.max(enemy.stunTime || 0, stunDuration);
        }
        const playerCenter = this.playerPosition.x + this.gameData.player.size / 2;
        const enemyCenter = enemy.x + enemy.width / 2;
        const sourceX = Number.isFinite(impactX) ? impactX : playerCenter;
        const direction = Math.sign(enemyCenter - sourceX)
            || (this.controller.facing === 'left' ? -1 : 1);
        enemy.knockbackVelocity = Math.max(-220, Math.min(220,
            (enemy.knockbackVelocity || 0) + direction * 150));
        enemy.knockbackTime = 160;
        this.addDamageIndicator(enemy, appliedDamage, '#ffe2a8');
        if (enemy.health <= 0) {
            this.defeatEnemy(enemy, `${enemy.name || 'Enemy'} defeated.`);
        } else {
            this.statusMessage = `${hitMessage} ${enemy.health} hit${enemy.health === 1 ? '' : 's'} left.`;
        }
        return true;
    }

    damageBoss(boss, damage) {
        const appliedDamage = Math.max(1, Math.floor(Number(damage) || 1));
        boss.health -= appliedDamage;
        this.addDamageIndicator(boss, appliedDamage, '#ffc1a8');
        const healthRatio = boss.health / boss.maxHealth;
        const phase = 1 + boss.phaseThresholds.filter((threshold) => healthRatio <= threshold).length;
        const phaseChanged = phase > boss.phase;
        if (phaseChanged) {
            boss.phase = phase;
            this.statusMessage = `${boss.name || 'Boss'} enters phase ${phase}.`;
        }
        if (boss.health <= 0) {
            this.runtimeSaveData.worldFlags[entityFlag('boss', this.currentSceneId, boss.id)] = true;
            if (boss.rewardFlag) {
                this.runtimeSaveData.worldFlags[boss.rewardFlag] = true;
                const shortcut = this.doors.find((door) => door.id === boss.shortcutDoorId);
                shortcut.open = true;
                shortcut.currentHealth = 0;
                this.runtimeSaveData.worldFlags[entityFlag('door', this.currentSceneId, shortcut.id)] = true;
            }
            this.bosses = this.bosses.filter((candidate) => candidate !== boss);
            this.statusMessage = boss.rewardFlag
                ? `${boss.name || 'Boss'} defeated. Reward secured and shortcut opened.`
                : `${boss.name || 'Boss'} defeated.`;
        } else if (!phaseChanged) {
            this.statusMessage = `${boss.name || 'Boss'} hit. ${boss.health} health left.`;
        }
    }

    addDamageIndicator(target, amount, color) {
        this.damageIndicators.push({
            x: target.x + target.width / 2,
            y: target.y,
            text: `-${amount}`,
            color,
            remaining: 700
        });
    }

    updateBosses(seconds) {
        const playerSize = this.gameData.player.size;
        this.bosses.forEach((boss) => {
            const deltaX = this.playerPosition.x + playerSize / 2 - (boss.x + boss.width / 2);
            const deltaY = this.playerPosition.y + playerSize / 2 - (boss.y + boss.height / 2);
            const inRange = Math.hypot(deltaX, deltaY) <= boss.attackRange;
            if (boss.telegraphTimeRemaining > 0) {
                boss.telegraphTimeRemaining -= seconds * 1000;
                if (boss.telegraphTimeRemaining <= 0) {
                    boss.telegraphTimeRemaining = 0;
                    boss.attackCooldownRemaining = boss.attackCooldown;
                    const attackDamage = boss.phaseDamage?.[boss.phase - 1] ?? boss.damage;
                    if (inRange && this.takeDamage(attackDamage)) {
                        this.statusMessage = `${boss.name || 'Boss'} lands its phase ${boss.phase} attack.`;
                    }
                }
                return;
            }
            boss.attackCooldownRemaining = Math.max(0, boss.attackCooldownRemaining - seconds * 1000);
            if (inRange && boss.attackCooldownRemaining === 0) {
                boss.telegraphTimeRemaining = boss.telegraphDuration;
                this.statusMessage = `${boss.name || 'Boss'} is preparing an attack.`;
            }
        });
    }

    updateMetroidvania(deltaTime) {
        const seconds = deltaTime / 1000;
        this.invulnerabilityTime = Math.max(0, this.invulnerabilityTime - deltaTime);
        this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime);
        this.meleeCooldown = Math.max(0, this.meleeCooldown - deltaTime);
        this.meleeActiveTime = Math.max(0, this.meleeActiveTime - deltaTime);
        this.updateSwitchTimers(deltaTime);
        this.updatePressurePlates();
        this.damageIndicators = this.damageIndicators.filter((indicator) => {
            indicator.remaining = Math.max(0, indicator.remaining - deltaTime);
            indicator.y -= Math.min(24, deltaTime * 0.035);
            return indicator.remaining > 0;
        });

        if (this.controller.consumeAttack() && this.attackCooldown === 0) {
            this.fireProjectile();
            this.attackCooldown = 260;
        }
        const chargedAttack = this.controller.consumeChargedAttack();
        if (chargedAttack !== null) {
            if (chargedAttack < 600) {
                this.statusMessage = 'Charge shot needs at least 600 ms.';
            } else if (this.attackCooldown === 0) {
                this.fireProjectile(true);
                this.attackCooldown = 420;
            }
        }
        if (this.controller.consumeMelee() && this.meleeCooldown === 0) {
            this.performMeleeAttack();
            this.meleeCooldown = 420;
        }
        if (this.controller.consumeWeaponSwitch()) {
            if (!this.runtimeSaveData.abilities.missiles) {
                this.statusMessage = 'Find the Missile Launcher to switch weapons.';
            } else {
                this.runtimeSaveData.selectedWeapon = this.runtimeSaveData.selectedWeapon === 'missiles'
                    ? 'pulse'
                    : 'missiles';
                this.statusMessage = `${this.runtimeSaveData.selectedWeapon === 'missiles' ? 'Missiles' : 'Pulse shots'} selected.`;
            }
        }

        this.updateEnemies(seconds);
        this.updateBosses(seconds);
        this.updateProjectiles(seconds);
        this.updateEnemyProjectiles(seconds);
        this.collectPickups();
        this.collectUpgrades();
        this.activateCheckpoints();
        this.activateSaveStation();
        this.checkHazards();
        this.collectCollectibles();
        this.checkEnemyContact();
        this.refreshHiddenDoors();
    }

    performMeleeAttack() {
        const size = this.gameData.player.size;
        const direction = this.controller.facing === 'left' ? -1 : 1;
        const hitbox = {
            x: direction > 0 ? this.playerPosition.x + size : this.playerPosition.x - 34,
            y: this.playerPosition.y + (size - 22) / 2,
            width: 34,
            height: 22
        };
        this.meleeActiveTime = 150;
        this.meleeHitEnemies.clear();
        if (this.gameData.obstacles.some((wall) => overlaps(hitbox, wall))) return false;

        const targets = [...this.enemies, ...this.bosses, ...this.breakableWalls].filter((target) =>
            !this.meleeHitEnemies.has(target.id) && overlaps(hitbox, target));
        targets.forEach((target) => {
            this.meleeHitEnemies.add(target.id);
            if (this.bosses.includes(target)) {
                this.damageBoss(target, 1);
            } else if (this.breakableWalls.includes(target)) {
                this.damageBreakableWall(target, 1);
            } else {
                this.damageEnemy(target, 1, null, 0, 'Melee hit.');
            }
        });
        return targets.length > 0;
    }

    activateSaveStation() {
        if (!this.controller.consumeInteract()) return false;
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        const station = this.saveStations.find((item) => overlaps(player, item));
        if (!station) {
            const upgradeStation = this.upgradeStations.find((item) => overlaps(player, item));
            if (upgradeStation) {
                const result = activateUpgradeStation(upgradeStation, this.runtimeSaveData);
                if (!result.activated) {
                    this.statusMessage = result.statusMessage;
                    return false;
                }
                this.syncControllerAbilities();
                this.statusMessage = result.statusMessage;
                try {
                    this.saveToStorage();
                } catch (error) {
                    this.statusMessage = `${this.statusMessage} Local save unavailable: ${error.message}`;
                }
                return true;
            }
            const interactable = this.findNearbyInteractable(player);
            if (interactable) {
                const result = resolveInteractableMessage(
                    interactable,
                    this.runtimeSaveData,
                    this.getScriptedActionHandlers()
                );
                this.statusMessage = result.statusMessage;
                return result.handled;
            }
            this.statusMessage = 'Nothing to interact with in reach and facing.';
            return false;
        }
        station.active = true;
        this.runtimeSaveData.worldFlags[entityFlag('saveStation', this.currentSceneId, station.id)] = true;
        this.runtimeSaveData.checkpoint = {
            sceneId: this.currentSceneId,
            entryPointId: this.currentEntryPointId,
            checkpointId: null,
            playerPosition: { ...this.playerPosition }
        };
        if (station.heal) this.health = this.maxHealth;
        this.updateSaveLocation(this.projectData.scenes.find((scene) => scene.id === this.currentSceneId)
            .entryPoints.find((entry) => entry.id === this.currentEntryPointId));
        this.statusMessage = station.heal
            ? `${station.name || 'Save station'} activated. Progress saved and health restored.`
            : `${station.name || 'Save station'} activated. Progress saved.`;
        this.playAudioCue('save.activate', null, 'sfx', 0.85);
        try {
            this.saveToStorage();
        } catch (error) {
            this.statusMessage = `${this.statusMessage} Local save unavailable: ${error.message}`;
        }
        return true;
    }

    findNearbyInteractable(player) {
        return findNearbyInteractable(this.interactables, player, this.controller.facing);
    }

    checkHazards() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        const hazard = this.hazards.find((item) => overlaps(player, item));
        if (hazard) this.takeDamage(hazard.damage, hazard.x + hazard.width / 2);
        this.hazards.forEach((item) => {
            this.enemies.filter((enemy) => enemy.hurtTime <= 0
                && !(enemy.hazardImmuneTypes || []).includes(item.type)
                && overlaps(enemy, item))
                .forEach((enemy) => this.damageEnemy(
                    enemy, item.damage, null, 0, 'Hazard damaged.', true
                ));
        });
    }

    collectCollectibles() {
        const player = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: this.gameData.player.size,
            height: this.gameData.player.size
        };
        this.collectibles = this.collectibles.filter((item) => {
            if (!overlaps(player, item)) return true;
            const flag = item.type === 'worldFlag' ? item.flagId
                : entityFlag(item.type, this.currentSceneId, item.id);
            this.runtimeSaveData.worldFlags[flag] = true;
            this.notifyOnce(`collectible:${this.currentSceneId}:${item.id}`,
                `Discovery: ${item.name || (item.type === 'key' ? 'Key' : 'World item')}.`, 'discovery');
            this.statusMessage = item.type === 'lore'
                ? `Discovered: ${item.name || 'Lore'}.`
                : `${item.name || (item.type === 'key' ? 'Key' : 'World item')} acquired.`;
            return false;
        });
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

    fireProjectile(charged = false) {
        const size = this.gameData.player.size;
        const direction = this.controller.facing === 'left' ? -1 : 1;
        const aimUp = Boolean(this.controller.isActionDown('up'));
        const missiles = this.runtimeSaveData?.selectedWeapon === 'missiles'
            && Boolean(this.runtimeSaveData?.abilities?.missiles);
        const originX = this.playerPosition.x + size / 2;
        const originY = this.playerPosition.y + size / 2;
        const defaultAim = aimUp ? { x: 0, y: -1 } : { x: direction, y: 0 };
        const target = this.findAimAssistTarget(originX, originY, defaultAim);
        const aim = target
            ? {
                x: (target.x + target.width / 2 - originX) / target.distance,
                y: (target.y + target.height / 2 - originY) / target.distance
            }
            : defaultAim;
        const assisted = Boolean(target);
        const width = aimUp ? (charged ? 10 : missiles ? 8 : 6) : (charged ? 24 : missiles ? 18 : 14);
        const height = aimUp ? (charged ? 24 : missiles ? 18 : 14) : (charged ? 10 : missiles ? 8 : 6);
        this.projectiles.push({
            x: assisted
                ? originX - width / 2
                : aimUp
                ? this.playerPosition.x + (size - width) / 2
                : this.playerPosition.x + (direction > 0 ? size : -width),
            y: assisted
                ? originY - height / 2
                : aimUp
                ? this.playerPosition.y - height
                : this.playerPosition.y + size * 0.42,
            width,
            height,
            velocityX: aim.x * (missiles ? 360 : 480),
            velocityY: aim.y * (missiles ? 360 : 480),
            damage: charged ? (missiles ? 4 : 2) : missiles ? 2 : 1,
            abilityId: missiles ? 'missiles' : null,
            charged,
            burnDuration: missiles ? 1000 : 0,
            slowDuration: charged && !missiles ? 1200 : 0,
            ruptureDuration: charged && missiles ? 1200 : 0,
            stunDuration: charged ? 700 : 0,
            areaRadius: charged ? 64 : 0,
            lifetime: 1100
        });
        this.statusMessage = `${charged
            ? (aimUp ? 'Charged area shot launched upward.' : 'Charged area shot launched.')
            : aimUp
                ? (missiles ? 'Missile launched upward.' : 'Pulse shot fired upward.')
                : (missiles ? 'Missile launched.' : 'Pulse shot fired.')}${assisted ? ' Aim assist acquired a target.' : ''}`;
    }

    findAimAssistTarget(originX, originY, preferredDirection) {
        const settings = this.runtimeSaveData?.settings?.aimAssist;
        if (!settings?.enabled) return null;
        const maximumDistance = Number(settings.range);
        const minimumDot = Math.cos(Number(settings.angleDegrees) * Math.PI / 180);
        const blockers = [
            ...(this.gameData.obstacles || []),
            ...this.breakableWalls,
            ...this.doors.filter((door) => !door.open && !door.hidden)
        ];
        const hasLineOfSight = (targetX, targetY, distance) => {
            const steps = Math.ceil(distance / 6);
            for (let step = 1; step < steps; step += 1) {
                const ratio = step / steps;
                const point = {
                    x: originX + (targetX - originX) * ratio - 1,
                    y: originY + (targetY - originY) * ratio - 1,
                    width: 2,
                    height: 2
                };
                if (blockers.some((blocker) => overlaps(point, blocker))) return false;
            }
            return true;
        };
        const candidates = [...this.enemies, ...this.bosses].map((target) => {
            const deltaX = target.x + target.width / 2 - originX;
            const deltaY = target.y + target.height / 2 - originY;
            const distance = Math.hypot(deltaX, deltaY);
            return {
                ...target,
                distance,
                dot: distance === 0 ? 1
                    : (deltaX * preferredDirection.x + deltaY * preferredDirection.y) / distance
            };
        });
        return candidates
            .filter((target) => target.distance > 0
                && target.distance <= maximumDistance
                && target.dot >= minimumDot
                && hasLineOfSight(target.x + target.width / 2, target.y + target.height / 2, target.distance))
            .sort((first, second) => first.distance - second.distance)[0] || null;
    }

    updateEnemies(seconds) {
        this.enemies.forEach((enemy) => {
            if (enemy.hurtTime > 0) {
                enemy.hurtTime = Math.max(0, enemy.hurtTime - seconds * 1000);
            }
            if (enemy.hurtStateTime > 0) {
                enemy.hurtStateTime = Math.max(0, enemy.hurtStateTime - seconds * 1000);
                if (enemy.hurtStateTime > 0) {
                    enemy.state = 'hurt';
                    return;
                }
            }
            if (enemy.state === 'hurt') {
                enemy.state = enemy.stateBeforeHurt || (enemy.patrol ? 'patrol' : 'idle');
            }
            if (enemy.knockbackTime > 0) {
                const knockbackElapsed = Math.min(enemy.knockbackTime, seconds * 1000);
                const nextX = enemy.x + enemy.knockbackVelocity * knockbackElapsed / 1000;
                const nextBounds = { x: nextX, y: enemy.y, width: enemy.width, height: enemy.height };
                const blocked = nextX < 0 || nextX + enemy.width > this.gameData.viewport.width
                    || this.gameData.obstacles.some((wall) => overlaps(nextBounds, wall));
                if (!blocked) enemy.x = nextX;
                enemy.knockbackTime = Math.max(0, enemy.knockbackTime - seconds * 1000);
                enemy.knockbackVelocity *= Math.max(0, 1 - seconds * 5);
            }
            if (enemy.burnTime > 0) {
                enemy.burnTime = Math.max(0, enemy.burnTime - seconds * 1000);
                enemy.burnTickRemaining -= seconds * 1000;
                if (enemy.burnTickRemaining <= 0 && enemy.burnTime > 0) {
                    enemy.burnTickRemaining = 500;
                    enemy.health -= 1;
                    this.addDamageIndicator(enemy, 1, '#ffab6b');
                    if (enemy.health <= 0) {
                        this.defeatEnemy(enemy, `${enemy.name || 'Enemy'} defeated by burn.`);
                        return;
                    }
                }
            }
            if (enemy.ruptureTime > 0) {
                enemy.ruptureTime = Math.max(0, enemy.ruptureTime - seconds * 1000);
                enemy.ruptureTickRemaining -= seconds * 1000;
                if (enemy.ruptureTickRemaining <= 0 && enemy.ruptureTime > 0) {
                    enemy.ruptureTickRemaining = 300;
                    enemy.health -= 1;
                    this.addDamageIndicator(enemy, 1, '#ff9ff1');
                    if (enemy.health <= 0) {
                        this.defeatEnemy(enemy, `${enemy.name || 'Enemy'} defeated by rupture.`);
                        return;
                    }
                }
            }
            if (enemy.slowTime > 0) {
                enemy.slowTime = Math.max(0, enemy.slowTime - seconds * 1000);
            }
            if (enemy.stunTime > 0) {
                enemy.stunTime = Math.max(0, enemy.stunTime - seconds * 1000);
                enemy.state = enemy.stunTime > 0 ? 'stunned'
                    : enemy.stateBeforeStun || (enemy.patrol ? 'patrol' : 'idle');
                return;
            }
            if (enemy.state === 'stunned') {
                enemy.state = enemy.stateBeforeStun || (enemy.patrol ? 'patrol' : 'idle');
            }
            if (enemy.aiMode === 'hunter') {
                this.updateHunterEnemy(enemy, seconds);
                return;
            }
            if (enemy.behavior === 'flyer') {
                enemy.state = 'pursue';
                this.updateFlyingEnemy(enemy, seconds);
                return;
            }
            if (enemy.behavior === 'shooter') {
                enemy.state = 'attack';
                this.updateShootingEnemy(enemy, seconds);
                return;
            }
            const patrol = enemy.patrol;
            enemy.state = patrol ? 'patrol' : 'idle';
            if (!patrol || seconds === 0) return;
            const speed = (enemy.speed ?? 48) * (enemy.slowTime > 0 ? 0.5 : 1);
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

    updateHunterEnemy(enemy, seconds) {
        const playerSize = this.gameData.player.size;
        const playerCenter = {
            x: this.playerPosition.x + playerSize / 2,
            y: this.playerPosition.y + playerSize / 2
        };
        const enemyCenter = {
            x: enemy.x + enemy.width / 2,
            y: enemy.y + enemy.height / 2
        };
        const deltaX = playerCenter.x - enemyCenter.x;
        const deltaY = playerCenter.y - enemyCenter.y;
        const distance = Math.hypot(deltaX, deltaY);
        const seesPlayer = distance <= (enemy.alertRange ?? 160)
            && this.hasLineOfSight(enemyCenter, playerCenter);

        if (enemy.state === 'idle' || enemy.state === 'patrol') {
            if (seesPlayer) {
                enemy.stateBeforeAlert = enemy.state;
                enemy.state = 'alert';
                enemy.alertTimeRemaining = enemy.alertDuration ?? 500;
            }
            return;
        }
        if (enemy.state === 'alert') {
            enemy.alertTimeRemaining = Math.max(0, enemy.alertTimeRemaining - seconds * 1000);
            if (enemy.alertTimeRemaining === 0) enemy.state = 'pursue';
            return;
        }
        if (enemy.state === 'attack') {
            if (distance > (enemy.attackRange ?? 32)) {
                enemy.state = 'pursue';
                return;
            }
            enemy.attackCooldownRemaining = Math.max(0,
                enemy.attackCooldownRemaining - seconds * 1000);
            if (enemy.attackCooldownRemaining === 0) {
                this.takeDamage(enemy.damage, enemyCenter.x);
                enemy.attackCooldownRemaining = enemy.attackCooldown ?? 1200;
            }
            return;
        }
        if (enemy.state !== 'pursue') return;
        if (distance <= (enemy.attackRange ?? 32)) {
            enemy.state = 'attack';
            enemy.attackCooldownRemaining = 0;
            return;
        }
        if (seconds === 0 || distance === 0) return;
        enemy.direction = deltaX < 0 ? -1 : 1;
        const speed = (enemy.pursueSpeed ?? enemy.speed ?? 72) * (enemy.slowTime > 0 ? 0.5 : 1);
        const movement = Math.min(distance - (enemy.attackRange ?? 32), speed * seconds);
        const nextX = enemy.x + Math.sign(deltaX) * movement;
        const nextBounds = { x: nextX, y: enemy.y, width: enemy.width, height: enemy.height };
        if (nextX >= 0 && nextX + enemy.width <= this.gameData.viewport.width
            && !this.gameData.obstacles.some((wall) => overlaps(nextBounds, wall))) {
            enemy.x = nextX;
        }
    }

    updateFlyingEnemy(enemy, seconds) {
        if (seconds === 0) return;
        const playerSize = this.gameData.player.size;
        const deltaX = this.playerPosition.x + playerSize / 2 - (enemy.x + enemy.width / 2);
        const deltaY = this.playerPosition.y + playerSize / 2 - (enemy.y + enemy.height / 2);
        const distance = Math.hypot(deltaX, deltaY);
        if (distance === 0) return;

        const speed = (enemy.speed ?? 72) * (enemy.slowTime > 0 ? 0.5 : 1);
        const travelDistance = Math.min(distance, speed * seconds);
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
                const breakableWall = this.breakableWalls.find((wall) => overlaps(projectile, wall));
                if (breakableWall) {
                    this.damageBreakableWall(breakableWall, projectile.damage);
                    return false;
                }
                if (this.gameData.obstacles.some((wall) => overlaps(projectile, wall))) return false;

                const enemy = this.enemies.find((candidate) => overlaps(projectile, candidate));
                if (enemy) {
                    if (projectile.areaRadius > 0) {
                        const origin = {
                            x: projectile.x + projectile.width / 2,
                            y: projectile.y + projectile.height / 2
                        };
                        this.enemies.filter((candidate) => {
                            const target = {
                                x: candidate.x + candidate.width / 2,
                                y: candidate.y + candidate.height / 2
                            };
                            return Math.hypot(target.x - origin.x, target.y - origin.y) <= projectile.areaRadius
                                && this.hasLineOfSight(origin, target);
                        }).forEach((candidate) => {
                            const hit = this.damageEnemy(candidate, projectile.damage,
                                projectile.abilityId, projectile.stunDuration || 0, 'Charged blast hit.',
                                false, origin.x);
                            if (hit) this.applyEnemyProjectileEffects(candidate, projectile);
                        });
                        this.bosses.filter((candidate) => {
                            const target = {
                                x: candidate.x + candidate.width / 2,
                                y: candidate.y + candidate.height / 2
                            };
                            return Math.hypot(target.x - origin.x, target.y - origin.y) <= projectile.areaRadius
                                && this.hasLineOfSight(origin, target);
                        }).forEach((candidate) => this.damageBoss(candidate, projectile.damage));
                    } else {
                        const hit = this.damageEnemy(enemy, projectile.damage, projectile.abilityId,
                            projectile.stunDuration || 0, 'Crawler hit.', false,
                            projectile.x + projectile.width / 2);
                        if (hit) this.applyEnemyProjectileEffects(enemy, projectile);
                    }
                    return false;
                }

                const boss = this.bosses.find((candidate) => overlaps(projectile, candidate));
                if (boss) {
                    this.damageBoss(boss, projectile.damage);
                    return false;
                }

                const item = this.switches.find((candidate) => !candidate.active && overlaps(projectile, candidate));
                if (item) {
                    if (projectile.abilityId !== item.abilityId) {
                        this.statusMessage = `${item.name || 'Relay'} requires the ${item.abilityId} upgrade.`;
                    } else {
                        this.activateSwitch(item);
                    }
                    return false;
                }

                const door = this.doors.find((candidate) => !candidate.open && !candidate.hidden
                    && overlaps(projectile, candidate));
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
                    const requiredPlate = this.pressurePlates.find(
                        (plate) => plate.id === door.requiresPressurePlateId
                    );
                    if (door.requiresPressurePlateId && !requiredPlate?.active) {
                        this.statusMessage = 'Bulkhead locked. Add enough weight to its pressure plate.';
                        return false;
                    }
                    if (door.requiresFlag && !this.runtimeSaveData.worldFlags[door.requiresFlag]) {
                        this.statusMessage = `Bulkhead locked. Find ${door.requiresFlag}.`;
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
            if (upgrade.maxHealthIncrease !== undefined) {
                this.maxHealth += Number(upgrade.maxHealthIncrease);
                this.health = this.maxHealth;
                this.runtimeSaveData.maxHealth = this.maxHealth;
                this.runtimeSaveData.health = this.health;
            }
            if (upgrade.abilityId === 'missiles') this.runtimeSaveData.selectedWeapon = 'missiles';
            this.syncControllerAbilities();
            this.notifyOnce(`ability:${upgrade.abilityId}`, `Objective updated: ${upgrade.name || upgrade.abilityId} acquired.`, 'objective');
            if (upgrade.abilityId === 'doubleJump') {
                this.statusMessage = `${upgrade.name || 'Double Jump'} acquired! Jump again in midair.`;
            } else if (upgrade.abilityId === 'missiles') {
                this.statusMessage = `${upgrade.name || 'Missiles'} acquired! Fire with X or J.`;
            } else if (upgrade.maxHealthIncrease !== undefined) {
                this.statusMessage = `${upgrade.name || 'Health Tank'} acquired! Max health increased to ${this.maxHealth}.`;
            } else {
                this.statusMessage = `${upgrade.name || upgrade.abilityId} acquired!`;
            }
            this.playAudioCue('upgrade.acquire', null, 'sfx', 0.9);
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
        const difficulty = this.runtimeSaveData?.settings?.gameplay?.difficulty || 'normal';
        const multiplier = { easy: 0.75, normal: 1, hard: 1.5 }[difficulty] || 1;
        const damage = Math.max(1, Math.round((Number(amount) || 1) * multiplier));
        this.health = Math.max(0, this.health - damage);
        this.playAudioCue('player.hurt', null, 'sfx', 0.9);
        this.addDamageIndicator({
            x: this.playerPosition.x + this.gameData.player.size / 2,
            y: this.playerPosition.y
        }, damage, '#ff9292');
        if (!this.runtimeSaveData?.settings?.accessibility?.reducedMotion
            && this.runtimeSaveData?.settings?.accessibility?.screenShake) {
            this.cameraShakeTime = 140;
            this.cameraShakeStrength = Math.max(2, Math.min(8, damage * 2));
        }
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
            this.resetDeathScopedProgress();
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
            this.statusMessage = this.localizeText('status.playerHurt', {
                health: this.health,
                maxHealth: this.maxHealth
            }, `Ouch! ${this.health}/${this.maxHealth} HP. Find a heart pickup.`);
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
        const door = this.doors.find((candidate) => candidate.open && !candidate.hidden
            && overlaps(player, candidate));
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
        this.context = syncCanvasSize(this.canvas, this.gameData, this.controllerMode);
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

    getCameraOffset() {
        const { viewport, player } = this.gameData;
        const view = this.gameData.camera || viewport;
        const playerBounds = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: player.size,
            height: player.size
        };
        const cameraLock = this.cameraLocks?.find((lock) => overlaps(playerBounds, lock));
        const baseOffset = cameraLock
            ? { x: cameraLock.cameraX, y: cameraLock.cameraY }
            : {
            x: Math.max(0, Math.min(viewport.width - view.width,
                this.playerPosition.x + player.size / 2 - view.width / 2)),
            y: Math.max(0, Math.min(viewport.height - view.height,
                this.playerPosition.y + player.size / 2 - view.height / 2))
        };
        if (this.cameraShakeTime <= 0 || this.cameraShakeStrength <= 0) return baseOffset;
        const shakeX = (Math.random() * 2 - 1) * this.cameraShakeStrength;
        const shakeY = (Math.random() * 2 - 1) * this.cameraShakeStrength;
        return {
            x: Math.max(0, Math.min(viewport.width - view.width, baseOffset.x + shakeX)),
            y: Math.max(0, Math.min(viewport.height - view.height, baseOffset.y + shakeY))
        };
    }

    renderPlatformer() {
        const context = this.context;
        const { viewport, player, palette } = this.gameData;
        const view = this.gameData.camera || viewport;
        const camera = this.getCameraOffset();
        this.cameraX = camera.x;
        this.cameraY = camera.y;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, view.width, view.height);
        context.fillStyle = palette.background;
        context.fillRect(0, 0, view.width, view.height);
        context.setTransform(1, 0, 0, 1, -this.cameraX, -this.cameraY);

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

        this.breakableWalls.forEach((wall) => {
            context.fillStyle = '#795948';
            context.fillRect(wall.x, wall.y, wall.width, wall.height);
            context.strokeStyle = '#edb06f';
            context.lineWidth = 2;
            context.strokeRect(wall.x + 1, wall.y + 1, wall.width - 2, wall.height - 2);
            context.fillStyle = '#f2d2a3';
            context.fillRect(wall.x + 4, wall.y + 4, wall.width - 8, 3);
            context.fillStyle = '#2c2430';
            context.fillRect(wall.x, wall.y - 7, wall.width, 4);
            context.fillStyle = '#ffb56e';
            context.fillRect(wall.x, wall.y - 7, wall.width * wall.currentHealth / wall.health, 4);
        });

        (this.oneWayPlatforms || []).forEach((platform) => {
            context.fillStyle = '#7cbcae';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#c4f2dc';
            context.fillRect(platform.x, platform.y, platform.width, 2);
        });
        (this.gameData.entities.slopes || []).forEach((slope) => {
            context.fillStyle = '#8b9b75';
            context.beginPath();
            if (slope.direction === 'risingRight') {
                context.moveTo(slope.x, slope.y + slope.height);
                context.lineTo(slope.x + slope.width, slope.y);
                context.lineTo(slope.x + slope.width, slope.y + slope.height);
            } else {
                context.moveTo(slope.x, slope.y);
                context.lineTo(slope.x, slope.y + slope.height);
                context.lineTo(slope.x + slope.width, slope.y + slope.height);
            }
            context.closePath();
            context.fill();
        });
        (this.specialPlatforms || []).forEach((platform) => {
            context.fillStyle = platform.type === 'bounce' ? '#d88be8' : '#e1ae61';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#fff0bd';
            context.fillRect(platform.x + 4, platform.y + 2, platform.width - 8, 2);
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
            if (enemy.shielded) {
                context.fillStyle = 'rgba(126, 202, 255, 0.8)';
                context.fillRect(enemy.x - 3, enemy.y - 3, enemy.width + 6, 3);
                context.fillRect(enemy.x - 3, enemy.y + enemy.height, enemy.width + 6, 3);
                context.fillRect(enemy.x - 3, enemy.y, 3, enemy.height);
                context.fillRect(enemy.x + enemy.width, enemy.y, 3, enemy.height);
            }
            if (enemy.burnTime > 0) {
                context.strokeStyle = '#ff9b59';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            } else if (enemy.ruptureTime > 0) {
                context.strokeStyle = '#ff9ff1';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            } else if (enemy.slowTime > 0) {
                context.strokeStyle = '#8edaff';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            }
        });

        this.bosses.forEach((boss) => {
            const preparing = boss.telegraphTimeRemaining > 0;
            context.fillStyle = preparing ? '#ffb36b' : boss.phase > 1 ? '#aa6dce' : '#db5e6b';
            context.fillRect(boss.x, boss.y + 8, boss.width, boss.height - 8);
            context.fillStyle = preparing ? '#ffe4aa' : boss.phase > 1 ? '#704b9c' : '#873b56';
            context.fillRect(boss.x + 7, boss.y + 3, boss.width - 14, 14);
            context.fillStyle = '#fff4df';
            context.fillRect(boss.x + boss.width / 2 - 3, boss.y + 9, 6, 6);
            context.fillStyle = '#43293f';
            context.fillRect(boss.x + 8, boss.y + boss.height - 4, 10, 4);
            context.fillRect(boss.x + boss.width - 18, boss.y + boss.height - 4, 10, 4);
            context.fillStyle = '#261e2b';
            context.fillRect(boss.x, boss.y - 12, boss.width, 6);
            context.fillStyle = '#ff6f79';
            context.fillRect(boss.x, boss.y - 12, boss.width * Math.max(0, boss.health / boss.maxHealth), 6);
            context.fillStyle = '#fff0d6';
            context.font = 'bold 9px monospace';
            context.fillText(`${boss.name || 'BOSS'} P${boss.phase}`, boss.x, boss.y - 17);
            if (preparing) {
                context.strokeStyle = '#ffd587';
                context.lineWidth = 2;
                context.strokeRect(boss.x - 4, boss.y - 4, boss.width + 8, boss.height + 8);
            }
        });

        this.damageIndicators.forEach((indicator) => {
            context.globalAlpha = Math.min(1, indicator.remaining / 180);
            context.fillStyle = indicator.color;
            context.font = 'bold 12px monospace';
            context.fillText(indicator.text, indicator.x, indicator.y);
        });
        context.globalAlpha = 1;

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
        this.pressurePlates.forEach((plate) => {
            context.fillStyle = plate.active ? '#8df4bc' : '#87929d';
            context.fillRect(plate.x, plate.y, plate.width, plate.height);
            context.fillStyle = plate.active ? '#d9ffab' : '#bdc6cc';
            context.fillRect(plate.x + 2, plate.y, plate.width - 4, 2);
        });
        this.pushableObjects.forEach((object) => {
            context.fillStyle = '#b27d54';
            context.fillRect(object.x, object.y, object.width, object.height);
            context.strokeStyle = '#e2b77f';
            context.strokeRect(object.x + 2, object.y + 2, object.width - 4, object.height - 4);
        });

        this.doors.forEach((door) => {
            if (door.hidden) return;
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

        this.saveStations.forEach((station) => {
            context.fillStyle = station.active ? '#8effcf' : '#587b9b';
            context.fillRect(station.x, station.y, station.width, station.height);
            context.fillStyle = '#d7fff1';
            context.fillRect(station.x + 5, station.y + 5, station.width - 10, 4);
            context.fillStyle = '#102331';
            context.font = '8px monospace';
            context.fillText('SAVE', station.x + 4, station.y + station.height - 5);
        });
        this.upgradeStations.forEach((station) => {
            context.fillStyle = station.active ? '#8effcf' : '#9a77d8';
            context.fillRect(station.x, station.y, station.width, station.height);
            context.fillStyle = '#f1dcff';
            context.fillRect(station.x + 5, station.y + 5, station.width - 10, 4);
            context.font = '8px monospace';
            context.fillText(station.active ? 'READY' : 'UPGRADE', station.x - 4, station.y + station.height + 10);
        });
        (this.interactables || []).forEach((item) => {
            context.fillStyle = item.type === 'terminal' ? '#4b98a8' : '#9a845b';
            context.fillRect(item.x, item.y, item.width, item.height);
            context.strokeStyle = '#d7fff1';
            context.strokeRect(item.x, item.y, item.width, item.height);
            context.fillStyle = '#ffffff';
            context.font = '8px monospace';
            context.fillText(item.type === 'terminal' ? 'TERM' : 'SIGN', item.x, item.y - 4);
        });
        this.grapplePoints.forEach((point) => {
            const grappled = this.controller.grappleTarget
                && this.controller.grappleTarget.x >= point.x
                && this.controller.grappleTarget.x <= point.x + point.width
                && this.controller.grappleTarget.y >= point.y
                && this.controller.grappleTarget.y <= point.y + point.height;
            context.fillStyle = grappled ? '#ffe18a' : '#9d8bce';
            context.beginPath();
            context.arc(point.x + point.width / 2, point.y + point.height / 2, 7, 0, Math.PI * 2);
            context.fill();
            context.fillStyle = '#f6edff';
            context.beginPath();
            context.arc(point.x + point.width / 2, point.y + point.height / 2, 2, 0, Math.PI * 2);
            context.fill();
        });
        this.collectibles.forEach((item) => {
            context.fillStyle = item.type === 'key' ? '#ffd16e' : item.type === 'lore' ? '#90c8ff' : '#9fe6aa';
            context.fillRect(item.x + 3, item.y + 3, item.width - 6, item.height - 6);
            context.fillStyle = '#172739';
            context.font = 'bold 9px monospace';
            context.fillText(item.type === 'key' ? 'K' : item.type === 'lore' ? 'i' : '!',
                item.x + 6, item.y + item.height - 5);
        });

        this.hazards.forEach((hazard) => {
            context.fillStyle = hazard.type === 'heat' ? '#f07848' : hazard.type === 'laser' ? '#f14d73' : '#db6570';
            context.fillRect(hazard.x, hazard.y, hazard.width, hazard.height);
            context.fillStyle = '#ffd2a8';
            if (hazard.type === 'spikes') {
                for (let x = hazard.x; x < hazard.x + hazard.width; x += 12) {
                    context.beginPath();
                    context.moveTo(x, hazard.y + hazard.height);
                    context.lineTo(x + 6, hazard.y);
                    context.lineTo(x + 12, hazard.y + hazard.height);
                    context.fill();
                }
            } else {
                context.fillRect(hazard.x, hazard.y, hazard.width, Math.min(3, hazard.height));
            }
        });

        this.movingPlatforms.forEach((platform) => {
            context.fillStyle = '#64aab3';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#c4f2dc';
            context.fillRect(platform.x, platform.y, platform.width, 2);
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

        this.activeZones.forEach((zone) => {
            if (zone.type === 'water') {
                context.fillStyle = 'rgba(57, 145, 202, 0.26)';
                context.fillRect(zone.x, zone.y, zone.width, zone.height);
            }
        });
        const accessibility = this.getAccessibilitySnapshot();
        if (this.activeZones.some((zone) => zone.type === 'darkness')
            && accessibility.useAnimatedDarkness
            && context.createRadialGradient) {
            context.setTransform(1, 0, 0, 1, 0, 0);
            const lightX = this.playerPosition.x - this.cameraX + player.size / 2;
            const lightY = this.playerPosition.y - this.cameraY + player.size / 2;
            const darkness = context.createRadialGradient(lightX, lightY, 20, lightX, lightY, 170);
            darkness.addColorStop(0, 'rgba(5, 9, 18, 0)');
            darkness.addColorStop(1, 'rgba(5, 9, 18, 0.92)');
            context.fillStyle = darkness;
            context.fillRect(0, 0, view.width, view.height);
            context.setTransform(1, 0, 0, 1, -this.cameraX, -this.cameraY);
        }

        const blinking = accessibility.useInvulnerabilityBlink
            && this.invulnerabilityTime > 0 && Math.floor(this.invulnerabilityTime / 70) % 2 === 0;
        if (!blinking) {
            const facingRight = this.controller.facing !== 'left';
            const lookingUp = this.controller.isActionDown('up');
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
        if (this.meleeActiveTime > 0) {
            context.fillStyle = 'rgba(255, 213, 135, 0.8)';
            const slashX = this.controller.facing === 'left'
                ? this.playerPosition.x - 34
                : this.playerPosition.x + player.size;
            context.fillRect(slashX, this.playerPosition.y + (player.size - 22) / 2, 34, 22);
        }

        context.setTransform(1, 0, 0, 1, 0, 0);
        const highContrast = Boolean(accessibility.highContrast);
        context.fillStyle = accessibility.palette.hudTopBackground;
        context.fillRect(0, 0, view.width, 58);
        context.fillStyle = highContrast ? '#ffffff' : '#d7e9ec';
        context.font = 'bold 15px monospace';
        context.fillText(this.gameData.meta.name.toUpperCase(), 16, 23);
        context.font = '11px monospace';
        context.fillStyle = highContrast ? '#ffffff' : '#85a5ad';
        context.fillText(this.gameData.meta.description, 16, 42);
        context.font = 'bold 15px monospace';
        context.fillStyle = highContrast ? '#ffffff' : '#f0d7b1';
        context.fillText('VITALS', view.width - 190, 22);
        context.fillStyle = highContrast ? '#ffcf00' : '#ff8b79';
        context.fillText(`${'♥ '.repeat(this.health)}${'♡ '.repeat(Math.max(0, this.maxHealth - this.health))}`, view.width - 190, 44);
        context.fillStyle = highContrast ? '#ffffff' : '#78949c';
        context.font = '10px monospace';
        context.fillText('ROOM', view.width - 64, 20);
        context.fillStyle = highContrast ? '#ffffff' : '#b4d7d4';
        context.font = 'bold 12px monospace';
        context.fillText(`${this.projectData.scenes.findIndex((scene) => scene.id === this.currentSceneId) + 1} / ${this.projectData.scenes.length}`, view.width - 64, 40);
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
        context.fillStyle = this.runtimeSaveData?.selectedWeapon === 'missiles' ? '#ffad70' : '#85e8d0';
        context.font = 'bold 10px monospace';
        context.fillText(`WEAPON: ${this.runtimeSaveData?.selectedWeapon === 'missiles' ? 'MISSILES' : 'PULSE'}`,
            16, 96);
        if (this.controller.chargeHeld) {
            context.fillStyle = '#ffd587';
            context.font = 'bold 10px monospace';
            context.fillText(`CHARGING ${Math.min(100, Math.floor(this.controller.chargeElapsed / 6))}%`,
                16, 108);
        }
        if (this.activeZones.some((zone) => zone.type === 'water')) {
            context.fillStyle = '#86d9ff';
            context.font = 'bold 10px monospace';
            context.fillText('UNDERWATER', view.width - 115, 74);
        } else if (this.activeZones.some((zone) => zone.type === 'lowGravity')) {
            context.fillStyle = '#d3c7ff';
            context.font = 'bold 10px monospace';
            context.fillText('LOW GRAVITY', view.width - 115, 74);
        }

        context.fillStyle = accessibility.palette.hudBottomBackground;
        context.fillRect(0, view.height - 25, view.width, 25);
        context.fillStyle = highContrast ? accessibility.palette.hudBottomText
            : this.statusMessage.startsWith('Ouch') ? '#ffae9f' : '#a9c5c6';
        context.font = '11px monospace';
        context.fillText(this.statusMessage, 14, view.height - 9);

        if (this.mapVisible) {
            const { rooms, connections } = this.getRoomMap();
            const panelWidth = Math.min(420, view.width - 40);
            const panelHeight = Math.min(250, view.height - 100);
            const panelX = (view.width - panelWidth) / 2;
            const panelY = 62;
            context.fillStyle = highContrast ? '#000000' : 'rgba(5, 12, 21, 0.94)';
            context.fillRect(panelX, panelY, panelWidth, panelHeight);
            context.strokeStyle = highContrast ? '#ffffff' : '#64cfb2';
            context.strokeRect(panelX, panelY, panelWidth, panelHeight);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 15px monospace';
            context.fillText('EXPLORED ROOMS', panelX + 16, panelY + 25);
            context.font = '12px monospace';
            rooms.forEach((room, index) => {
                context.fillStyle = room.isCurrent ? '#8effcf' : room.isVisited ? '#b4d7d4' : '#637b88';
                context.fillText(`${room.isCurrent ? '▶ ' : room.isVisited ? '  ' : '? '}${room.name}`,
                    panelX + 18, panelY + 52 + index * 19);
                room.markers.forEach((marker, markerIndex) => {
                    context.fillStyle = '#ffc37c';
                    context.fillText(`  • ${marker.label}`, panelX + 28,
                        panelY + 66 + (index + markerIndex) * 19);
                });
            });
            context.fillStyle = '#85a5ad';
            context.font = '10px monospace';
            context.fillText(`${connections.length} known room connection${connections.length === 1 ? '' : 's'} · press MAP to close`,
                panelX + 16, panelY + panelHeight - 14);
        }

        if (this.progressionVisible) {
            const progression = this.getProgressionSummary();
            const panelWidth = Math.min(420, view.width - 40);
            const panelHeight = Math.min(300, view.height - 100);
            const panelX = (view.width - panelWidth) / 2;
            const panelY = 62;
            context.fillStyle = highContrast ? '#000000' : 'rgba(5, 12, 21, 0.96)';
            context.fillRect(panelX, panelY, panelWidth, panelHeight);
            context.strokeStyle = highContrast ? '#ffffff' : '#b7a5ff';
            context.strokeRect(panelX, panelY, panelWidth, panelHeight);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 15px monospace';
            context.fillText('PROGRESSION', panelX + 16, panelY + 25);
            context.font = '11px monospace';
            context.fillStyle = '#b4d7d4';
            context.fillText(`HEALTH ${progression.health.current}/${progression.health.maximum}   ROOMS ${progression.visitedRooms}`,
                panelX + 16, panelY + 48);
            context.fillStyle = '#b7a5ff';
            context.fillText(`ABILITIES (${progression.abilities.length})`, panelX + 16, panelY + 72);
            const visibleAbilities = progression.abilities.slice(0, 5);
            visibleAbilities.forEach((ability, index) => {
                context.fillStyle = '#d7e9ec';
                context.fillText(`• ${ability.toUpperCase()}`, panelX + 22, panelY + 91 + index * 16);
            });
            context.fillStyle = '#ffc37c';
            const milestonesY = panelY + 104 + visibleAbilities.length * 16;
            context.fillText(`MILESTONES (${progression.milestones.length})`, panelX + 16, milestonesY);
            const visibleMilestones = progression.milestones.slice(0, 5);
            visibleMilestones.forEach((milestone, index) => {
                context.fillStyle = '#d7e9ec';
                context.fillText(`• ${milestone}`, panelX + 22, milestonesY + 19 + index * 15);
            });
            context.fillStyle = '#85a5ad';
            context.font = '10px monospace';
            context.fillText('Press PROGRESS to close', panelX + 16, panelY + panelHeight - 14);
        }

        context.strokeStyle = highContrast ? '#ffffff' : palette.border;
        context.strokeRect(0.5, 0.5, view.width - 1, view.height - 1);
        if (this.hasWon) {
            context.fillStyle = 'rgba(8, 17, 28, 0.82)';
            context.fillRect(0, 58, view.width, view.height - 83);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 24px monospace';
            context.fillText('ROOM CLEARED', view.width / 2 - 94, view.height / 2);
        }
    }
}
