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
  const topDownLevel = getSampleGameData();
  topDownLevel.meta.name = 'Top-down Labyrinth';

  const platformerLevel = {
    schemaVersion: 1,
    meta: {
      name: 'Platformer Test Room',
      description: 'A compact room for testing gravity and jumps.',
      source: 'sample',
      author: 'Starter Project'
    },
    viewport: { width: 640, height: 352 },
    player: {
      x: 32,
      y: 264,
      size: 24,
      speed: 200,
      color: '#2563eb'
    },
    goal: {
      x: 576,
      y: 280,
      width: 32,
      height: 32,
      color: '#f59e0b'
    },
    obstacles: [
      { x: 0, y: 320, width: 640, height: 32, color: '#475569' },
      { x: 128, y: 264, width: 96, height: 16, color: '#475569' },
      { x: 288, y: 216, width: 96, height: 16, color: '#475569' },
      { x: 448, y: 168, width: 96, height: 16, color: '#475569' }
    ],
    palette: {
      background: '#e8f4f1',
      border: '#a7c8bd',
      text: '#173b34',
      wall: '#355d53'
    },
    tiles: { size: 32, width: 20, height: 11 }
  };

  return {
    projectVersion: 1,
    id: 'movement-prototypes',
    name: 'Movement Prototypes',
    startSceneId: 'top-down',
    scenes: [
      {
        id: 'top-down',
        name: 'Top-down Labyrinth',
        level: topDownLevel,
        controller: { type: 'topDown' },
        entryPoints: [{ id: 'start', name: 'Start', x: topDownLevel.player.x, y: topDownLevel.player.y }],
        transitions: [{
          id: 'to-platformer',
          trigger: { type: 'overlap', ...topDownLevel.goal },
          action: { type: 'changeScene', sceneId: 'platformer', entryPointId: 'start' }
        }]
      },
      {
        id: 'platformer',
        name: 'Platformer Test Room',
        level: platformerLevel,
        controller: { type: 'platformer', gravity: 1400, jumpSpeed: 520 },
        entryPoints: [{ id: 'start', name: 'Start', x: platformerLevel.player.x, y: platformerLevel.player.y }],
        transitions: [{
          id: 'to-top-down',
          trigger: { type: 'overlap', ...platformerLevel.goal },
          action: { type: 'changeScene', sceneId: 'top-down', entryPointId: 'start' }
        }]
      }
    ]
  };
}

export function getSampleProjectData() {
  return JSON.parse(JSON.stringify(createSampleProjectData()));
}
