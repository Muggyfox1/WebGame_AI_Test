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
        { id: 'grotto-bulkhead', x: 584, y: 256, width: 32, height: 64, health: 3, requiresAbility: 'missiles', requiresSwitchId: 'grotto-relay', targetSceneId: 'foundry', targetEntryPointId: 'west' },
        { id: 'grotto-gym-door', name: 'Training Wing', x: 16, y: 256, width: 32, height: 64, health: 1, targetSceneId: 'gym-movement', targetEntryPointId: 'start' }
      ],
      checkpoints: [
        { id: 'grotto-entrance-checkpoint', name: 'Grotto Entrance', x: 64, y: 288, width: 24, height: 24 }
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
      ],
      checkpoints: [
        { id: 'foundry-entrance-checkpoint', name: 'Foundry Entrance', x: 64, y: 288, width: 24, height: 24 }
      ]
    }
  };

  const gymRooms = [
    {
      id: 'gym-movement',
      name: 'Gym: Coyote-Time Course',
      description: 'Practice jump buffering, coyote time, and short-hop control.',
      obstacles: [
        { x: 0, y: 320, width: 176, height: 32 },
        { x: 240, y: 320, width: 400, height: 32 },
        { x: 144, y: 272, width: 80, height: 12 },
        { x: 304, y: 248, width: 96, height: 12 },
        { x: 448, y: 272, width: 96, height: 12 }
      ],
      checkpoints: [
        { id: 'gym-movement-start', name: 'Movement Start', x: 64, y: 288, width: 24, height: 24 },
        { id: 'gym-movement-midpoint', name: 'Movement Midpoint', x: 336, y: 224, width: 24, height: 24 }
      ]
    },
    {
      id: 'gym-double-jump',
      name: 'Gym: Double-Jump Climb',
      description: 'Collect Double Jump, then climb the staggered platforms.',
      obstacles: [
        { x: 0, y: 320, width: 640, height: 32 },
        { x: 0, y: 0, width: 16, height: 256 },
        { x: 624, y: 0, width: 16, height: 256 },
        { x: 128, y: 272, width: 80, height: 12 },
        { x: 256, y: 224, width: 80, height: 12 },
        { x: 384, y: 176, width: 80, height: 12 },
        { x: 496, y: 128, width: 80, height: 12 }
      ],
      upgrades: [
        { id: 'gym-double-jump-upgrade', abilityId: 'doubleJump', name: 'Double Jump', x: 176, y: 248, width: 24, height: 24 }
      ],
      checkpoints: [
        { id: 'gym-double-jump-start', name: 'Climb Start', x: 64, y: 288, width: 24, height: 24 },
        { id: 'gym-double-jump-summit', name: 'Climb Summit', x: 520, y: 104, width: 24, height: 24 }
      ]
    },
    {
      id: 'gym-combat',
      name: 'Gym: Combat Range',
      description: 'Practice aiming, projectile timing, and enemy combat.',
      obstacles: [
        { x: 0, y: 320, width: 640, height: 32 },
        { x: 0, y: 0, width: 16, height: 256 },
        { x: 624, y: 0, width: 16, height: 256 },
        { x: 192, y: 264, width: 96, height: 12 },
        { x: 400, y: 232, width: 96, height: 12 }
      ],
      enemies: [
        { id: 'gym-combat-crawler', x: 256, y: 288, width: 28, height: 32, health: 2, damage: 1, patrol: { minX: 208, maxX: 352 } },
        { id: 'gym-combat-target', x: 464, y: 104, width: 28, height: 24, health: 3, damage: 1, behavior: 'shooter', attackRange: 160, attackCooldown: 1800, projectileSpeed: 180 }
      ],
      checkpoints: [
        { id: 'gym-combat-start', name: 'Combat Start', x: 64, y: 288, width: 24, height: 24 }
      ]
    },
    {
      id: 'gym-checkpoint',
      name: 'Gym: Checkpoint Gauntlet',
      description: 'Activate a mid-room checkpoint before the hazard lane.',
      obstacles: [
        { x: 0, y: 320, width: 256, height: 32 },
        { x: 320, y: 320, width: 320, height: 32 },
        { x: 0, y: 0, width: 16, height: 256 },
        { x: 624, y: 0, width: 16, height: 256 },
        { x: 224, y: 272, width: 80, height: 12 },
        { x: 384, y: 256, width: 96, height: 12 }
      ],
      enemies: [
        { id: 'gym-checkpoint-guard', x: 432, y: 288, width: 28, height: 32, health: 4, damage: 2, patrol: { minX: 352, maxX: 560 } }
      ],
      checkpoints: [
        { id: 'gym-gauntlet-start', name: 'Gauntlet Start', x: 64, y: 288, width: 24, height: 24 },
        { id: 'gym-gauntlet-midpoint', name: 'Gauntlet Midpoint', x: 336, y: 288, width: 24, height: 24 }
      ]
    }
  ];

  gymRooms.forEach((room, index) => {
    const previousRoom = gymRooms[index - 1];
    const nextRoom = gymRooms[index + 1];
    room.scene = {
      id: room.id,
      name: room.name,
      level: {
        schemaVersion: 1,
        meta: { name: room.name, description: room.description, source: 'sample', author: 'Emberfall' },
        viewport: { width: 640, height: 352 },
        player: { x: 48, y: 288, size: 24, speed: 220, maxHealth: 5, color: '#75e6d0' },
        goal: { x: 600, y: 32, width: 24, height: 24, color: '#f0a85e' },
        obstacles: [
          { x: 0, y: 0, width: 16, height: 256, color: '#263849' },
          { x: 624, y: 0, width: 16, height: 256, color: '#263849' },
          ...room.obstacles.map((obstacle) => ({ color: '#344a59', ...obstacle }))
        ],
        palette: { background: '#101b2a', border: '#385064', text: '#d9e8ed', wall: '#344a59' },
        tiles: { size: 32, width: 20, height: 11 },
        entities: {
          enemies: room.enemies || [],
          pickups: [],
          upgrades: room.upgrades || [],
          switches: [],
          doors: [
            ...(previousRoom ? [{
              id: `${room.id}-west-door`,
              name: 'Return',
              x: 16, y: 256, width: 32, height: 64, health: 1,
              targetSceneId: previousRoom.id,
              targetEntryPointId: 'east'
            }] : []),
            ...(nextRoom ? [{
              id: `${room.id}-east-door`,
              name: 'Continue',
              x: 592, y: 256, width: 32, height: 64, health: 1,
              ...(room.id === 'gym-double-jump' ? { requiresAbility: 'doubleJump' } : {}),
              targetSceneId: nextRoom.id,
              targetEntryPointId: 'west'
            }] : [{
              id: `${room.id}-return-door`,
              name: 'Return to Grotto',
              x: 592, y: 256, width: 32, height: 64, health: 1,
              targetSceneId: 'grotto',
              targetEntryPointId: 'east'
            }])
          ],
          checkpoints: room.checkpoints
        }
      },
      controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520, coyoteTime: 110, jumpCutMultiplier: 0.5 },
      entryPoints: [
        { id: 'start', name: 'West Entrance', x: 48, y: 288, direction: 'right' },
        { id: 'west', name: 'West Entrance', x: 48, y: 288, direction: 'right' },
        { id: 'east', name: 'East Entrance', x: 552, y: 288, direction: 'left' }
      ],
      transitions: []
    };
  });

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
        controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520, coyoteTime: 110, jumpCutMultiplier: 0.5 },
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
        controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520, coyoteTime: 110, jumpCutMultiplier: 0.5 },
        entryPoints: [
          { id: 'start', name: 'Foundry entrance', x: 48, y: 288, direction: 'right' },
          { id: 'west', name: 'Western bulkhead', x: 48, y: 288, direction: 'right' }
        ],
        transitions: []
      },
      ...gymRooms.map((room) => room.scene)
    ]
  };
}

export function getSampleProjectData() {
  return JSON.parse(JSON.stringify(createSampleProjectData()));
}
