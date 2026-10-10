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
    ['goal.width', goal.width, DEFAULT_LEVEL.goal.width],
    ['goal.height', goal.height, DEFAULT_LEVEL.goal.height]
  ];
  positiveFields.forEach(([field, value, fallback]) => {
    if (numberOr(value, fallback) <= 0) {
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