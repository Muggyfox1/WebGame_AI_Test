import { normalizeLevelData, validateLevelData } from './levelSchema.js';

const PROJECT_VERSION = 1;
const SAVE_VERSION = 1;
const VALID_DIRECTIONS = new Set(['up', 'down', 'left', 'right']);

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
      [['gravity', controller.gravity ?? 1400], ['jumpSpeed', controller.jumpSpeed ?? 520]].forEach(([field, value]) => {
        if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
          errors.push(`${prefix}.controller.${field} must be a positive number.`);
        }
      });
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
      entryPoints: [entryPoint]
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
          jumpSpeed: Number(scene.controller.jumpSpeed ?? 520)
        }
        : { type: 'topDown' },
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
    worldFlags: {},
    sceneFlags: {}
  };
}

export function normalizeRuntimeSaveData(saveData, projectData) {
  const project = normalizeProjectData(projectData);
  if (!isObject(saveData)) throw new Error('Save data must be an object.');
  if (Number(saveData.saveVersion) !== SAVE_VERSION) {
    throw new Error(`Unsupported save schema version: ${saveData.saveVersion}.`);
  }
  if (saveData.projectId !== project.id) throw new Error('Save data belongs to a different project.');

  const scene = project.scenes.find((candidate) => candidate.id === saveData.currentSceneId);
  if (!scene) throw new Error('Save data references a scene that does not exist.');
  if (!scene.entryPoints.some((entryPoint) => entryPoint.id === saveData.entryPointId)) {
    throw new Error('Save data references an entry point that does not exist.');
  }
  if (!isObject(saveData.worldFlags) || !isObject(saveData.sceneFlags)) {
    throw new Error('Save flags must be objects.');
  }

  return {
    saveVersion: SAVE_VERSION,
    projectId: project.id,
    currentSceneId: scene.id,
    entryPointId: saveData.entryPointId,
    worldFlags: { ...saveData.worldFlags },
    sceneFlags: { ...saveData.sceneFlags }
  };
}