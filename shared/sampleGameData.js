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
