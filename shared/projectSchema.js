import { normalizeLevelData, validateLevelData } from './levelSchema.js';
import { DEFAULT_KEY_BINDINGS, normalizeKeyBindings } from './keyBindings.js';

const PROJECT_VERSION = 1;
const SAVE_VERSION = 1;
const VALID_DIRECTIONS = new Set(['up', 'down', 'left', 'right']);
const DEFAULT_ACCESSIBILITY_SETTINGS = Object.freeze({
  reducedMotion: false,
  reduceFlashes: false,
  highContrast: false
});
const DEFAULT_AIM_ASSIST_SETTINGS = Object.freeze({
  enabled: false,
  angleDegrees: 18,
  range: 320
});

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasProjectShape(data) {
  return isObject(data) && ('projectVersion' in data || 'scenes' in data);
}

function slugify(value) {
  return String(value || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
}

function defaultEntryPoint(level) {
  return {
    id: 'start',
    name: 'Start',
    x: level.player.x,
    y: level.player.y,
    direction: 'down'
  };
}

function validateScene(scene, index) {
  const errors = [];
  const prefix = `scenes[${index}]`;
  if (!isObject(scene)) return [`${prefix} must be an object.`];
  if (typeof scene.id !== 'string' || !scene.id.trim()) errors.push(`${prefix}.id must be a non-empty string.`);
  if (typeof scene.name !== 'string' || !scene.name.trim()) errors.push(`${prefix}.name must be a non-empty string.`);
  if (!isObject(scene.level)) {
    errors.push(`${prefix}.level must be a level object.`);
    return errors;
  }

  validateLevelData(scene.level).forEach((error) => errors.push(`${prefix}.level: ${error}`));
  const controller = scene.controller ?? { type: 'topDown' };
  if (!isObject(controller)) {
    errors.push(`${prefix}.controller must be an object.`);
  } else {
    if (!['topDown', 'platformer'].includes(controller.type ?? 'topDown')) {
      errors.push(`${prefix}.controller.type must be topDown or platformer.`);
    }
    if ((controller.type ?? 'topDown') === 'platformer') {
      [['gravity', controller.gravity ?? 1400], ['jumpSpeed', controller.jumpSpeed ?? 520],
        ['coyoteTime', controller.coyoteTime ?? 100], ['maxFallSpeedWhileSliding', controller.maxFallSpeedWhileSliding ?? 160],
        ['dashSpeed', controller.dashSpeed ?? 460], ['dashDuration', controller.dashDuration ?? 140],
        ['dashCooldown', controller.dashCooldown ?? 450]].forEach(([field, value]) => {
        if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
          errors.push(`${prefix}.controller.${field} must be a positive number.`);
        }
      });
      ['groundAcceleration', 'airAcceleration', 'groundDeceleration', 'airDeceleration'].forEach((field) => {
        if (controller[field] !== undefined
          && (!Number.isFinite(Number(controller[field])) || Number(controller[field]) < 0)) {
          errors.push(`${prefix}.controller.${field} must be a non-negative number.`);
        }
      });
      if (controller.jumpCutMultiplier !== undefined
        && (!Number.isFinite(Number(controller.jumpCutMultiplier))
          || Number(controller.jumpCutMultiplier) < 0 || Number(controller.jumpCutMultiplier) > 1)) {
        errors.push(`${prefix}.controller.jumpCutMultiplier must be between zero and one.`);
      }
    }
  }
  if (scene.entryPoints !== undefined && !Array.isArray(scene.entryPoints)) {
    errors.push(`${prefix}.entryPoints must be an array.`);
    return errors;
  }

  const level = scene.level;
  const player = level.player || {};
  const viewport = level.viewport || {};
  const entryPoints = scene.entryPoints ?? [defaultEntryPoint({
    player: {
      x: Number(player.x ?? 64),
      y: Number(player.y ?? 64)
    }
  })];
  if (entryPoints.length === 0) errors.push(`${prefix} must define at least one entry point.`);
  const entryPointIds = new Set();
  entryPoints.forEach((entryPoint, entryIndex) => {
    const entryPrefix = `${prefix}.entryPoints[${entryIndex}]`;
    if (!isObject(entryPoint)) {
      errors.push(`${entryPrefix} must be an object.`);
      return;
    }
    if (typeof entryPoint.id !== 'string' || !entryPoint.id.trim()) {
      errors.push(`${entryPrefix}.id must be a non-empty string.`);
    } else if (entryPointIds.has(entryPoint.id)) {
      errors.push(`${entryPrefix}.id must be unique within its scene.`);
    } else {
      entryPointIds.add(entryPoint.id);
    }
    if (!Number.isFinite(Number(entryPoint.x)) || !Number.isFinite(Number(entryPoint.y))) {
      errors.push(`${entryPrefix} coordinates must be finite numbers.`);
    } else {
      const playerSize = Number(player.size ?? 24);
      if (Number(entryPoint.x) < 0 || Number(entryPoint.y) < 0
        || Number(entryPoint.x) + playerSize > Number(viewport.width ?? 720)
        || Number(entryPoint.y) + playerSize > Number(viewport.height ?? 420)) {
        errors.push(`${entryPrefix} must place the player inside the viewport.`);
      }
    }
    if (entryPoint.direction !== undefined && !VALID_DIRECTIONS.has(entryPoint.direction)) {
      errors.push(`${entryPrefix}.direction must be up, down, left, or right.`);
    }
  });

  if (scene.transitions !== undefined && !Array.isArray(scene.transitions)) {
    errors.push(`${prefix}.transitions must be an array.`);
    return errors;
  }
  const transitionIds = new Set();
  (scene.transitions || []).forEach((transition, transitionIndex) => {
    const transitionPrefix = `${prefix}.transitions[${transitionIndex}]`;
    if (!isObject(transition)) {
      errors.push(`${transitionPrefix} must be an object.`);
      return;
    }
    if (typeof transition.id !== 'string' || !transition.id.trim()) {
      errors.push(`${transitionPrefix}.id must be a non-empty string.`);
    } else if (transitionIds.has(transition.id)) {
      errors.push(`${transitionPrefix}.id must be unique within its scene.`);
    } else {
      transitionIds.add(transition.id);
    }
    const trigger = transition.trigger || {};
    if (trigger.type !== 'overlap') errors.push(`${transitionPrefix}.trigger.type must be overlap.`);
    ['x', 'y', 'width', 'height'].forEach((field) => {
      if (!Number.isFinite(Number(trigger[field]))) {
        errors.push(`${transitionPrefix}.trigger.${field} must be a finite number.`);
      }
    });
    if (Number(trigger.x) < 0 || Number(trigger.y) < 0
      || Number(trigger.width) <= 0 || Number(trigger.height) <= 0
      || Number(trigger.x) + Number(trigger.width) > Number(viewport.width ?? 720)
      || Number(trigger.y) + Number(trigger.height) > Number(viewport.height ?? 420)) {
      errors.push(`${transitionPrefix}.trigger must be a positive rectangle inside the viewport.`);
    }
    const action = transition.action || {};
    if (action.type !== 'changeScene') errors.push(`${transitionPrefix}.action.type must be changeScene.`);
    if (typeof action.sceneId !== 'string' || !action.sceneId.trim()) {
      errors.push(`${transitionPrefix}.action.sceneId must be a non-empty scene ID.`);
    } else if (action.sceneId === scene.id) {
      errors.push(`${transitionPrefix} cannot transition back into its own scene.`);
    }
    if (typeof action.entryPointId !== 'string' || !action.entryPointId.trim()) {
      errors.push(`${transitionPrefix}.action.entryPointId must be a non-empty entry point ID.`);
    }
  });
  return errors;
}

export function validateProjectData(data) {
  if (!isObject(data)) return ['Project data must be an object.'];
  if (!hasProjectShape(data)) return validateLevelData(data);

  const errors = [];
  if (Number(data.projectVersion) !== PROJECT_VERSION) {
    errors.push(`Unsupported project schema version: ${data.projectVersion}.`);
  }
  if (typeof data.id !== 'string' || !data.id.trim()) errors.push('Project id must be a non-empty string.');
  if (typeof data.name !== 'string' || !data.name.trim()) errors.push('Project name must be a non-empty string.');
  if (!Array.isArray(data.scenes) || data.scenes.length === 0) {
    errors.push('Project must contain at least one scene.');
    return errors;
  }

  const sceneIds = new Set();
  data.scenes.forEach((scene, index) => {
    errors.push(...validateScene(scene, index));
    if (isObject(scene) && typeof scene.id === 'string' && scene.id.trim()) {
      if (sceneIds.has(scene.id)) errors.push(`Scene id "${scene.id}" must be unique within the project.`);
      sceneIds.add(scene.id);
    }
  });
  if (typeof data.startSceneId !== 'string' || !sceneIds.has(data.startSceneId)) {
    errors.push('startSceneId must reference a scene in the project.');
  }
  data.scenes.forEach((scene, sceneIndex) => {
    if (!isObject(scene) || !Array.isArray(scene.transitions)) return;
    scene.transitions.forEach((transition, transitionIndex) => {
      if (!isObject(transition) || !isObject(transition.action)) return;
      const targetScene = data.scenes.find((candidate) => candidate?.id === transition.action.sceneId);
      if (!targetScene) {
        errors.push(`scenes[${sceneIndex}].transitions[${transitionIndex}] targets a scene that does not exist.`);
        return;
      }
      const targetEntryPoints = targetScene.entryPoints || [{ id: 'start' }];
      if (!targetEntryPoints.some((entryPoint) => entryPoint.id === transition.action.entryPointId)) {
        errors.push(`scenes[${sceneIndex}].transitions[${transitionIndex}] targets an entry point that does not exist.`);
      }
    });
  });
  data.scenes.forEach((scene, sceneIndex) => {
    if (!isObject(scene) || !isObject(scene.level?.entities) || !Array.isArray(scene.level.entities.doors)) return;
    scene.level.entities.doors.forEach((door, doorIndex) => {
      if (!isObject(door) || typeof door.targetSceneId !== 'string') return;
      const targetScene = data.scenes.find((candidate) => candidate?.id === door.targetSceneId);
      if (!targetScene) {
        errors.push(`scenes[${sceneIndex}].level.entities.doors[${doorIndex}] targets a scene that does not exist.`);
        return;
      }
      if (!targetScene.entryPoints?.some((entryPoint) => entryPoint.id === door.targetEntryPointId)) {
        errors.push(`scenes[${sceneIndex}].level.entities.doors[${doorIndex}] targets an entry point that does not exist.`);
      }
    });
  });
  return errors;
}

export function createProjectFromLevel(levelData, options = {}) {
  const level = normalizeLevelData(levelData);
  const sceneId = options.sceneId || 'main';
  const entryPoint = defaultEntryPoint(level);
  return {
    projectVersion: PROJECT_VERSION,
    id: options.id || `${slugify(level.meta.name)}-project`,
    name: options.name || level.meta.name,
    startSceneId: sceneId,
    scenes: [{
      id: sceneId,
      name: level.meta.name,
      level,
      controller: { type: 'topDown' },
      entryPoints: [entryPoint],
      transitions: []
    }]
  };
}

export function normalizeProjectData(data) {
  if (!hasProjectShape(data)) return createProjectFromLevel(data);

  const errors = validateProjectData(data);
  if (errors.length) throw new Error(errors.join(' '));

  const scenes = data.scenes.map((scene) => {
    const level = normalizeLevelData(scene.level);
    return {
      ...scene,
      name: scene.name.trim(),
      level,
      controller: scene.controller?.type === 'platformer'
        ? {
          ...scene.controller,
          type: 'platformer',
          gravity: Number(scene.controller.gravity ?? 1400),
            jumpSpeed: Number(scene.controller.jumpSpeed ?? 520),
            coyoteTime: Number(scene.controller.coyoteTime ?? 100),
            jumpCutMultiplier: Number(scene.controller.jumpCutMultiplier ?? 0.5)
        }
        : { type: 'topDown' },
      transitions: (scene.transitions || []).map((transition) => ({
        ...transition,
        trigger: { ...transition.trigger },
        action: { ...transition.action }
      })),
      entryPoints: (scene.entryPoints ?? [defaultEntryPoint(level)]).map((entryPoint) => ({
        ...entryPoint,
        name: entryPoint.name || entryPoint.id,
        x: Number(entryPoint.x),
        y: Number(entryPoint.y),
        direction: entryPoint.direction || 'down'
      }))
    };
  });

  return {
    ...data,
    projectVersion: PROJECT_VERSION,
    id: data.id.trim(),
    name: data.name.trim(),
    startSceneId: data.startSceneId,
    scenes
  };
}

export function createRuntimeSaveData(projectData) {
  const project = normalizeProjectData(projectData);
  const startScene = project.scenes.find((scene) => scene.id === project.startSceneId);
  return {
    saveVersion: SAVE_VERSION,
    projectId: project.id,
    currentSceneId: startScene.id,
    entryPointId: startScene.entryPoints[0].id,
    playerPosition: { x: startScene.entryPoints[0].x, y: startScene.entryPoints[0].y },
    health: startScene.level.player.maxHealth ?? 5,
    maxHealth: startScene.level.player.maxHealth ?? 5,
    abilities: {},
    selectedWeapon: 'pulse',
    sceneStates: {},
    visitedScenes: [startScene.id],
    mapMarkers: {},
    checkpoint: {
      sceneId: startScene.id,
      entryPointId: startScene.entryPoints[0].id,
      checkpointId: null,
      playerPosition: { x: startScene.entryPoints[0].x, y: startScene.entryPoints[0].y }
    },
    worldFlags: {},
    sceneFlags: {},
    settings: {
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
      accessibility: { ...DEFAULT_ACCESSIBILITY_SETTINGS },
      aimAssist: { ...DEFAULT_AIM_ASSIST_SETTINGS }
    }
  };
}

function migrateRuntimeSaveData(saveData) {
  const version = saveData.saveVersion === undefined ? 0 : saveData.saveVersion;
  if (!Number.isSafeInteger(version) || version < 0 || version > SAVE_VERSION) {
    throw new Error(`Unsupported save schema version: ${saveData.saveVersion}.`);
  }
  if (version === 0) return { ...saveData, saveVersion: SAVE_VERSION };
  return saveData;
}

export function normalizeRuntimeSaveData(saveData, projectData) {
  const project = normalizeProjectData(projectData);
  if (!isObject(saveData)) throw new Error('Save data must be an object.');
  saveData = migrateRuntimeSaveData(saveData);
  if (saveData.projectId !== project.id) throw new Error('Save data belongs to a different project.');

  const scene = project.scenes.find((candidate) => candidate.id === saveData.currentSceneId);
  if (!scene) throw new Error('Save data references a scene that does not exist.');
  if (!scene.entryPoints.some((entryPoint) => entryPoint.id === saveData.entryPointId)) {
    throw new Error('Save data references an entry point that does not exist.');
  }
  const playerPosition = saveData.playerPosition ?? scene.entryPoints.find((entryPoint) => entryPoint.id === saveData.entryPointId);
  if (!isObject(playerPosition) || !Number.isFinite(Number(playerPosition.x)) || !Number.isFinite(Number(playerPosition.y))) {
    throw new Error('Save data playerPosition must contain finite x and y coordinates.');
  }
  const playerSize = scene.level.player.size;
  if (Number(playerPosition.x) < 0 || Number(playerPosition.y) < 0
    || Number(playerPosition.x) + playerSize > scene.level.viewport.width
    || Number(playerPosition.y) + playerSize > scene.level.viewport.height) {
    throw new Error('Save data playerPosition must be inside the current scene.');
  }
  if (!isObject(saveData.worldFlags) || !isObject(saveData.sceneFlags)) {
    throw new Error('Save flags must be objects.');
  }
  const maxHealth = Number(saveData.maxHealth ?? scene.level.player.maxHealth ?? 5);
  const health = Number(saveData.health ?? maxHealth);
  if (!Number.isFinite(maxHealth) || maxHealth <= 0 || !Number.isFinite(health) || health < 0 || health > maxHealth) {
    throw new Error('Save health must be between zero and a positive maxHealth.');
  }
  if (saveData.abilities !== undefined && !isObject(saveData.abilities)) {
    throw new Error('Save abilities must be an object.');
  }
  const selectedWeapon = saveData.selectedWeapon ?? 'pulse';
  if (!['pulse', 'missiles'].includes(selectedWeapon)
    || (selectedWeapon === 'missiles' && !saveData.abilities?.missiles)) {
    throw new Error('Save selectedWeapon must be an unlocked weapon.');
  }
  if (saveData.sceneStates !== undefined && !isObject(saveData.sceneStates)) {
    throw new Error('Save sceneStates must be an object.');
  }
  if (saveData.visitedScenes !== undefined && !Array.isArray(saveData.visitedScenes)) {
    throw new Error('Save visitedScenes must be an array.');
  }
  if (saveData.mapMarkers !== undefined && !isObject(saveData.mapMarkers)) {
    throw new Error('Save mapMarkers must be an object.');
  }
  const settings = saveData.settings ?? {};
  if (!isObject(settings)
    || (settings.keyBindings !== undefined && !isObject(settings.keyBindings))
    || (settings.accessibility !== undefined && !isObject(settings.accessibility))
    || (settings.aimAssist !== undefined && !isObject(settings.aimAssist))) {
    throw new Error('Save settings, keyBindings, accessibility, and aimAssist must be objects.');
  }
  const keyBindings = normalizeKeyBindings(settings.keyBindings);
  const accessibility = { ...DEFAULT_ACCESSIBILITY_SETTINGS };
  Object.entries(settings.accessibility || {}).forEach(([option, value]) => {
    if (!Object.hasOwn(DEFAULT_ACCESSIBILITY_SETTINGS, option)) {
      throw new Error(`Unknown accessibility setting "${option}".`);
    }
    if (typeof value !== 'boolean') {
      throw new Error(`Accessibility setting "${option}" must be a boolean.`);
    }
    accessibility[option] = value;
  });
  const aimAssist = { ...DEFAULT_AIM_ASSIST_SETTINGS, ...(settings.aimAssist || {}) };
  if (typeof aimAssist.enabled !== 'boolean'
    || !Number.isFinite(Number(aimAssist.angleDegrees))
    || Number(aimAssist.angleDegrees) <= 0 || Number(aimAssist.angleDegrees) > 90
    || !Number.isFinite(Number(aimAssist.range)) || Number(aimAssist.range) <= 0) {
    throw new Error('Aim assist requires a boolean enabled value, an angle from zero to 90, and a positive range.');
  }
  Object.keys(settings.aimAssist || {}).forEach((option) => {
    if (!Object.hasOwn(DEFAULT_AIM_ASSIST_SETTINGS, option)) {
      throw new Error(`Unknown aim assist setting "${option}".`);
    }
  });
  aimAssist.angleDegrees = Number(aimAssist.angleDegrees);
  aimAssist.range = Number(aimAssist.range);

  const sceneStates = {};
  Object.entries(saveData.sceneStates || {}).forEach(([sceneId, state]) => {
    const storedScene = project.scenes.find((candidate) => candidate.id === sceneId);
    if (!storedScene) throw new Error(`Save data contains state for unknown scene "${sceneId}".`);
    if (!isObject(state) || !isObject(state.playerPosition)
      || !Number.isFinite(Number(state.playerPosition.x)) || !Number.isFinite(Number(state.playerPosition.y))) {
      throw new Error(`Save data for scene "${sceneId}" must contain a valid playerPosition.`);
    }
    const size = storedScene.level.player.size;
    if (Number(state.playerPosition.x) < 0 || Number(state.playerPosition.y) < 0
      || Number(state.playerPosition.x) + size > storedScene.level.viewport.width
      || Number(state.playerPosition.y) + size > storedScene.level.viewport.height) {
      throw new Error(`Save data playerPosition for scene "${sceneId}" is outside the viewport.`);
    }
    sceneStates[sceneId] = {
      entryPointId: state.entryPointId || storedScene.entryPoints[0].id,
      playerPosition: { x: Number(state.playerPosition.x), y: Number(state.playerPosition.y) },
      flags: isObject(state.flags) ? { ...state.flags } : {}
    };
    if (!storedScene.entryPoints.some((entryPoint) => entryPoint.id === sceneStates[sceneId].entryPointId)) {
      throw new Error(`Save data references an unknown entry point in scene "${sceneId}".`);
    }
  });

  const visitedScenes = [...new Set(saveData.visitedScenes ?? [scene.id])];
  if (visitedScenes.some((sceneId) => !project.scenes.some((candidate) => candidate.id === sceneId))) {
    throw new Error('Save visitedScenes contains a scene that does not exist.');
  }
  const mapMarkers = {};
  Object.entries(saveData.mapMarkers || {}).forEach(([sceneId, markers]) => {
    const markedScene = project.scenes.find((candidate) => candidate.id === sceneId);
    if (!markedScene || !visitedScenes.includes(sceneId)) {
      throw new Error(`Save map markers reference an unvisited or unknown scene "${sceneId}".`);
    }
    if (!Array.isArray(markers)) throw new Error(`Save map markers for "${sceneId}" must be an array.`);
    mapMarkers[sceneId] = markers.map((marker, index) => {
      if (!isObject(marker) || !Number.isFinite(Number(marker.x)) || !Number.isFinite(Number(marker.y))
        || Number(marker.x) < 0 || Number(marker.y) < 0
        || Number(marker.x) > markedScene.level.viewport.width || Number(marker.y) > markedScene.level.viewport.height
        || typeof marker.label !== 'string' || !marker.label.trim()) {
        throw new Error(`Save map marker ${index} for "${sceneId}" is invalid.`);
      }
      return { x: Number(marker.x), y: Number(marker.y), label: marker.label.trim() };
    });
  });
  const checkpoint = saveData.checkpoint ?? {
    sceneId: scene.id,
    entryPointId: saveData.entryPointId,
    checkpointId: null,
    playerPosition
  };
  if (!isObject(checkpoint)) throw new Error('Save checkpoint must be an object.');
  const checkpointScene = project.scenes.find((candidate) => candidate.id === checkpoint.sceneId);
  if (!checkpointScene) throw new Error('Save checkpoint references a scene that does not exist.');
  if (!checkpointScene.entryPoints.some((entryPoint) => entryPoint.id === checkpoint.entryPointId)) {
    throw new Error('Save checkpoint references an entry point that does not exist.');
  }
  if (!isObject(checkpoint.playerPosition)
    || !Number.isFinite(Number(checkpoint.playerPosition.x))
    || !Number.isFinite(Number(checkpoint.playerPosition.y))) {
    throw new Error('Save checkpoint playerPosition must contain finite x and y coordinates.');
  }
  const checkpointSize = checkpointScene.level.player.size;
  if (Number(checkpoint.playerPosition.x) < 0 || Number(checkpoint.playerPosition.y) < 0
    || Number(checkpoint.playerPosition.x) + checkpointSize > checkpointScene.level.viewport.width
    || Number(checkpoint.playerPosition.y) + checkpointSize > checkpointScene.level.viewport.height) {
    throw new Error('Save checkpoint playerPosition must be inside its scene.');
  }
  if (checkpoint.checkpointId !== null && checkpoint.checkpointId !== undefined
    && !checkpointScene.level.entities.checkpoints.some((item) => item.id === checkpoint.checkpointId)) {
    throw new Error('Save checkpoint references an unknown checkpoint.');
  }

  return {
    saveVersion: SAVE_VERSION,
    projectId: project.id,
    currentSceneId: scene.id,
    entryPointId: saveData.entryPointId,
    playerPosition: { x: Number(playerPosition.x), y: Number(playerPosition.y) },
    health,
    maxHealth,
    abilities: { ...(saveData.abilities || {}) },
    selectedWeapon,
    sceneStates,
    visitedScenes,
    mapMarkers,
    checkpoint: {
      sceneId: checkpointScene.id,
      entryPointId: checkpoint.entryPointId,
      checkpointId: checkpoint.checkpointId ?? null,
      playerPosition: {
        x: Number(checkpoint.playerPosition.x),
        y: Number(checkpoint.playerPosition.y)
      }
    },
    worldFlags: { ...saveData.worldFlags },
    sceneFlags: { ...saveData.sceneFlags },
    settings: { keyBindings, accessibility, aimAssist }
  };
}