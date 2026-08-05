import { getSampleGameData } from '../shared/sampleGameData.js';

export default class Editor {
  constructor() {
    this.form = document.getElementById('level-form');
    this.canvas = document.getElementById('editor-canvas');
    this.jsonOutput = document.getElementById('json-output');
    this.statusEl = document.getElementById('editor-status');
    this.context = this.canvas?.getContext('2d') ?? null;
    this.currentLevel = null;
    this.editTool = 'wall';
  }

  init() {
    this.bindEvents();
    this.loadSampleLevel();
  }

  bindEvents() {
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.createLevel();
    });

    document.getElementById('load-sample-button')?.addEventListener('click', () => {
      this.loadSampleLevel();
    });

    document.getElementById('refresh-preview-button')?.addEventListener('click', () => {
      this.renderCurrentLevel();
    });

    document.getElementById('export-json-button')?.addEventListener('click', () => {
      this.exportLevelJson();
    });

    document.getElementById('edit-tool')?.addEventListener('change', (event) => {
      this.editTool = event.target.value;
      this.showStatus(`Tool set to ${this.editTool}.`);
    });

    document.getElementById('place-player-button')?.addEventListener('click', () => {
      this.editTool = 'player';
      document.getElementById('edit-tool').value = 'player';
      this.showStatus('Click the preview to place the player.');
    });

    document.getElementById('place-goal-button')?.addEventListener('click', () => {
      this.editTool = 'goal';
      document.getElementById('edit-tool').value = 'goal';
      this.showStatus('Click the preview to place the goal.');
    });

    this.canvas?.addEventListener('click', (event) => {
      this.handleCanvasClick(event);
    });
  }

  openScene(sceneName) {
    console.log(`Opening scene: ${sceneName}`);
  }

  loadSampleLevel() {
    const sample = getSampleGameData();
    this.populateForm(sample);
    this.currentLevel = this.buildLevelFromForm();
    this.currentLevel.obstacles = this.createDefaultBorder(this.currentLevel);
    this.renderCurrentLevel();
    this.updateInspector();
    this.showStatus(`Loaded sample level "${this.currentLevel.meta.name}".`);
  }

  populateForm(data) {
    const viewport = data.viewport || {};
    const tileSize = data.tiles?.size || 16;

    document.getElementById('level-name').value = data.meta?.name || 'Starter Level';
    document.getElementById('level-description').value = data.meta?.description || 'A handcrafted starter scene.';
    document.getElementById('level-width').value = data.tiles?.width || Math.round(viewport.width / tileSize) || 12;
    document.getElementById('level-height').value = data.tiles?.height || Math.round(viewport.height / tileSize) || 8;
    document.getElementById('tile-size').value = tileSize;
  }

  createLevel() {
    this.currentLevel = this.buildLevelFromForm();
    this.currentLevel.obstacles = this.createDefaultBorder(this.currentLevel);
    this.renderCurrentLevel();
    this.updateInspector();
    this.persistLevel();
    this.showStatus(`Level "${this.currentLevel.meta.name}" created.`);
  }

  handleCanvasClick(event) {
    if (!this.currentLevel) {
      return;
    }

    const rect = this.canvas.getBoundingClientRect();
    const tileSize = this.currentLevel.tiles.size;
    const x = Math.floor((event.clientX - rect.left) / tileSize);
    const y = Math.floor((event.clientY - rect.top) / tileSize);

    if (x < 0 || y < 0 || x >= this.currentLevel.tiles.width || y >= this.currentLevel.tiles.height) {
      return;
    }

    const coordKey = `${x},${y}`;
    const currentWalls = this.getWallCoordinates();

    if (this.editTool === 'erase') {
      const remaining = currentWalls.filter((entry) => entry !== coordKey);
      this.setWallCoordinates(remaining);
      this.showStatus(`Erased tile ${coordKey}.`);
    } else if (this.editTool === 'player') {
      this.currentLevel = this.buildLevelFromForm();
      this.currentLevel.player.x = x * this.currentLevel.tiles.size;
      this.currentLevel.player.y = y * this.currentLevel.tiles.size;
      this.showStatus(`Player placed at tile ${coordKey}.`);
    } else if (this.editTool === 'goal') {
      this.currentLevel = this.buildLevelFromForm();
      this.currentLevel.goal.x = x * this.currentLevel.tiles.size;
      this.currentLevel.goal.y = y * this.currentLevel.tiles.size;
      this.showStatus(`Goal placed at tile ${coordKey}.`);
    } else {
      if (!currentWalls.includes(coordKey)) {
        currentWalls.push(coordKey);
      }
      this.setWallCoordinates(currentWalls);
      this.showStatus(`Placed wall at ${coordKey}.`);
    }

    if (this.editTool !== 'player' && this.editTool !== 'goal') {
      this.currentLevel = this.buildLevelFromForm();
      this.currentLevel.obstacles = this.createDefaultBorder(this.currentLevel);
    }
    this.renderCurrentLevel();
    this.updateInspector();
    this.persistLevel();
  }

  getWallCoordinates() {
    return Array.isArray(this.currentLevel?.obstacles)
      ? this.currentLevel.obstacles.map((obstacle) => `${Math.round(obstacle.x / this.currentLevel.tiles.size)},${Math.round(obstacle.y / this.currentLevel.tiles.size)}`)
      : [];
  }

  setWallCoordinates(coordinates) {
    const walls = coordinates.map((entry) => {
      const [xText, yText] = entry.split(',');
      const x = Number(xText);
      const y = Number(yText);
      return {
        x: x * this.currentLevel.tiles.size,
        y: y * this.currentLevel.tiles.size,
        width: this.currentLevel.tiles.size,
        height: this.currentLevel.tiles.size,
        color: '#475569'
      };
    });
    this.currentLevel.obstacles = walls;
  }

  buildLevelFromForm() {
    const width = Number(document.getElementById('level-width').value || 12);
    const height = Number(document.getElementById('level-height').value || 8);
    const tileSize = Number(document.getElementById('tile-size').value || 16);
    const name = document.getElementById('level-name').value.trim() || 'Untitled Level';
    const description = document.getElementById('level-description').value.trim() || 'A new level.';
    const player = {
      x: (this.currentLevel?.player?.x ?? 1 * tileSize),
      y: (this.currentLevel?.player?.y ?? 1 * tileSize),
      size: Math.max(16, Math.round(tileSize * 0.5)),
      speed: 220,
      color: '#2563eb'
    };
    const goal = {
      x: (this.currentLevel?.goal?.x ?? 10 * tileSize),
      y: (this.currentLevel?.goal?.y ?? 6 * tileSize),
      width: tileSize,
      height: tileSize,
      color: '#f59e0b'
    };
    const walls = this.parseWallTiles(tileSize, width, height);

    return {
      meta: {
        name,
        description,
        source: 'editor',
        author: 'Editor'
      },
      viewport: {
        width: width * tileSize,
        height: height * tileSize
      },
      player,
      goal,
      obstacles: walls,
      palette: {
        background: '#eef4ff',
        border: '#cbd5e1',
        text: '#0f172a',
        wall: '#475569'
      },
      tiles: {
        size: tileSize,
        width,
        height
      }
    };
  }

  parseWallTiles(tileSize, width, height) {
    const walls = this.currentLevel?.obstacles || [];
    return walls.map((obstacle) => ({
      x: Math.max(0, Math.min(width - 1, Math.round(obstacle.x / tileSize))) * tileSize,
      y: Math.max(0, Math.min(height - 1, Math.round(obstacle.y / tileSize))) * tileSize,
      width: tileSize,
      height: tileSize,
      color: '#475569'
    }));
  }

  createDefaultBorder(level) {
    const { tiles, viewport } = level;
    const border = [];
    const tileSize = tiles.size;
    const width = tiles.width;
    const height = tiles.height;

    for (let x = 0; x < width; x += 1) {
      border.push({ x: x * tileSize, y: 0, width: tileSize, height: tileSize, color: '#475569' });
      border.push({ x: x * tileSize, y: (height - 1) * tileSize, width: tileSize, height: tileSize, color: '#475569' });
    }
    for (let y = 1; y < height - 1; y += 1) {
      border.push({ x: 0, y: y * tileSize, width: tileSize, height: tileSize, color: '#475569' });
      border.push({ x: (width - 1) * tileSize, y: y * tileSize, width: tileSize, height: tileSize, color: '#475569' });
    }

    const existingWalls = (level.obstacles || []).filter((obstacle) => obstacle.x !== undefined && obstacle.y !== undefined);
    const merged = [...existingWalls, ...border];
    return merged.filter((wall, index, array) => array.findIndex((candidate) => candidate.x === wall.x && candidate.y === wall.y) === index);
  }

  renderCurrentLevel() {
    if (!this.canvas || !this.context || !this.currentLevel) {
      return;
    }

    const { viewport, player, goal, obstacles, palette, tiles } = this.currentLevel;
    this.canvas.width = viewport.width;
    this.canvas.height = viewport.height;
    this.context = this.canvas.getContext('2d');
    this.context.clearRect(0, 0, viewport.width, viewport.height);
    this.context.fillStyle = palette.background;
    this.context.fillRect(0, 0, viewport.width, viewport.height);

    this.context.strokeStyle = palette.border;
    this.context.strokeRect(0.5, 0.5, viewport.width - 1, viewport.height - 1);
    for (let x = 0; x <= tiles.width; x += 1) {
      this.context.beginPath();
      this.context.moveTo(x * tiles.size, 0);
      this.context.lineTo(x * tiles.size, viewport.height);
      this.context.stroke();
    }
    for (let y = 0; y <= tiles.height; y += 1) {
      this.context.beginPath();
      this.context.moveTo(0, y * tiles.size);
      this.context.lineTo(viewport.width, y * tiles.size);
      this.context.stroke();
    }

    this.context.fillStyle = palette.wall;
    obstacles.forEach((obstacle) => {
      this.context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
    });

    this.context.fillStyle = goal.color;
    this.context.fillRect(goal.x, goal.y, goal.width, goal.height);

    this.context.fillStyle = player.color;
    this.context.fillRect(player.x, player.y, player.size, player.size);
  }

  updateInspector() {
    if (!this.currentLevel) {
      return;
    }

    this.jsonOutput.textContent = JSON.stringify(this.currentLevel, null, 2);
    this.jsonOutput.dataset.levelName = this.currentLevel.meta.name;
  }

  persistLevel() {
    if (!this.currentLevel) {
      return;
    }

    window.localStorage.setItem('editor-created-level', JSON.stringify(this.currentLevel));
  }

  exportLevelJson() {
    if (!this.currentLevel) {
      return;
    }

    const json = JSON.stringify(this.currentLevel, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      this.showStatus('Level JSON copied to clipboard.');
    }).catch(() => {
      this.showStatus('Unable to copy JSON to clipboard.');
    });
  }

  showStatus(message) {
    if (this.statusEl) {
      this.statusEl.textContent = message;
    }
  }
}
