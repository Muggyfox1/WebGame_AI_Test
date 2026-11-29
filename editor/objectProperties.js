import { validateLevelData } from '../shared/levelSchema.js';

function rectanglesOverlap(first, second) {
  return first.x < second.x + second.width
    && first.x + first.width > second.x
    && first.y < second.y + second.height
    && first.y + first.height > second.y;
}

function parseJsonArray(rawValue, fieldName) {
  if (rawValue === undefined) return undefined;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return [];
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`${fieldName} must be valid JSON.`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${fieldName} must be a JSON array.`);
  return parsed;
}

export function applyObjectProperties(levelData, selection, values) {
  const entityCollections = {
    enemy: 'enemies',
    pickup: 'pickups',
    upgrade: 'upgrades',
    switch: 'switches',
    door: 'doors',
    interactable: 'interactables',
    checkpoint: 'checkpoints',
    hazard: 'hazards'
  };
  if (!selection || !['player', 'goal', 'wall', ...Object.keys(entityCollections)].includes(selection.type)) {
    throw new Error('Select an editable room object first.');
  }
  const level = JSON.parse(JSON.stringify(levelData));
  const target = selection.type === 'player'
    ? level.player
    : selection.type === 'goal'
      ? level.goal
      : selection.type === 'wall'
        ? level.obstacles[selection.index]
        : level.entities?.[entityCollections[selection.type]]?.[selection.index];
  if (!target) throw new Error('The selected object no longer exists.');

  const numericProperties = selection.type === 'player'
    ? ['x', 'y', 'size', 'speed']
    : ['x', 'y', 'width', 'height'];
  numericProperties.forEach((property) => {
    const value = Number(values[property]);
    if (!Number.isFinite(value) || (value <= 0 && !['x', 'y'].includes(property))) {
      throw new Error(`${property} must be a valid ${['x', 'y'].includes(property) ? 'coordinate' : 'positive number'}.`);
    }
    target[property] = value;
  });

  const color = String(values.color || '').trim();
  const isHexColor = /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(color);
  const isBrowserColor = typeof CSS !== 'undefined' && CSS.supports('color', color);
  if (!color || (!isHexColor && !isBrowserColor)) throw new Error('Enter a valid CSS color.');
  target.color = color;

  if (selection.type === 'enemy') {
    ['health', 'damage'].forEach((property) => {
      if (values[property] === undefined) return;
      const value = Number(values[property]);
      if (!Number.isInteger(value) || value <= 0) throw new Error(`${property} must be a positive whole number.`);
      target[property] = value;
    });
  } else if (selection.type === 'pickup') {
    if (values.amount !== undefined) {
      const amount = Number(values.amount);
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Health restored must be a positive whole number.');
      target.amount = amount;
    }
  } else if (selection.type === 'upgrade' || selection.type === 'switch') {
    if (values.name !== undefined) target.name = String(values.name).trim();
    if (values.abilityId !== undefined) target.abilityId = String(values.abilityId).trim();
    if (selection.type === 'switch' && values.targetDoorId !== undefined) {
      const previousDoorId = target.targetDoorId;
      target.targetDoorId = String(values.targetDoorId).trim();
      const previousDoor = level.entities.doors.find((door) => door.id === previousDoorId);
      if (previousDoor?.requiresSwitchId === target.id) delete previousDoor.requiresSwitchId;
      const targetDoor = level.entities.doors.find((door) => door.id === target.targetDoorId);
      if (!targetDoor) throw new Error('Select a door for this switch.');
      targetDoor.requiresSwitchId = target.id;
      targetDoor.requiresAbility = target.abilityId;
    }
    if (!target.name) throw new Error('Name must not be empty.');
    if (!target.abilityId) throw new Error('Ability ID must not be empty.');
  } else if (selection.type === 'interactable') {
    if (values.name !== undefined) target.name = String(values.name).trim();
    if (values.type !== undefined) target.type = String(values.type);
    if (values.message !== undefined) target.message = String(values.message).trim();
    if (values.interactionRange !== undefined) {
      const range = Number(values.interactionRange);
      if (!Number.isFinite(range) || range <= 0) throw new Error('Interaction range must be a positive number.');
      target.interactionRange = range;
    }
    const actions = parseJsonArray(values.actionsJson, 'Actions');
    if (actions !== undefined) target.actions = actions;
    const hints = parseJsonArray(values.hintsJson, 'Hints');
    if (hints !== undefined) target.hints = hints;
    if (!target.name) throw new Error('Name must not be empty.');
    if (!['sign', 'terminal'].includes(target.type)) throw new Error('Choose a sign or terminal type.');
    if (!target.message) throw new Error('Interaction message must not be empty.');
  } else if (selection.type === 'hazard') {
    if (values.type !== undefined) target.type = String(values.type);
    if (values.damage !== undefined) {
      const damage = Number(values.damage);
      if (!Number.isFinite(damage) || damage <= 0) throw new Error('Damage must be a positive number.');
      target.damage = damage;
    }
  } else if (selection.type === 'door') {
    if (values.name !== undefined) target.name = String(values.name).trim();
    if (values.health !== undefined) {
      const health = Number(values.health);
      if (!Number.isInteger(health) || health <= 0) throw new Error('Door health must be a positive whole number.');
      target.health = health;
    }
    if (values.targetSceneId !== undefined) target.targetSceneId = String(values.targetSceneId);
    if (values.targetEntryPointId !== undefined) target.targetEntryPointId = String(values.targetEntryPointId);
    if (!target.name) throw new Error('Door name must not be empty.');
    if (!target.targetSceneId || !target.targetEntryPointId) {
      throw new Error('Choose a destination room and entry point for the door.');
    }
  }

  if (selection.type === 'wall') {
    const tileSize = level.tiles?.size || 1;
    if (numericProperties.some((property) => target[property] % tileSize !== 0)) {
      throw new Error(`Wall position and dimensions must align to the ${tileSize}px tile grid.`);
    }
  } else if (selection.type === 'enemy') {
    const tileSize = level.tiles?.size || 1;
    target.patrol = {
      minX: Math.min(target.patrol?.minX ?? target.x, target.x),
      maxX: Math.max(target.patrol?.maxX ?? target.x + target.width, target.x + target.width)
    };
    if (target.patrol.maxX - target.patrol.minX < tileSize) {
      target.patrol.maxX = Math.min(level.viewport.width, target.patrol.minX + tileSize);
      target.patrol.minX = Math.max(0, target.patrol.maxX - tileSize);
    }
  }

  const errors = validateLevelData(level);
  if (errors.length) throw new Error(errors.join(' '));
  const player = {
    x: level.player.x,
    y: level.player.y,
    width: level.player.size,
    height: level.player.size
  };
  if (selection.type === 'wall') {
    const otherWalls = level.obstacles.filter((wall, index) => index !== selection.index);
    if (otherWalls.some((wall) => rectanglesOverlap(target, wall))) {
      throw new Error('Walls cannot overlap other walls.');
    }
    if (rectanglesOverlap(target, player) || rectanglesOverlap(target, level.goal)) {
      throw new Error('Walls cannot overlap the player or goal.');
    }
  } else if (selection.type === 'player' && level.obstacles.some((wall) => rectanglesOverlap(player, wall))) {
    throw new Error('The player cannot overlap a wall.');
  } else if (selection.type === 'goal' && level.obstacles.some((wall) => rectanglesOverlap(level.goal, wall))) {
    throw new Error('The goal cannot overlap a wall.');
  }
  return level;
}
