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

function validateScriptedAction(action, actionPrefix, errors) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) {
    errors.push(`${actionPrefix} must be an object.`);
    return;
  }
  if (action.type === 'setWorldFlag') {
    if (typeof action.flagId !== 'string' || !action.flagId.trim()) {
      errors.push(`${actionPrefix}.flagId must be a non-empty world flag ID.`);
    }
    if (action.value !== undefined && typeof action.value !== 'boolean') {
      errors.push(`${actionPrefix}.value must be a boolean.`);
    }
    return;
  }
  if (action.type === 'showMessage') {
    if (typeof action.message !== 'string' || !action.message.trim()) {
      errors.push(`${actionPrefix}.message must be a non-empty string.`);
    }
    return;
  }
  if (action.type === 'openDoor') {
    if (typeof action.doorId !== 'string' || !action.doorId.trim()) {
      errors.push(`${actionPrefix}.doorId must be a non-empty door ID.`);
    }
    return;
  }
  if (action.type === 'activateSwitch') {
    if (typeof action.switchId !== 'string' || !action.switchId.trim()) {
      errors.push(`${actionPrefix}.switchId must be a non-empty switch ID.`);
    }
    return;
  }
  if (action.type === 'changeScene') {
    if (typeof action.sceneId !== 'string' || !action.sceneId.trim()) {
      errors.push(`${actionPrefix}.sceneId must be a non-empty scene ID.`);
    }
    if (typeof action.entryPointId !== 'string' || !action.entryPointId.trim()) {
      errors.push(`${actionPrefix}.entryPointId must be a non-empty entry point ID.`);
    }
    if (action.message !== undefined && (typeof action.message !== 'string' || !action.message.trim())) {
      errors.push(`${actionPrefix}.message must be a non-empty string when provided.`);
    }
    return;
  }
  if (action.type === 'setObjective') {
    if (typeof action.objectiveId !== 'string' || !action.objectiveId.trim()) {
      errors.push(`${actionPrefix}.objectiveId must be a non-empty objective ID.`);
    }
    if (action.status !== undefined && !['active', 'completed'].includes(action.status)) {
      errors.push(`${actionPrefix}.status must be active or completed.`);
    }
    if (action.message !== undefined && (typeof action.message !== 'string' || !action.message.trim())) {
      errors.push(`${actionPrefix}.message must be a non-empty string when provided.`);
    }
    return;
  }
  if (action.type === 'startDialogue') {
    if (typeof action.dialogueId !== 'string' || !action.dialogueId.trim()) {
      errors.push(`${actionPrefix}.dialogueId must be a non-empty dialogue ID.`);
    }
    if (action.message !== undefined && (typeof action.message !== 'string' || !action.message.trim())) {
      errors.push(`${actionPrefix}.message must be a non-empty string when provided.`);
    }
    return;
  }
  if (action.type === 'playAudioCue') {
    if (typeof action.cueId !== 'string' || !action.cueId.trim()) {
      errors.push(`${actionPrefix}.cueId must be a non-empty cue ID.`);
    }
    if (action.bus !== undefined && !['music', 'sfx'].includes(action.bus)) {
      errors.push(`${actionPrefix}.bus must be music or sfx when provided.`);
    }
    if (action.volume !== undefined
      && (!Number.isFinite(Number(action.volume))
        || Number(action.volume) < 0 || Number(action.volume) > 1)) {
      errors.push(`${actionPrefix}.volume must be between zero and one when provided.`);
    }
    if (action.message !== undefined && (typeof action.message !== 'string' || !action.message.trim())) {
      errors.push(`${actionPrefix}.message must be a non-empty string when provided.`);
    }
    return;
  }
  errors.push(`${actionPrefix}.type must be setWorldFlag, showMessage, openDoor, activateSwitch, changeScene, setObjective, startDialogue, or playAudioCue.`);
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
  if (data.camera !== undefined) {
    if (!data.camera || typeof data.camera !== 'object' || Array.isArray(data.camera)) {
      errors.push('camera must be an object.');
    } else {
      ['width', 'height'].forEach((field) => {
        const value = Number(data.camera[field]);
        const worldSize = field === 'width' ? normalizedViewport.width : normalizedViewport.height;
        if (!Number.isFinite(value) || value <= 0 || value > worldSize) {
          errors.push(`camera.${field} must be positive and no larger than the viewport.`);
        }
      });
    }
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
      ['enemies', ['health', 'damage', 'weight']],
      ['bosses', ['health', 'damage', 'attackRange', 'attackCooldown', 'telegraphDuration']],
      ['breakableWalls', ['health']],
      ['pickups', ['amount']],
      ['upgrades', ['maxHealthIncrease']],
      ['switches', []],
      ['doors', ['health']],
      ['checkpoints', []],
      ['oneWayPlatforms', []],
      ['slopes', []],
      ['pressurePlates', ['weightThreshold', 'playerWeight']],
      ['pushableObjects', ['weight']],
      ['specialPlatforms', []],
      ['hazards', ['damage']],
      ['movingPlatforms', ['speed']],
      ['saveStations', []],
      ['upgradeStations', []],
      ['interactables', []],
      ['zones', []],
      ['grapplePoints', []],
      ['collectibles', []],
      ['cameraLocks', []]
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
        if (entity.resetOnDeath !== undefined && typeof entity.resetOnDeath !== 'boolean') {
          errors.push(`${prefix}.resetOnDeath must be a boolean.`);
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
          if (entity.aiMode !== undefined && entity.aiMode !== 'hunter') {
            errors.push(`${prefix}.aiMode must be hunter when specified.`);
          }
          if (entity.shielded !== undefined && typeof entity.shielded !== 'boolean') {
            errors.push(`${prefix}.shielded must be a boolean.`);
          }
          if (entity.shielded
            && (typeof entity.weaknessAbilityId !== 'string' || !entity.weaknessAbilityId.trim())) {
            errors.push(`${prefix}.weaknessAbilityId must be specified for shielded enemies.`);
          }
          if (entity.hazardImmuneTypes !== undefined
            && (!Array.isArray(entity.hazardImmuneTypes)
              || entity.hazardImmuneTypes.some((type) => !['spikes', 'laser', 'heat'].includes(type)))) {
            errors.push(`${prefix}.hazardImmuneTypes must contain only spikes, laser, or heat.`);
          }
          ['speed', 'attackRange', 'attackCooldown', 'projectileSpeed',
            'alertRange', 'alertDuration', 'pursueSpeed'].forEach((field) => {
            if (entity[field] !== undefined
              && (!Number.isFinite(Number(entity[field])) || Number(entity[field]) <= 0)) {
              errors.push(`${prefix}.${field} must be a positive number.`);
            }
          });
          if (entity.drops !== undefined && !Array.isArray(entity.drops)) {
            errors.push(`${prefix}.drops must be an array.`);
          } else {
            const dropIds = new Set();
            (entity.drops || []).forEach((drop, dropIndex) => {
              const dropPrefix = `${prefix}.drops[${dropIndex}]`;
              if (!drop || typeof drop !== 'object' || Array.isArray(drop)) {
                errors.push(`${dropPrefix} must be an object.`);
                return;
              }
              if (typeof drop.id !== 'string' || !drop.id.trim() || dropIds.has(drop.id)) {
                errors.push(`${dropPrefix}.id must be a non-empty unique ID.`);
              } else {
                dropIds.add(drop.id);
              }
              if (drop.type !== 'health') errors.push(`${dropPrefix}.type must be health.`);
              if (!Number.isFinite(Number(drop.amount)) || Number(drop.amount) <= 0) {
                errors.push(`${dropPrefix}.amount must be a positive number.`);
              }
              ['offsetX', 'offsetY'].forEach((field) => {
                if (drop[field] !== undefined && !Number.isFinite(Number(drop[field]))) {
                  errors.push(`${dropPrefix}.${field} must be a finite number.`);
                }
              });
            });
          }
        }
        if (collection === 'bosses') {
          if (entity.rewardFlag !== undefined
            && (typeof entity.rewardFlag !== 'string' || !entity.rewardFlag.trim())) {
            errors.push(`${prefix}.rewardFlag must be a non-empty world flag ID.`);
          }
          if (entity.shortcutDoorId !== undefined
            && (typeof entity.shortcutDoorId !== 'string' || !entity.shortcutDoorId.trim())) {
            errors.push(`${prefix}.shortcutDoorId must be a non-empty door ID.`);
          }
          if ((entity.rewardFlag === undefined) !== (entity.shortcutDoorId === undefined)) {
            errors.push(`${prefix}.rewardFlag and shortcutDoorId must be specified together.`);
          }
          if (entity.phaseThresholds !== undefined && !Array.isArray(entity.phaseThresholds)) {
            errors.push(`${prefix}.phaseThresholds must be an array.`);
          } else {
            const thresholds = entity.phaseThresholds || [0.5];
            if (new Set(thresholds.map(Number)).size !== thresholds.length) {
              errors.push(`${prefix}.phaseThresholds must not contain duplicates.`);
            }
            thresholds.forEach((threshold, thresholdIndex) => {
              if (!Number.isFinite(Number(threshold)) || Number(threshold) <= 0 || Number(threshold) >= 1) {
                errors.push(`${prefix}.phaseThresholds[${thresholdIndex}] must be between zero and one.`);
              }
            });
          }
          if (entity.phaseDamage !== undefined && !Array.isArray(entity.phaseDamage)) {
            errors.push(`${prefix}.phaseDamage must be an array.`);
          } else {
            (entity.phaseDamage || []).forEach((damage, damageIndex) => {
              if (!Number.isFinite(Number(damage)) || Number(damage) <= 0) {
                errors.push(`${prefix}.phaseDamage[${damageIndex}] must be a positive number.`);
              }
            });
          }
        }
        if (collection === 'breakableWalls' && entity.requiresAbility !== undefined
          && (typeof entity.requiresAbility !== 'string' || !entity.requiresAbility.trim())) {
          errors.push(`${prefix}.requiresAbility must be a non-empty ability ID.`);
        }
        if (collection === 'pickups' && entity.type !== 'health') {
          errors.push(`${prefix}.type must be health.`);
        }
        if (collection === 'upgrades'
          && (typeof entity.abilityId !== 'string' || !entity.abilityId.trim())) {
          errors.push(`${prefix}.abilityId must be a non-empty ability ID.`);
        }
        if (collection === 'upgradeStations') {
          if (typeof entity.abilityId !== 'string' || !entity.abilityId.trim()) {
            errors.push(`${prefix}.abilityId must be a non-empty ability ID.`);
          }
          ['requiresFlag', 'tutorialFlag'].forEach((field) => {
            if (entity[field] !== undefined && (typeof entity[field] !== 'string' || !entity[field].trim())) {
              errors.push(`${prefix}.${field} must be a non-empty world flag ID.`);
            }
          });
          if (entity.tutorialMessage !== undefined && typeof entity.tutorialMessage !== 'string') {
            errors.push(`${prefix}.tutorialMessage must be a string.`);
          }
        }
        if (collection === 'interactables') {
          if (!['sign', 'terminal'].includes(entity.type)) {
            errors.push(`${prefix}.type must be sign or terminal.`);
          }
          if (typeof entity.message !== 'string' || !entity.message.trim()) {
            errors.push(`${prefix}.message must be a non-empty string.`);
          }
          if (entity.requiresFlag !== undefined
            && (typeof entity.requiresFlag !== 'string' || !entity.requiresFlag.trim())) {
            errors.push(`${prefix}.requiresFlag must be a non-empty world flag ID.`);
          }
          if (entity.lockedMessage !== undefined && typeof entity.lockedMessage !== 'string') {
            errors.push(`${prefix}.lockedMessage must be a string.`);
          }
          if (entity.interactionRange !== undefined
            && (!Number.isFinite(Number(entity.interactionRange)) || Number(entity.interactionRange) <= 0)) {
            errors.push(`${prefix}.interactionRange must be a positive number.`);
          }
          if (entity.actions !== undefined && !Array.isArray(entity.actions)) {
            errors.push(`${prefix}.actions must be an array.`);
          } else {
            (entity.actions || []).forEach((action, actionIndex) => {
              const actionPrefix = `${prefix}.actions[${actionIndex}]`;
              validateScriptedAction(action, actionPrefix, errors);
            });
          }
          if (entity.hints !== undefined && !Array.isArray(entity.hints)) {
            errors.push(`${prefix}.hints must be an array.`);
          } else {
            (entity.hints || []).forEach((hint, hintIndex) => {
              const hintPrefix = `${prefix}.hints[${hintIndex}]`;
              if (!hint || typeof hint !== 'object' || Array.isArray(hint)) {
                errors.push(`${hintPrefix} must be an object.`);
                return;
              }
              if (typeof hint.message !== 'string' || !hint.message.trim()) {
                errors.push(`${hintPrefix}.message must be a non-empty string.`);
              }
              const requiredFlags = hint.requiresFlags ?? [];
              if (!Array.isArray(requiredFlags)
                || requiredFlags.some((flag) => typeof flag !== 'string' || !flag.trim())
                || new Set(requiredFlags).size !== requiredFlags.length) {
                errors.push(`${hintPrefix}.requiresFlags must contain unique non-empty world flag IDs.`);
              }
            });
          }
        }
        if (collection === 'switches') {
          if ((entity.sequenceGroup === undefined) !== (entity.sequenceOrder === undefined)) {
            errors.push(`${prefix}.sequenceGroup and sequenceOrder must be specified together.`);
          }
          if (entity.sequenceGroup !== undefined
            && (typeof entity.sequenceGroup !== 'string' || !entity.sequenceGroup.trim())) {
            errors.push(`${prefix}.sequenceGroup must be a non-empty ID.`);
          }
          if (entity.sequenceOrder !== undefined
            && (!Number.isSafeInteger(Number(entity.sequenceOrder)) || Number(entity.sequenceOrder) < 1)) {
            errors.push(`${prefix}.sequenceOrder must be a positive integer.`);
          }
          if (entity.durationMs !== undefined
            && (!Number.isFinite(Number(entity.durationMs)) || Number(entity.durationMs) <= 0)) {
            errors.push(`${prefix}.durationMs must be a positive number.`);
          }
          if (entity.sequenceGroup !== undefined && entity.durationMs !== undefined) {
            errors.push(`${prefix} cannot combine sequenceGroup with durationMs.`);
          }
          if (typeof entity.abilityId !== 'string' || !entity.abilityId.trim()) {
            errors.push(`${prefix}.abilityId must be a non-empty ability ID.`);
          }
          const targets = entity.targetDoorIds;
          if (targets !== undefined && (!Array.isArray(targets)
            || targets.some((id) => typeof id !== 'string' || !id.trim())
            || new Set(targets).size !== targets.length)) {
            errors.push(`${prefix}.targetDoorIds must contain unique non-empty door IDs.`);
          }
          if (!(typeof entity.targetDoorId === 'string' && entity.targetDoorId.trim())
            && !(Array.isArray(targets) && targets.length > 0)) {
            errors.push(`${prefix} must specify targetDoorId or a non-empty targetDoorIds array.`);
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
          if (entity.requiresFlag !== undefined
            && (typeof entity.requiresFlag !== 'string' || !entity.requiresFlag.trim())) {
            errors.push(`${prefix}.requiresFlag must be a non-empty world flag ID.`);
          }
          if (entity.requiresPressurePlateId !== undefined
            && (typeof entity.requiresPressurePlateId !== 'string' || !entity.requiresPressurePlateId.trim())) {
            errors.push(`${prefix}.requiresPressurePlateId must be a non-empty pressure plate ID.`);
          }
          if (entity.hiddenUntilFlag !== undefined
            && (typeof entity.hiddenUntilFlag !== 'string' || !entity.hiddenUntilFlag.trim())) {
            errors.push(`${prefix}.hiddenUntilFlag must be a non-empty world flag ID.`);
          }
        }
        if (collection === 'hazards' && !['spikes', 'laser', 'heat'].includes(entity.type)) {
          errors.push(`${prefix}.type must be spikes, laser, or heat.`);
        }
        if (collection === 'saveStations' && entity.heal !== undefined && typeof entity.heal !== 'boolean') {
          errors.push(`${prefix}.heal must be a boolean.`);
        }
        if (collection === 'zones') {
          if (!['water', 'lowGravity', 'darkness'].includes(entity.type)) {
            errors.push(`${prefix}.type must be water, lowGravity, or darkness.`);
          }
          ['gravityMultiplier', 'movementMultiplier'].forEach((field) => {
            if (entity[field] !== undefined
              && (!Number.isFinite(Number(entity[field])) || Number(entity[field]) <= 0)) {
              errors.push(`${prefix}.${field} must be a positive number.`);
            }
          });
        }
        if (collection === 'grapplePoints' && entity.range !== undefined
          && (!Number.isFinite(Number(entity.range)) || Number(entity.range) <= 0)) {
          errors.push(`${prefix}.range must be a positive number.`);
        }
        if (collection === 'cameraLocks') {
          const camera = data.camera || normalizedViewport;
          ['cameraX', 'cameraY'].forEach((field) => {
            const value = Number(entity[field]);
            const max = field === 'cameraX'
              ? normalizedViewport.width - Number(camera.width)
              : normalizedViewport.height - Number(camera.height);
            if (!Number.isFinite(value) || value < 0 || value > max) {
              errors.push(`${prefix}.${field} must place the camera inside the viewport.`);
            }
          });
        }
        if (collection === 'collectibles') {
          if (!['key', 'lore', 'worldFlag'].includes(entity.type)) {
            errors.push(`${prefix}.type must be key, lore, or worldFlag.`);
          }
          if (entity.type === 'worldFlag'
            && (typeof entity.flagId !== 'string' || !entity.flagId.trim())) {
            errors.push(`${prefix}.flagId must be a non-empty flag ID.`);
          }
        }
        if (collection === 'movingPlatforms') {
          if (!['horizontal', 'vertical'].includes(entity.axis)) {
            errors.push(`${prefix}.axis must be horizontal or vertical.`);
          }
          const vertical = entity.axis === 'vertical';
          const coordinate = vertical ? Number(entity.y) : Number(entity.x);
          const limit = vertical ? normalizedViewport.height - Number(entity.height) : normalizedViewport.width - Number(entity.width);
          if (!Number.isFinite(Number(entity.min)) || !Number.isFinite(Number(entity.max))
            || Number(entity.min) < 0 || Number(entity.max) > limit || Number(entity.max) <= Number(entity.min)
            || coordinate < Number(entity.min) || coordinate > Number(entity.max)) {
            errors.push(`${prefix} must define valid min/max movement bounds containing its start position.`);
          }
        }
        if (collection === 'specialPlatforms') {
          if (!['conveyor', 'bounce'].includes(entity.type)) {
            errors.push(`${prefix}.type must be conveyor or bounce.`);
          }
          if (entity.type === 'conveyor') {
            if (!['left', 'right'].includes(entity.direction)) {
              errors.push(`${prefix}.direction must be left or right for conveyors.`);
            }
            if (!Number.isFinite(Number(entity.speed)) || Number(entity.speed) <= 0) {
              errors.push(`${prefix}.speed must be positive for conveyors.`);
            }
          }
          if (entity.type === 'bounce'
            && (!Number.isFinite(Number(entity.bounceSpeed)) || Number(entity.bounceSpeed) <= 0)) {
            errors.push(`${prefix}.bounceSpeed must be positive for bounce surfaces.`);
          }
        }
        if (collection === 'slopes' && !['risingLeft', 'risingRight'].includes(entity.direction)) {
          errors.push(`${prefix}.direction must be risingLeft or risingRight.`);
        }
      });
    });
    const doors = new Map((entities.doors || []).filter((entity) => entity?.id).map((door) => [door.id, door]));
    const pressurePlates = new Set((entities.pressurePlates || [])
      .filter((entity) => entity?.id).map((plate) => plate.id));
    (entities.doors || []).forEach((door, index) => {
      if (door?.requiresPressurePlateId && !pressurePlates.has(door.requiresPressurePlateId)) {
        errors.push(`entities.doors[${index}].requiresPressurePlateId must reference a pressure plate in this room.`);
      }
    });
    const switches = new Map((entities.switches || []).filter((entity) => entity?.id).map((item) => [item.id, item]));
    (entities.interactables || []).forEach((interactable, index) => {
      (interactable.actions || []).forEach((action, actionIndex) => {
        if (action.type === 'openDoor' && !doors.has(action.doorId)) {
          errors.push(`entities.interactables[${index}].actions[${actionIndex}].doorId must reference a door in this room.`);
        }
        if (action.type === 'activateSwitch' && !switches.has(action.switchId)) {
          errors.push(`entities.interactables[${index}].actions[${actionIndex}].switchId must reference a switch in this room.`);
        }
      });
    });
    (entities.bosses || []).forEach((boss, index) => {
      if (!boss?.shortcutDoorId) return;
      const shortcut = doors.get(boss.shortcutDoorId);
      if (!shortcut) {
        errors.push(`entities.bosses[${index}].shortcutDoorId must reference a door in this room.`);
      } else if (shortcut.requiresFlag !== boss.rewardFlag) {
        errors.push(`entities.bosses[${index}] shortcut door must require its rewardFlag.`);
      }
    });
    const switchSequences = new Map();
    (entities.switches || []).forEach((item, index) => {
      if (item?.sequenceGroup && Number.isSafeInteger(Number(item.sequenceOrder))) {
        const group = switchSequences.get(item.sequenceGroup) || [];
        group.push(item);
        switchSequences.set(item.sequenceGroup, group);
      }
      const targetDoorIds = [...new Set([
        item?.targetDoorId,
        ...(Array.isArray(item?.targetDoorIds) ? item.targetDoorIds : [])
      ].filter(Boolean))];
      targetDoorIds.forEach((targetDoorId) => {
        if (!doors.has(targetDoorId)) {
          errors.push(`entities.switches[${index}] target door "${targetDoorId}" must reference a door in this room.`);
        }
      });
    });
    switchSequences.forEach((group, groupId) => {
      const sorted = group.sort((first, second) => Number(first.sequenceOrder) - Number(second.sequenceOrder));
      sorted.forEach((item, index) => {
        if (Number(item.sequenceOrder) !== index + 1) {
          errors.push(`switch sequence "${groupId}" orders must be unique and contiguous starting at one.`);
        }
      });
    });
    (entities.doors || []).forEach((door, index) => {
      if (door?.requiresSwitchId) {
        const requiredSwitch = switches.get(door.requiresSwitchId);
        if (!requiredSwitch) {
          errors.push(`entities.doors[${index}].requiresSwitchId must reference a switch in this room.`);
        } else if (door.requiresAbility !== requiredSwitch.abilityId) {
          errors.push(`entities.doors[${index}] must require the ability used by its switch.`);
        } else if (![requiredSwitch.targetDoorId,
          ...(Array.isArray(requiredSwitch.targetDoorIds) ? requiredSwitch.targetDoorIds : [])].includes(door.id)) {
          errors.push(`entities.doors[${index}].requiresSwitchId must reference a switch targeting this door.`);
        } else if (requiredSwitch.sequenceGroup
          && Number(requiredSwitch.sequenceOrder) !== switchSequences.get(requiredSwitch.sequenceGroup)?.length) {
          errors.push(`entities.doors[${index}].requiresSwitchId must reference the final switch in its sequence.`);
        }
      }
    });
  }

  if (data.dialogues !== undefined && !Array.isArray(data.dialogues)) {
    errors.push('dialogues must be an array.');
  } else {
    const dialogueIds = new Set();
    (data.dialogues || []).forEach((dialogue, dialogueIndex) => {
      const dialoguePrefix = `dialogues[${dialogueIndex}]`;
      if (!dialogue || typeof dialogue !== 'object' || Array.isArray(dialogue)) {
        errors.push(`${dialoguePrefix} must be an object.`);
        return;
      }
      if (typeof dialogue.id !== 'string' || !dialogue.id.trim()) {
        errors.push(`${dialoguePrefix}.id must be a non-empty string.`);
      } else if (dialogueIds.has(dialogue.id)) {
        errors.push(`${dialoguePrefix}.id must be unique.`);
      } else {
        dialogueIds.add(dialogue.id);
      }
      if (!Array.isArray(dialogue.nodes) || dialogue.nodes.length === 0) {
        errors.push(`${dialoguePrefix}.nodes must be a non-empty array.`);
        return;
      }
      const nodeIds = new Set();
      dialogue.nodes.forEach((node, nodeIndex) => {
        const nodePrefix = `${dialoguePrefix}.nodes[${nodeIndex}]`;
        if (!node || typeof node !== 'object' || Array.isArray(node)) {
          errors.push(`${nodePrefix} must be an object.`);
          return;
        }
        if (typeof node.id !== 'string' || !node.id.trim()) {
          errors.push(`${nodePrefix}.id must be a non-empty string.`);
        } else if (nodeIds.has(node.id)) {
          errors.push(`${nodePrefix}.id must be unique within the dialogue.`);
        } else {
          nodeIds.add(node.id);
        }
        if (typeof node.text !== 'string' || !node.text.trim()) {
          errors.push(`${nodePrefix}.text must be a non-empty string.`);
        }
        if (!Array.isArray(node.choices) || node.choices.length === 0) {
          errors.push(`${nodePrefix}.choices must be a non-empty array.`);
          return;
        }
        const choiceIds = new Set();
        node.choices.forEach((choice, choiceIndex) => {
          const choicePrefix = `${nodePrefix}.choices[${choiceIndex}]`;
          if (!choice || typeof choice !== 'object' || Array.isArray(choice)) {
            errors.push(`${choicePrefix} must be an object.`);
            return;
          }
          if (typeof choice.id !== 'string' || !choice.id.trim()) {
            errors.push(`${choicePrefix}.id must be a non-empty string.`);
          } else if (choiceIds.has(choice.id)) {
            errors.push(`${choicePrefix}.id must be unique within its node.`);
          } else {
            choiceIds.add(choice.id);
          }
          if (typeof choice.label !== 'string' || !choice.label.trim()) {
            errors.push(`${choicePrefix}.label must be a non-empty string.`);
          }
          if (choice.nextNodeId !== undefined
            && (typeof choice.nextNodeId !== 'string' || !choice.nextNodeId.trim())) {
            errors.push(`${choicePrefix}.nextNodeId must be a non-empty node ID when provided.`);
          }
          if (choice.actions !== undefined && !Array.isArray(choice.actions)) {
            errors.push(`${choicePrefix}.actions must be an array when provided.`);
          } else {
            (choice.actions || []).forEach((action, actionIndex) => {
              validateScriptedAction(action, `${choicePrefix}.actions[${actionIndex}]`, errors);
            });
          }
        });
      });
      if (typeof dialogue.startNodeId !== 'string' || !dialogue.startNodeId.trim()) {
        errors.push(`${dialoguePrefix}.startNodeId must be a non-empty node ID.`);
      } else if (!nodeIds.has(dialogue.startNodeId)) {
        errors.push(`${dialoguePrefix}.startNodeId must reference a dialogue node.`);
      }
      dialogue.nodes.forEach((node, nodeIndex) => {
        node.choices?.forEach((choice, choiceIndex) => {
          if (choice?.nextNodeId && !nodeIds.has(choice.nextNodeId)) {
            errors.push(`${dialoguePrefix}.nodes[${nodeIndex}].choices[${choiceIndex}].nextNodeId must reference a dialogue node.`);
          }
        });
      });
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
      bosses: (data.entities?.bosses || []).map((boss) => ({
        ...boss,
        x: numberOr(boss.x, 0),
        y: numberOr(boss.y, 0),
        width: numberOr(boss.width, 48),
        height: numberOr(boss.height, 48),
        health: numberOr(boss.health, 10),
        damage: numberOr(boss.damage, 2),
        attackRange: numberOr(boss.attackRange, 180),
        attackCooldown: numberOr(boss.attackCooldown, 1600),
        telegraphDuration: numberOr(boss.telegraphDuration, 600),
        phaseThresholds: [...(boss.phaseThresholds || [0.5])],
        ...(boss.phaseDamage === undefined ? {} : { phaseDamage: [...boss.phaseDamage].map(Number) })
      })),
      breakableWalls: (data.entities?.breakableWalls || []).map((wall) => ({
        ...wall,
        x: numberOr(wall.x, 0),
        y: numberOr(wall.y, 0),
        width: numberOr(wall.width, 32),
        height: numberOr(wall.height, 32),
        health: numberOr(wall.health, 2)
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
        height: numberOr(upgrade.height, 24),
        ...(upgrade.maxHealthIncrease === undefined
          ? {}
          : { maxHealthIncrease: numberOr(upgrade.maxHealthIncrease, 0) })
      })),
      switches: (data.entities?.switches || []).map((item) => ({
        ...item,
        x: numberOr(item.x, 0),
        y: numberOr(item.y, 0),
        width: numberOr(item.width, 24),
        height: numberOr(item.height, 24),
        ...(item.targetDoorIds === undefined ? {} : { targetDoorIds: [...item.targetDoorIds] })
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
      })),
      oneWayPlatforms: (data.entities?.oneWayPlatforms || []).map((platform) => ({
        ...platform,
        x: numberOr(platform.x, 0),
        y: numberOr(platform.y, 0),
        width: numberOr(platform.width, 64),
        height: numberOr(platform.height, 8)
      })),
      slopes: (data.entities?.slopes || []).map((slope) => ({
        ...slope,
        x: numberOr(slope.x, 0),
        y: numberOr(slope.y, 0),
        width: numberOr(slope.width, 64),
        height: numberOr(slope.height, 32)
      })),
      pressurePlates: (data.entities?.pressurePlates || []).map((plate) => ({
        ...plate,
        x: numberOr(plate.x, 0),
        y: numberOr(plate.y, 0),
        width: numberOr(plate.width, 32),
        height: numberOr(plate.height, 8),
        weightThreshold: numberOr(plate.weightThreshold, 1)
      })),
      pushableObjects: (data.entities?.pushableObjects || []).map((object) => ({
        ...object,
        x: numberOr(object.x, 0),
        y: numberOr(object.y, 0),
        width: numberOr(object.width, 24),
        height: numberOr(object.height, 24),
        weight: numberOr(object.weight, 1)
      })),
      specialPlatforms: (data.entities?.specialPlatforms || []).map((platform) => ({
        ...platform,
        x: numberOr(platform.x, 0),
        y: numberOr(platform.y, 0),
        width: numberOr(platform.width, 64),
        height: numberOr(platform.height, 8),
        ...(platform.speed === undefined ? {} : { speed: numberOr(platform.speed, 0) }),
        ...(platform.bounceSpeed === undefined ? {} : { bounceSpeed: numberOr(platform.bounceSpeed, 0) })
      })),
      hazards: (data.entities?.hazards || []).map((hazard) => ({
        ...hazard,
        x: numberOr(hazard.x, 0),
        y: numberOr(hazard.y, 0),
        width: numberOr(hazard.width, 24),
        height: numberOr(hazard.height, 24),
        damage: numberOr(hazard.damage, 1)
      })),
      movingPlatforms: (data.entities?.movingPlatforms || []).map((platform) => ({
        ...platform,
        x: numberOr(platform.x, 0),
        y: numberOr(platform.y, 0),
        width: numberOr(platform.width, 64),
        height: numberOr(platform.height, 8),
        min: numberOr(platform.min, platform.axis === 'vertical' ? platform.y : platform.x),
        max: numberOr(platform.max, platform.axis === 'vertical' ? platform.y : platform.x),
        speed: numberOr(platform.speed, 48)
      })),
      saveStations: (data.entities?.saveStations || []).map((station) => ({
        ...station,
        x: numberOr(station.x, 0),
        y: numberOr(station.y, 0),
        width: numberOr(station.width, 32),
        height: numberOr(station.height, 32)
      })),
      upgradeStations: (data.entities?.upgradeStations || []).map((station) => ({
        ...station,
        x: numberOr(station.x, 0),
        y: numberOr(station.y, 0),
        width: numberOr(station.width, 32),
        height: numberOr(station.height, 32)
      })),
      interactables: (data.entities?.interactables || []).map((item) => ({
        ...item,
        x: numberOr(item.x, 0),
        y: numberOr(item.y, 0),
        width: numberOr(item.width, 24),
        height: numberOr(item.height, 24),
        interactionRange: numberOr(item.interactionRange, 64),
        actions: (item.actions || []).map((action) => ({ ...action })),
        hints: (item.hints || []).map((hint) => ({
          ...hint,
          requiresFlags: [...(hint.requiresFlags || [])]
        }))
      })),
      zones: (data.entities?.zones || []).map((zone) => ({
        ...zone,
        x: numberOr(zone.x, 0),
        y: numberOr(zone.y, 0),
        width: numberOr(zone.width, 64),
        height: numberOr(zone.height, 64),
        gravityMultiplier: numberOr(zone.gravityMultiplier,
          zone.type === 'water' ? 0.45 : zone.type === 'lowGravity' ? 0.4 : 1),
        movementMultiplier: numberOr(zone.movementMultiplier, zone.type === 'water' ? 0.7 : 1)
      })),
      grapplePoints: (data.entities?.grapplePoints || []).map((point) => ({
        ...point,
        x: numberOr(point.x, 0),
        y: numberOr(point.y, 0),
        width: numberOr(point.width, 16),
        height: numberOr(point.height, 16),
        range: numberOr(point.range, 240)
      })),
      collectibles: (data.entities?.collectibles || []).map((item) => ({
        ...item,
        x: numberOr(item.x, 0),
        y: numberOr(item.y, 0),
        width: numberOr(item.width, 16),
        height: numberOr(item.height, 16)
      })),
      cameraLocks: (data.entities?.cameraLocks || []).map((lock) => ({
        ...lock,
        x: numberOr(lock.x, 0),
        y: numberOr(lock.y, 0),
        width: numberOr(lock.width, 64),
        height: numberOr(lock.height, 64),
        cameraX: numberOr(lock.cameraX, 0),
        cameraY: numberOr(lock.cameraY, 0)
      }))
    },
    palette: {
      ...DEFAULT_LEVEL.palette,
      ...palette
    },
    dialogues: (data.dialogues || []).map((dialogue) => ({
      ...dialogue,
      nodes: dialogue.nodes.map((node) => ({
        ...node,
        choices: node.choices.map((choice) => ({
          ...choice,
          actions: (choice.actions || []).map((action) => ({ ...action }))
        }))
      }))
    }))
  };

  if (data.camera) {
    normalized.camera = {
      width: Number(data.camera.width),
      height: Number(data.camera.height)
    };
  }

  if (data.tiles) {
    normalized.tiles = {
      size: Number(data.tiles.size),
      width: Number(data.tiles.width),
      height: Number(data.tiles.height)
    };
  }

  return normalized;
}