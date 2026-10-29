export function createSampleGameData() {
  return {
    meta: {
      name: 'Sample Labyrinth',
      description: 'A small test level for the new canvas engine.',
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
      y: 318,
      width: 36,
      height: 36,
      color: '#f59e0b'
    },
    obstacles: [
      { x: 140, y: 40, width: 24, height: 180, color: '#475569' },
      { x: 220, y: 200, width: 160, height: 24, color: '#475569' },
      { x: 380, y: 70, width: 24, height: 190, color: '#475569' },
      { x: 460, y: 250, width: 140, height: 24, color: '#475569' }
    ],
    palette: {
      background: '#eef4ff',
      border: '#cbd5e1',
      text: '#0f172a',
      wall: '#475569'
    }
  };
}

export function getSampleGameData() {
  return JSON.parse(JSON.stringify(createSampleGameData()));
}

export function createSampleProjectData() {
  const grottoLevel = {
    schemaVersion: 1,
    meta: {
      name: 'Moonlit Grotto',
      description: 'Defeat the crawler. Find missiles to power the relay and break the bulkhead.',
      source: 'sample',
      author: 'Emberfall'
    },
    viewport: { width: 640, height: 352 },
    player: {
      x: 48,
      y: 288,
      size: 24,
      speed: 220,
      maxHealth: 5,
      color: '#75e6d0'
    },
    goal: {
      x: 584,
      y: 256,
      width: 32,
      height: 64,
      color: '#f0a85e'
    },
    obstacles: [
      { x: 0, y: 320, width: 640, height: 32, color: '#263849' },
      { x: 0, y: 0, width: 16, height: 320, color: '#263849' },
      { x: 624, y: 0, width: 16, height: 256, color: '#263849' },
      { x: 136, y: 256, width: 104, height: 16, color: '#344a59' },
      { x: 344, y: 224, width: 104, height: 16, color: '#344a59' }
    ],
    palette: {
      background: '#101b2a',
      border: '#385064',
      text: '#d9e8ed',
      wall: '#344a59'
    },
    tiles: { size: 32, width: 20, height: 11 },
    entities: {
      enemies: [
        { id: 'grotto-crawler', x: 244, y: 288, width: 28, height: 32, health: 2, damage: 1, patrol: { minX: 188, maxX: 344 } }
      ],
      pickups: [
        { id: 'grotto-heart', type: 'health', x: 430, y: 288, width: 20, height: 24, amount: 2 }
      ],
      upgrades: [
        { id: 'grotto-missiles', abilityId: 'missiles', name: 'Missiles', x: 380, y: 288, width: 24, height: 24 }
      ],
      switches: [
        { id: 'grotto-relay', abilityId: 'missiles', name: 'Relay Switch', x: 516, y: 288, width: 24, height: 24, targetDoorId: 'grotto-bulkhead' }
      ],
      doors: [
        { id: 'grotto-bulkhead', x: 584, y: 256, width: 32, height: 64, health: 3, requiresAbility: 'missiles', requiresSwitchId: 'grotto-relay', targetSceneId: 'foundry', targetEntryPointId: 'west' }
      ]
    }
  };

  const foundryLevel = {
    ...JSON.parse(JSON.stringify(grottoLevel)),
    meta: {
      name: 'Ashen Foundry',
      description: 'Find the Double Jump upgrade in the foundry.',
      source: 'sample',
      author: 'Emberfall'
    },
    player: { ...grottoLevel.player, x: 48, y: 296 },
    goal: { ...grottoLevel.goal, x: 8, y: 256 },
    obstacles: [
      { x: 0, y: 0, width: 16, height: 256, color: '#263849' },
      { x: 16, y: 320, width: 624, height: 32, color: '#263849' },
      { x: 624, y: 0, width: 16, height: 320, color: '#263849' },
      { x: 144, y: 256, width: 96, height: 16, color: '#344a59' },
      { x: 320, y: 224, width: 112, height: 16, color: '#344a59' }
    ],
    entities: {
      enemies: [
        { id: 'foundry-crawler', x: 360, y: 288, width: 28, height: 32, health: 3, damage: 1, patrol: { minX: 288, maxX: 480 } },
        { id: 'foundry-stalker', x: 272, y: 112, width: 28, height: 24, health: 2, damage: 1, behavior: 'flyer', speed: 74 },
        { id: 'foundry-sentry', x: 488, y: 288, width: 28, height: 32, health: 3, damage: 1, behavior: 'shooter', attackRange: 180, attackCooldown: 1400, projectileSpeed: 220 }
      ],
      pickups: [
        { id: 'foundry-heart', type: 'health', x: 520, y: 288, width: 20, height: 24, amount: 2 }
      ],
      upgrades: [
        { id: 'foundry-double-jump', abilityId: 'doubleJump', name: 'Double Jump', x: 176, y: 232, width: 24, height: 24 }
      ],
      switches: [],
      doors: [
        { id: 'foundry-bulkhead', x: 8, y: 256, width: 32, height: 64, health: 3, requiresAbility: 'missiles', targetSceneId: 'grotto', targetEntryPointId: 'east' }
      ]
    }
  };

  return {
    projectVersion: 1,
    id: 'emberfall-metroidvania',
    name: 'Emberfall: The Sunken Foundry',
    startSceneId: 'grotto',
    scenes: [
      {
        id: 'grotto',
        name: 'Moonlit Grotto',
        level: grottoLevel,
        controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520 },
        entryPoints: [
          { id: 'start', name: 'Grotto entrance', x: 48, y: 288, direction: 'right' },
          { id: 'east', name: 'Eastern bulkhead', x: 552, y: 288, direction: 'left' }
        ],
        transitions: []
      },
      {
        id: 'foundry',
        name: 'Ashen Foundry',
        level: foundryLevel,
        controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520 },
        entryPoints: [
          { id: 'start', name: 'Foundry entrance', x: 48, y: 288, direction: 'right' },
          { id: 'west', name: 'Western bulkhead', x: 48, y: 288, direction: 'right' }
        ],
        transitions: []
      }
    ]
  };
}

export function getSampleProjectData() {
  return JSON.parse(JSON.stringify(createSampleProjectData()));
}
