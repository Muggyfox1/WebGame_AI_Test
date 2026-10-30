const DEFAULT_LEVEL = {
  schemaVersion: 1,
  meta: {
    name: 'Starter Level',
    description: 'A simple level.',
    source: 'sample',
    author: 'Starter Project'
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

function numberOr(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return Number(value);
}

export function validateLevelData(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['Level data must be a JSON object.'];
  }
  if (data.schemaVersion !== undefined && Number(data.schemaVersion) !== 1) {
    errors.push(`Unsupported level schema version: ${data.schemaVersion}.`);
  }

  const viewport = data.viewport || {};
  const player = data.player || {};
  const goal = data.goal || {};
  const obstacles = data.obstacles ?? [];
  const numericFields = [
    ['viewport.width', viewport.width ?? data.width],
    ['viewport.height', viewport.height ?? data.height],
    ['player.x', player.x],
    ['player.y', player.y],
    ['player.size', player.size],
    ['player.speed', player.speed],
    ['player.maxHealth', player.maxHealth],
    ['goal.x', goal.x],
    ['goal.y', goal.y],
    ['goal.width', goal.width],
    ['goal.height', goal.height]
  ];

  numericFields.forEach(([field, value]) => {
    if (value !== undefined && !Number.isFinite(Number(value))) {
      errors.push(`${field} must be a finite number.`);
    }
  });

  if (data.obstacles !== undefined && !Array.isArray(data.obstacles)) {
    errors.push('obstacles must be an array.');
  } else if (Array.isArray(obstacles)) {
    obstacles.forEach((obstacle, index) => {
      if (!obstacle || typeof obstacle !== 'object' || Array.isArray(obstacle)) {
        errors.push(`obstacles[${index}] must be an object.`);
        return;
      }
      ['x', 'y', 'width', 'height'].forEach((field) => {
        if (!Number.isFinite(Number(obstacle[field]))) {
          errors.push(`obstacles[${index}].${field} must be a finite number.`);
        }
      });
    });
  }

  if (data.tiles !== undefined) {
    const { size, width, height } = data.tiles || {};
    [['tiles.size', size], ['tiles.width', width], ['tiles.height', height]].forEach(([field, value]) => {
      if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
        errors.push(`${field} must be a positive number.`);
      }
    });
  }

  const normalizedViewport = {
    width: numberOr(viewport.width ?? data.width, DEFAULT_LEVEL.viewport.width),
    height: numberOr(viewport.height ?? data.height, DEFAULT_LEVEL.viewport.height)
  };
  if (normalizedViewport.width <= 0 || normalizedViewport.height <= 0) {
    errors.push('Viewport width and height must be greater than zero.');
  }

  const positiveFields = [
    ['player.size', player.size, DEFAULT_LEVEL.player.size],
    ['player.speed', player.speed, DEFAULT_LEVEL.player.speed],
    ['player.maxHealth', player.maxHealth, 5],
    ['goal.width', goal.width, DEFAULT_LEVEL.goal.width],
    ['goal.height', goal.height, DEFAULT_LEVEL.goal.height]
  ];
  positiveFields.forEach(([field, value, fallback]) => {
    if (!Number.isFinite(numberOr(value, fallback)) || numberOr(value, fallback) <= 0) {
      errors.push(`${field} must be greater than zero.`);
    }
  });

  const checkBounds = (field, x, y, width, height) => {
    const left = numberOr(x, 0);
    const top = numberOr(y, 0);
    const right = left + numberOr(width, 0);
    const bottom = top + numberOr(height, 0);
    if (left < 0 || top < 0 || right > normalizedViewport.width || bottom > normalizedViewport.height) {
      errors.push(`${field} must be inside the viewport.`);
    }
  };

  checkBounds('player', player.x ?? DEFAULT_LEVEL.player.x, player.y ?? DEFAULT_LEVEL.player.y,
    player.size ?? DEFAULT_LEVEL.player.size, player.size ?? DEFAULT_LEVEL.player.size);
  checkBounds('goal', goal.x ?? DEFAULT_LEVEL.goal.x, goal.y ?? DEFAULT_LEVEL.goal.y,
    goal.width ?? DEFAULT_LEVEL.goal.width, goal.height ?? DEFAULT_LEVEL.goal.height);
  if (Array.isArray(obstacles)) {
    obstacles.forEach((obstacle, index) => {
      if (obstacle && typeof obstacle === 'object') {
        checkBounds(`obstacles[${index}]`, obstacle.x, obstacle.y, obstacle.width, obstacle.height);
      }
    });
  }

  const entities = data.entities ?? {};
  if (!entities || typeof entities !== 'object' || Array.isArray(entities)) {
    errors.push('entities must be an object.');
  } else {
    [
      ['enemies', ['health', 'damage']],
      ['pickups', ['amount']],
      ['upgrades', []],
      ['switches', []],
      ['doors', ['health']],
      ['checkpoints', []]
    ].forEach(([collection, positiveFields]) => {
      if (entities[collection] !== undefined && !Array.isArray(entities[collection])) {
        errors.push(`entities.${collection} must be an array.`);
        return;
      }
      const ids = new Set();
      (entities[collection] || []).forEach((entity, index) => {
        const prefix = `entities.${collection}[${index}]`;
        if (!entity || typeof entity !== 'object' || Array.isArray(entity)) {
          errors.push(`${prefix} must be an object.`);
          return;
        }
        if (typeof entity.id !== 'string' || !entity.id.trim()) {
          errors.push(`${prefix}.id must be a non-empty string.`);
        } else if (ids.has(entity.id)) {
          errors.push(`${prefix}.id must be unique within its collection.`);
        } else {
          ids.add(entity.id);
        }
        ['x', 'y', 'width', 'height'].forEach((field) => {
          if (!Number.isFinite(Number(entity[field]))) {
            errors.push(`${prefix}.${field} must be a finite number.`);
          }
        });
        if (Number(entity.width) <= 0 || Number(entity.height) <= 0) {
          errors.push(`${prefix} width and height must be greater than zero.`);
        }
        if (Number.isFinite(Number(entity.x)) && Number.isFinite(Number(entity.y))
          && Number.isFinite(Number(entity.width)) && Number.isFinite(Number(entity.height))) {
          checkBounds(prefix, entity.x, entity.y, entity.width, entity.height);
        }
        positiveFields.forEach((field) => {
          if (entity[field] !== undefined && (!Number.isFinite(Number(entity[field])) || Number(entity[field]) <= 0)) {
            errors.push(`${prefix}.${field} must be a positive number.`);
          }
        });
        if (collection === 'enemies' && entity.patrol !== undefined) {
          const patrol = entity.patrol;
          if (!patrol || typeof patrol !== 'object' || Array.isArray(patrol)
            || !Number.isFinite(Number(patrol.minX)) || !Number.isFinite(Number(patrol.maxX))
            || Number(patrol.minX) < 0 || Number(patrol.maxX) > normalizedViewport.width
            || Number(patrol.maxX) <= Number(patrol.minX)
            || Number(patrol.minX) > Number(entity.x)
            || Number(patrol.maxX) < Number(entity.x) + Number(entity.width)) {
            errors.push(`${prefix}.patrol must contain the enemy within valid horizontal bounds.`);
          }
        }
        if (collection === 'enemies') {
          if (entity.behavior !== undefined && !['patrol', 'flyer', 'shooter'].includes(entity.behavior)) {
            errors.push(`${prefix}.behavior must be patrol, flyer, or shooter.`);
          }
          ['speed', 'attackRange', 'attackCooldown', 'projectileSpeed'].forEach((field) => {
            if (entity[field] !== undefined
              && (!Number.isFinite(Number(entity[field])) || Number(entity[field]) <= 0)) {
              errors.push(`${prefix}.${field} must be a positive number.`);
            }
          });
        }
        if (collection === 'pickups' && entity.type !== 'health') {
          errors.push(`${prefix}.type must be health.`);
        }
        if (collection === 'upgrades'
          && (typeof entity.abilityId !== 'string' || !entity.abilityId.trim())) {
          errors.push(`${prefix}.abilityId must be a non-empty ability ID.`);
        }
        if (collection === 'switches') {
          if (typeof entity.abilityId !== 'string' || !entity.abilityId.trim()) {
            errors.push(`${prefix}.abilityId must be a non-empty ability ID.`);
          }
          if (typeof entity.targetDoorId !== 'string' || !entity.targetDoorId.trim()) {
            errors.push(`${prefix}.targetDoorId must be a non-empty door ID.`);
          }
        }
        if (collection === 'doors') {
          if (typeof entity.targetSceneId !== 'string' || !entity.targetSceneId.trim()) {
            errors.push(`${prefix}.targetSceneId must be a non-empty scene ID.`);
          }
          if (typeof entity.targetEntryPointId !== 'string' || !entity.targetEntryPointId.trim()) {
            errors.push(`${prefix}.targetEntryPointId must be a non-empty entry point ID.`);
          }
          if (entity.requiresAbility !== undefined
            && (typeof entity.requiresAbility !== 'string' || !entity.requiresAbility.trim())) {
            errors.push(`${prefix}.requiresAbility must be a non-empty ability ID.`);
          }
          if (entity.requiresSwitchId !== undefined
            && (typeof entity.requiresSwitchId !== 'string' || !entity.requiresSwitchId.trim())) {
            errors.push(`${prefix}.requiresSwitchId must be a non-empty switch ID.`);
          }
        }
      });
    });
    const doors = new Map((entities.doors || []).filter((entity) => entity?.id).map((door) => [door.id, door]));
    const switches = new Map((entities.switches || []).filter((entity) => entity?.id).map((item) => [item.id, item]));
    (entities.switches || []).forEach((item, index) => {
      if (item?.targetDoorId && !doors.has(item.targetDoorId)) {
        errors.push(`entities.switches[${index}].targetDoorId must reference a door in this room.`);
      }
    });
    (entities.doors || []).forEach((door, index) => {
      if (door?.requiresSwitchId) {
        const requiredSwitch = switches.get(door.requiresSwitchId);
        if (!requiredSwitch) {
          errors.push(`entities.doors[${index}].requiresSwitchId must reference a switch in this room.`);
        } else if (door.requiresAbility !== requiredSwitch.abilityId) {
          errors.push(`entities.doors[${index}] must require the ability used by its switch.`);
        } else if (requiredSwitch.targetDoorId !== door.id) {
          errors.push(`entities.doors[${index}].requiresSwitchId must reference a switch targeting this door.`);
        }
      }
    });
  }

  return errors;
}

export function normalizeLevelData(data) {
  const errors = validateLevelData(data);
  if (errors.length) {
    throw new Error(errors.join(' '));
  }

  const viewport = data.viewport || {};
  const player = data.player || {};
  const goal = data.goal || {};
  const palette = data.palette || {};
  const normalized = {
    ...DEFAULT_LEVEL,
    ...data,
    schemaVersion: 1,
    meta: {
      ...DEFAULT_LEVEL.meta,
      ...(data.meta || {})
    },
    viewport: {
      width: numberOr(viewport.width ?? data.width, DEFAULT_LEVEL.viewport.width),
      height: numberOr(viewport.height ?? data.height, DEFAULT_LEVEL.viewport.height)
    },
    player: {
      ...DEFAULT_LEVEL.player,
      ...player,
      x: numberOr(player.x, DEFAULT_LEVEL.player.x),
      y: numberOr(player.y, DEFAULT_LEVEL.player.y),
      size: numberOr(player.size, DEFAULT_LEVEL.player.size),
      speed: numberOr(player.speed, DEFAULT_LEVEL.player.speed)
    },
    goal: {
      ...DEFAULT_LEVEL.goal,
      ...goal,
      x: numberOr(goal.x, DEFAULT_LEVEL.goal.x),
      y: numberOr(goal.y, DEFAULT_LEVEL.goal.y),
      width: numberOr(goal.width, DEFAULT_LEVEL.goal.width),
      height: numberOr(goal.height, DEFAULT_LEVEL.goal.height)
    },
    obstacles: (data.obstacles || []).map((obstacle) => ({
      ...obstacle,
      x: numberOr(obstacle.x, 0),
      y: numberOr(obstacle.y, 0),
      width: numberOr(obstacle.width, 24),
      height: numberOr(obstacle.height, 24),
      color: obstacle.color ?? palette.wall ?? DEFAULT_LEVEL.palette.wall
    })),
    entities: {
      enemies: (data.entities?.enemies || []).map((enemy) => ({
        ...enemy,
        x: numberOr(enemy.x, 0),
        y: numberOr(enemy.y, 0),
        width: numberOr(enemy.width, 24),
        height: numberOr(enemy.height, 24),
        health: numberOr(enemy.health, 2),
        damage: numberOr(enemy.damage, 1)
      })),
      pickups: (data.entities?.pickups || []).map((pickup) => ({
        ...pickup,
        x: numberOr(pickup.x, 0),
        y: numberOr(pickup.y, 0),
        width: numberOr(pickup.width, 16),
        height: numberOr(pickup.height, 16),
        amount: numberOr(pickup.amount, 1)
      })),
      upgrades: (data.entities?.upgrades || []).map((upgrade) => ({
        ...upgrade,
        x: numberOr(upgrade.x, 0),
        y: numberOr(upgrade.y, 0),
        width: numberOr(upgrade.width, 24),
        height: numberOr(upgrade.height, 24)
      })),
      switches: (data.entities?.switches || []).map((item) => ({
        ...item,
        x: numberOr(item.x, 0),
        y: numberOr(item.y, 0),
        width: numberOr(item.width, 24),
        height: numberOr(item.height, 24)
      })),
      doors: (data.entities?.doors || []).map((door) => ({
        ...door,
        x: numberOr(door.x, 0),
        y: numberOr(door.y, 0),
        width: numberOr(door.width, 32),
        height: numberOr(door.height, 64),
        health: numberOr(door.health, 3)
      })),
      checkpoints: (data.entities?.checkpoints || []).map((checkpoint) => ({
        ...checkpoint,
        x: numberOr(checkpoint.x, 0),
        y: numberOr(checkpoint.y, 0),
        width: numberOr(checkpoint.width, 24),
        height: numberOr(checkpoint.height, 24)
      }))
    },
    palette: {
      ...DEFAULT_LEVEL.palette,
      ...palette
    }
  };

  if (data.tiles) {
    normalized.tiles = {
      size: Number(data.tiles.size),
      width: Number(data.tiles.width),
      height: Number(data.tiles.height)
    };
  }

  return normalized;
}