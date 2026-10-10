import { getSampleProjectData } from '../shared/sampleGameData.js';
import { normalizeLevelData, validateLevelData } from '../shared/levelSchema.js';
import { normalizeProjectData } from '../shared/projectSchema.js';

const DRAFT_KEY = 'editor-created-level';
const PLAYTEST_KEY = 'editor-playtest-level';
const MAX_HISTORY = 100;

function rectanglesOverlap(first, second) {
  return first.x < second.x + second.width
    && first.x + first.width > second.x
    && first.y < second.y + second.height
    && first.y + first.height > second.y;
}

export function applyObjectProperties(levelData, selection, values) {
  if (!selection || !['player', 'goal', 'wall'].includes(selection.type)) {
    throw new Error('Select a player, goal, or wall first.');
  }
  const level = JSON.parse(JSON.stringify(levelData));
  const target = selection.type === 'player'
    ? level.player
    : selection.type === 'goal'
      ? level.goal
      : level.obstacles[selection.index];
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

  if (selection.type === 'wall') {
    const tileSize = level.tiles?.size || 1;
    if (numericProperties.some((property) => target[property] % tileSize !== 0)) {
      throw new Error(`Wall position and dimensions must align to the ${tileSize}px tile grid.`);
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

export default class Editor {
  constructor() {
    this.form = document.getElementById('level-form');
    this.canvas = document.getElementById('editor-canvas');
    this.jsonOutput = document.getElementById('json-output');
    this.statusEl = document.getElementById('editor-status');
    this.context = this.canvas?.getContext('2d') ?? null;
    this.currentProject = null;
    this.currentSceneId = null;
    this.currentEntryPointId = null;
    this.currentLevel = null;
    this.selectedObject = null;
    this.editTool = 'wall';
    this.isPointerDown = false;
    this.gestureSnapshot = null;
    this.lastPaintedCell = null;
    this.history = [];
    this.historyIndex = -1;
  }

  init() {
    this.bindEvents();
    if (!this.restoreDraft()) this.loadSampleLevel();
  }

  bindEvents() {
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.createLevel();
    });
    document.getElementById('load-sample-button')?.addEventListener('click', () => this.loadSampleLevel());
    document.getElementById('refresh-preview-button')?.addEventListener('click', () => this.renderCurrentLevel());
    document.getElementById('export-json-button')?.addEventListener('click', () => this.copyLevelJson());
    document.getElementById('download-json-button')?.addEventListener('click', () => this.downloadLevelJson());
    document.getElementById('import-json-file')?.addEventListener('change', (event) => this.importLevelFile(event));
    document.getElementById('undo-button')?.addEventListener('click', () => this.undo());
    document.getElementById('redo-button')?.addEventListener('click', () => this.redo());
    document.getElementById('playtest-button')?.addEventListener('click', () => this.playtest());
    document.getElementById('scene-selector')?.addEventListener('change', (event) => this.switchScene(event.target.value));
    document.getElementById('object-selector')?.addEventListener('change', (event) => this.selectObjectFromControl(event.target.value));
    document.getElementById('property-form')?.addEventListener('submit', (event) => this.applySelectedProperties(event));

    document.getElementById('edit-tool')?.addEventListener('change', (event) => {
      this.editTool = event.target.value;
      this.showStatus(`Tool set to ${this.editTool}.`);
    });
    document.getElementById('place-player-button')?.addEventListener('click', () => this.setTool('player'));
    document.getElementById('place-goal-button')?.addEventListener('click', () => this.setTool('goal'));

    this.canvas?.addEventListener('pointerdown', (event) => this.beginGesture(event));
    this.canvas?.addEventListener('pointermove', (event) => this.continueGesture(event));
    this.canvas?.addEventListener('pointerup', () => this.finishGesture());
    this.canvas?.addEventListener('pointercancel', () => this.finishGesture());
    window.addEventListener('pointerup', () => this.finishGesture());
    window.addEventListener('keydown', (event) => this.handleHistoryShortcut(event));
  }

  setTool(tool) {
    this.editTool = tool;
    const select = document.getElementById('edit-tool');
    if (select) select.value = tool;
    this.showStatus(tool === 'player' || tool === 'goal'
      ? `Click the preview to place the ${tool}.`
      : `Tool set to ${tool}.`);
  }

  handleHistoryShortcut(event) {
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    if (event.shiftKey) this.redo();
    else this.undo();
  }

  restoreDraft() {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      this.loadLevelData(data, `Restored draft "${data.name || data.meta?.name || 'Untitled Level'}".`);
      return true;
    } catch (error) {
      this.showStatus(`Saved draft could not be restored: ${error.message}`);
      return false;
    }
  }

  loadSampleLevel() {
    this.loadLevelData(getSampleProjectData(), 'Loaded the sample project.');
  }

  loadLevelData(data, message = 'Level loaded.') {
    const project = normalizeProjectData(data);
    this.currentProject = project;
    this.currentSceneId = null;
    this.currentEntryPointId = null;
    this.currentLevel = null;
    this.activateScene(this.currentProject.startSceneId);
    this.showStatus(message);
  }

  switchScene(sceneId) {
    if (!this.currentProject || sceneId === this.currentSceneId) return;
    this.activateScene(sceneId);
    const scene = this.currentProject.scenes.find((candidate) => candidate.id === sceneId);
    this.showStatus(`Editing scene "${scene.name}".`);
  }

  activateScene(sceneId) {
    this.syncActiveSceneToProject();
    const scene = this.currentProject.scenes.find((candidate) => candidate.id === sceneId);
    if (!scene) throw new Error(`Scene "${sceneId}" does not exist in this project.`);
    const level = normalizeLevelData(scene.level);
    const entryPoint = scene.entryPoints[0];
    level.player.x = entryPoint.x;
    level.player.y = entryPoint.y;
    const tileSize = Number(level.tiles?.size) || 20;
    const tiles = {
      size: tileSize,
      width: Number(level.tiles?.width) || Math.max(1, Math.ceil(level.viewport.width / tileSize)),
      height: Number(level.tiles?.height) || Math.max(1, Math.ceil(level.viewport.height / tileSize))
    };
    level.tiles = tiles;
    level.viewport = { width: tiles.width * tileSize, height: tiles.height * tileSize };
    level.player.x = Math.min(level.player.x, level.viewport.width - level.player.size);
    level.player.y = Math.min(level.player.y, level.viewport.height - level.player.size);
    level.goal.x = Math.min(level.goal.x, level.viewport.width - level.goal.width);
    level.goal.y = Math.min(level.goal.y, level.viewport.height - level.goal.height);
    level.obstacles = this.rasterizeObstacles(level.obstacles, tiles);
    this.currentSceneId = scene.id;
    this.currentEntryPointId = entryPoint.id;
    this.currentLevel = level;
    this.selectedObject = null;
    this.syncActiveSceneToProject();
    this.populateForm(level);
    this.populateSceneSelector();
    this.resetHistory();
    this.renderCurrentLevel();
    this.renderPropertyInspector();
    this.updateInspector();
    this.persistLevel();
  }

  populateSceneSelector() {
    const selector = document.getElementById('scene-selector');
    if (!selector || !this.currentProject) return;
    selector.replaceChildren();
    this.currentProject.scenes.forEach((scene) => {
      const option = document.createElement('option');
      option.value = scene.id;
      option.textContent = scene.name;
      selector.append(option);
    });
    selector.value = this.currentSceneId;
  }

  selectObjectFromControl(value) {
    if (value === 'player' || value === 'goal') {
      this.selectedObject = { type: value };
    } else if (value.startsWith('wall:')) {
      this.selectedObject = { type: 'wall', index: Number(value.slice(5)) };
    } else {
      this.selectedObject = null;
    }
    this.renderCurrentLevel();
    this.renderPropertyInspector();
  }

  populateForm(data) {
    const setValue = (id, value) => {
      const input = document.getElementById(id);
      if (input) input.value = value;
    };
    setValue('level-name', data.meta?.name || 'Starter Level');
    setValue('level-description', data.meta?.description || 'A handcrafted starter scene.');
    setValue('level-width', data.tiles?.width || 12);
    setValue('level-height', data.tiles?.height || 8);
    setValue('tile-size', data.tiles?.size || 16);
  }

  createLevel() {
    const before = this.snapshot();
    const level = this.buildLevelFromForm();
    if (!this.currentLevel) level.obstacles = this.createDefaultBorder(level);
    this.currentLevel = level;
    this.commitSnapshot(before);
    this.finishEdit(`Level "${level.meta.name}" updated.`);
  }

  buildLevelFromForm() {
    const readNumber = (id, fallback) => {
      const value = Number(document.getElementById(id)?.value);
      return Number.isFinite(value) && value > 0 ? value : fallback;
    };
    const width = Math.min(80, Math.max(2, Math.floor(readNumber('level-width', 12))));
    const height = Math.min(60, Math.max(2, Math.floor(readNumber('level-height', 8))));
    const tileSize = Math.min(128, Math.max(8, Math.floor(readNumber('tile-size', 16))));
    const name = document.getElementById('level-name')?.value.trim() || 'Untitled Level';
    const description = document.getElementById('level-description')?.value.trim() || 'A new level.';
    const viewport = { width: width * tileSize, height: height * tileSize };
    const previous = this.currentLevel;
    const playerSize = Math.min(previous?.player?.size || Math.max(12, tileSize * 0.6), tileSize);
    const goalSize = Math.min(previous?.goal?.width || tileSize, tileSize);
    const player = {
      ...(previous?.player || {}),
      x: Math.min(Math.max(0, previous?.player?.x ?? tileSize), viewport.width - playerSize),
      y: Math.min(Math.max(0, previous?.player?.y ?? tileSize), viewport.height - playerSize),
      size: playerSize,
      speed: previous?.player?.speed || 220,
      color: previous?.player?.color || '#2563eb'
    };
    const goal = {
      ...(previous?.goal || {}),
      x: Math.min(Math.max(0, previous?.goal?.x ?? viewport.width - tileSize * 2), viewport.width - goalSize),
      y: Math.min(Math.max(0, previous?.goal?.y ?? viewport.height - tileSize * 2), viewport.height - goalSize),
      width: goalSize,
      height: Math.min(previous?.goal?.height || goalSize, tileSize),
      color: previous?.goal?.color || '#f59e0b'
    };
    const tiles = { size: tileSize, width, height };
    return {
      schemaVersion: 1,
      meta: { name, description, source: 'editor', author: 'Editor' },
      viewport,
      player,
      goal,
      obstacles: this.rasterizeObstacles(previous?.obstacles || [], tiles),
      palette: { ...(previous?.palette || {}), wall: previous?.palette?.wall || '#475569' },
      tiles
    };
  }

  rasterizeObstacles(obstacles, tiles) {
    const cells = new Set();
    obstacles.forEach((obstacle) => {
      const startX = Math.floor(obstacle.x / tiles.size);
      const startY = Math.floor(obstacle.y / tiles.size);
      const endX = Math.ceil((obstacle.x + obstacle.width) / tiles.size);
      const endY = Math.ceil((obstacle.y + obstacle.height) / tiles.size);
      for (let y = Math.max(0, startY); y < Math.min(tiles.height, endY); y += 1) {
        for (let x = Math.max(0, startX); x < Math.min(tiles.width, endX); x += 1) cells.add(`${x},${y}`);
      }
    });
    return this.wallObjectsFromCells(cells, tiles.size);
  }

  createDefaultBorder(level) {
    const cells = this.getWallCoordinates();
    const { width, height } = level.tiles;
    for (let x = 0; x < width; x += 1) {
      cells.add(`${x},0`);
      cells.add(`${x},${height - 1}`);
    }
    for (let y = 0; y < height; y += 1) {
      cells.add(`0,${y}`);
      cells.add(`${width - 1},${y}`);
    }
    return this.wallObjectsFromCells(cells, level.tiles.size);
  }

  wallObjectsFromCells(cells, tileSize) {
    return [...cells].map((cell) => {
      const [x, y] = cell.split(',').map(Number);
      return { x: x * tileSize, y: y * tileSize, width: tileSize, height: tileSize, color: '#475569' };
    });
  }

  getWallCoordinates() {
    const tileSize = this.currentLevel?.tiles?.size || 1;
    const cells = new Set();
    (this.currentLevel?.obstacles || []).forEach((wall) => {
      const startX = Math.floor(wall.x / tileSize);
      const startY = Math.floor(wall.y / tileSize);
      const endX = Math.ceil((wall.x + wall.width) / tileSize);
      const endY = Math.ceil((wall.y + wall.height) / tileSize);
      for (let y = startY; y < endY; y += 1) {
        for (let x = startX; x < endX; x += 1) cells.add(`${x},${y}`);
      }
    });
    return cells;
  }

  cellFromPointer(event) {
    const point = this.pointFromPointer(event);
    if (!point) return null;
    const { size, width, height } = this.currentLevel.tiles;
    const x = Math.floor(point.x / size);
    const y = Math.floor(point.y / size);
    return x >= 0 && y >= 0 && x < width && y < height ? { x, y } : null;
  }

  pointFromPointer(event) {
    if (!this.canvas || !this.currentLevel) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (event.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (event.clientY - rect.top) * (this.canvas.height / rect.height)
    };
  }

  selectAtPointer(event) {
    const point = this.pointFromPointer(event);
    if (!point) return;
    const contains = (rectangle) => point.x >= rectangle.x && point.x <= rectangle.x + rectangle.width
      && point.y >= rectangle.y && point.y <= rectangle.y + rectangle.height;
    const player = {
      x: this.currentLevel.player.x,
      y: this.currentLevel.player.y,
      width: this.currentLevel.player.size,
      height: this.currentLevel.player.size
    };
    let selection = null;
    if (contains(player)) selection = { type: 'player' };
    else if (contains(this.currentLevel.goal)) selection = { type: 'goal' };
    else {
      for (let index = this.currentLevel.obstacles.length - 1; index >= 0; index -= 1) {
        if (contains(this.currentLevel.obstacles[index])) {
          selection = { type: 'wall', index };
          break;
        }
      }
    this.renderPropertyInspector();
    }
    this.selectedObject = selection;
    this.renderCurrentLevel();
    this.renderPropertyInspector();
    this.showStatus(selection ? `Selected ${selection.type}.` : 'No object selected.');
  }

  beginGesture(event) {
    if (event.button !== 0 || !this.currentLevel) return;
    if (this.editTool === 'select') {
      this.selectAtPointer(event);
      return;
    }
    const cell = this.cellFromPointer(event);
    if (!cell) return;
    this.isPointerDown = true;
    this.gestureSnapshot = this.snapshot();
    this.lastPaintedCell = null;
    this.canvas.setPointerCapture?.(event.pointerId);
    if (this.editTool === 'player' || this.editTool === 'goal') {
      this.applyToolToCell(cell);
      this.finishGesture();
      return;
    }
    this.applyToolToCell(cell);
  }

  continueGesture(event) {
    if (!this.isPointerDown || !['wall', 'erase'].includes(this.editTool)) return;
    const cell = this.cellFromPointer(event);
    if (cell) this.applyToolToCell(cell);
  }

  applyToolToCell({ x, y }) {
    const key = `${x},${y}`;
    if (key === this.lastPaintedCell) return;
    this.lastPaintedCell = key;
    const tileSize = this.currentLevel.tiles.size;
    if (this.editTool === 'player' || this.editTool === 'goal') {
      const entity = this.currentLevel[this.editTool];
      entity.x = x * tileSize;
      entity.y = y * tileSize;
      this.selectedObject = { type: this.editTool };
      const walls = this.getWallCoordinates();
      walls.delete(key);
      this.currentLevel.obstacles = this.wallObjectsFromCells(walls, tileSize);
    } else {
      this.selectedObject = null;
      const walls = this.getWallCoordinates();
      if (this.editTool === 'erase') walls.delete(key);
      else walls.add(key);
      this.currentLevel.obstacles = this.wallObjectsFromCells(walls, tileSize);
    }
    this.renderCurrentLevel();
    this.updateInspector();
  }

  finishGesture() {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;
    const before = this.gestureSnapshot;
    this.gestureSnapshot = null;
    if (before && before !== this.snapshot()) {
      this.commitSnapshot(before);
      this.finishEdit(`${this.editTool === 'erase' ? 'Erased' : 'Edited'} level.`);
    }
    this.lastPaintedCell = null;
  }

  snapshot() {
    return this.currentLevel ? JSON.stringify(this.currentLevel) : null;
  }

  resetHistory() {
    this.history = [this.snapshot()];
    this.historyIndex = 0;
    this.updateHistoryButtons();
  }

  commitSnapshot(before) {
    const current = this.snapshot();
    if (current === before) return;
    this.history = this.history.slice(0, this.historyIndex + 1);
    if (this.history[this.history.length - 1] !== before) this.history.push(before);
    this.history.push(current);
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.historyIndex = this.history.length - 1;
    this.updateHistoryButtons();
  }

  undo() {
    if (this.historyIndex <= 0) return;
    this.historyIndex -= 1;
    this.restoreSnapshot(this.history[this.historyIndex]);
    this.finishEdit('Undid the last edit.');
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex += 1;
    this.restoreSnapshot(this.history[this.historyIndex]);
    this.finishEdit('Redid the last edit.');
  }

  restoreSnapshot(snapshot) {
    this.currentLevel = normalizeLevelData(JSON.parse(snapshot));
    this.populateForm(this.currentLevel);
    this.renderCurrentLevel();
    this.renderPropertyInspector();
    this.updateInspector();
  }

  updateHistoryButtons() {
    const undo = document.getElementById('undo-button');
    const redo = document.getElementById('redo-button');
    if (undo) undo.disabled = this.historyIndex <= 0;
    if (redo) redo.disabled = this.historyIndex >= this.history.length - 1;
  }

  finishEdit(message) {
    this.renderCurrentLevel();
    this.updateInspector();
    this.persistLevel();
    this.showStatus(message);
  }

  renderCurrentLevel() {
    if (!this.canvas || !this.context || !this.currentLevel) return;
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
    obstacles.forEach((obstacle) => {
      this.context.fillStyle = obstacle.color || palette.wall;
      this.context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
    });
    this.context.fillStyle = goal.color;
    this.context.fillRect(goal.x, goal.y, goal.width, goal.height);
    this.context.fillStyle = player.color;
    this.context.fillRect(player.x, player.y, player.size, player.size);

    const selected = this.getSelectedObject();
    if (selected) {
      const rectangle = this.selectedObject.type === 'player'
        ? { x: selected.x, y: selected.y, width: selected.size, height: selected.size }
        : selected;
      this.context.save();
      this.context.strokeStyle = '#0f766e';
      this.context.lineWidth = 2;
      this.context.setLineDash([4, 3]);
      this.context.strokeRect(rectangle.x + 1, rectangle.y + 1, rectangle.width - 2, rectangle.height - 2);
      this.context.restore();
    }
  }

  getSelectedObject() {
    if (!this.selectedObject || !this.currentLevel) return null;
    if (this.selectedObject.type === 'player') return this.currentLevel.player;
    if (this.selectedObject.type === 'goal') return this.currentLevel.goal;
    if (this.selectedObject.type === 'wall') return this.currentLevel.obstacles[this.selectedObject.index] || null;
    return null;
  }

  renderPropertyInspector() {
    const form = document.getElementById('property-form');
    const heading = document.getElementById('selected-object-name');
    const selector = document.getElementById('object-selector');
    if (!form || !heading) return;
    const selected = this.getSelectedObject();
    const type = selected ? this.selectedObject.type : null;
    if (selector) {
      selector.replaceChildren();
      const emptyOption = document.createElement('option');
      emptyOption.value = '';
      emptyOption.textContent = 'No object selected';
      selector.append(emptyOption);
      [['player', 'Player'], ['goal', 'Goal']].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        selector.append(option);
      });
      this.currentLevel.obstacles.forEach((wall, index) => {
        const option = document.createElement('option');
        option.value = `wall:${index}`;
        option.textContent = `Wall ${index + 1} (${wall.x}, ${wall.y})`;
        selector.append(option);
      });
      selector.value = this.selectedObject?.type === 'wall'
        ? `wall:${this.selectedObject.index}`
        : this.selectedObject?.type || '';
    }
    heading.textContent = type ? `Selected ${type}` : 'No object selected';
    form.hidden = !selected;
    if (!selected) return;

    const visibleGroups = new Set(['position', 'color']);
    if (type === 'player') {
      visibleGroups.add('size');
      visibleGroups.add('speed');
    } else {
      visibleGroups.add('dimensions');
    }
    document.querySelectorAll('[data-property-group]').forEach((group) => {
      group.hidden = !visibleGroups.has(group.dataset.propertyGroup);
    });

    document.getElementById('property-x').value = selected.x;
    document.getElementById('property-y').value = selected.y;
    document.getElementById('property-color').value = selected.color;
    if (type === 'player') {
      document.getElementById('property-size').value = selected.size;
      document.getElementById('property-speed').value = selected.speed;
    } else {
      document.getElementById('property-width').value = selected.width;
      document.getElementById('property-height').value = selected.height;
    }
  }

  applySelectedProperties(event) {
    event.preventDefault();
    const before = this.snapshot();
    const values = {
      x: document.getElementById('property-x').value,
      y: document.getElementById('property-y').value,
      color: document.getElementById('property-color').value
    };
    if (this.selectedObject?.type === 'player') {
      values.size = document.getElementById('property-size').value;
      values.speed = document.getElementById('property-speed').value;
    } else {
      values.width = document.getElementById('property-width').value;
      values.height = document.getElementById('property-height').value;
    }
    try {
      this.currentLevel = applyObjectProperties(this.currentLevel, this.selectedObject, values);
      this.commitSnapshot(before);
      this.finishEdit(`Updated ${this.selectedObject.type} properties.`);
      this.renderPropertyInspector();
    } catch (error) {
      this.showStatus(`Properties not applied: ${error.message}`);
    }
  }

  updateInspector() {
    if (!this.currentLevel || !this.jsonOutput) return;
    const project = this.getProjectData();
    this.jsonOutput.textContent = JSON.stringify(project, null, 2);
    this.jsonOutput.dataset.levelName = project.name;
  }

  syncActiveSceneToProject() {
    if (!this.currentProject || !this.currentLevel) return;
    this.currentProject.scenes = this.currentProject.scenes.map((scene) => {
      if (scene.id !== this.currentSceneId) return scene;
      return {
        ...scene,
        level: this.currentLevel,
        entryPoints: scene.entryPoints.map((entryPoint) => entryPoint.id === this.currentEntryPointId
          ? { ...entryPoint, x: this.currentLevel.player.x, y: this.currentLevel.player.y }
          : entryPoint)
      };
    });
  }

  getProjectData() {
    this.syncActiveSceneToProject();
    return this.currentProject;
  }

  getPlaytestProjectData() {
    const project = JSON.parse(JSON.stringify(this.getProjectData()));
    project.startSceneId = this.currentSceneId;
    return project;
  }

  persistLevel() {
    if (!this.currentLevel) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(this.getProjectData()));
    } catch (error) {
      this.showStatus(`Draft could not be saved: ${error.message}`);
    }
  }

  async copyLevelJson() {
    if (!this.currentLevel) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.getProjectData(), null, 2));
      this.showStatus('Project JSON copied to clipboard.');
    } catch {
      this.showStatus('Clipboard access is unavailable. Use Download JSON instead.');
    }
  }

  downloadLevelJson() {
    if (!this.currentLevel) return;
    const project = this.getProjectData();
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.json`;
    link.click();
    URL.revokeObjectURL(url);
    this.showStatus('Level JSON downloaded.');
  }

  async importLevelFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      this.loadLevelData(JSON.parse(await file.text()), `Imported "${file.name}".`);
    } catch (error) {
      this.showStatus(`Import failed: ${error.message}`);
    } finally {
      event.target.value = '';
    }
  }

  playtest() {
    if (!this.currentLevel) return;
    try {
      window.localStorage.setItem(PLAYTEST_KEY, JSON.stringify(this.getPlaytestProjectData()));
      window.open('../engine/index.html?playtest=1', '_blank', 'noopener');
      this.showStatus('Opened a playtest in a new tab.');
    } catch (error) {
      this.showStatus(`Playtest could not be opened: ${error.message}`);
    }
  }

  showStatus(message) {
    if (this.statusEl) this.statusEl.textContent = message;
  }
}