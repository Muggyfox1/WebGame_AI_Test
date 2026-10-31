import { getSampleProjectData } from '../shared/sampleGameData.js';
import { normalizeLevelData, validateLevelData } from '../shared/levelSchema.js';
import { normalizeProjectData, validateProjectData } from '../shared/projectSchema.js';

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

export function buildRoomGraph(project, currentSceneId) {
  const rooms = project.scenes.map((scene, index) => ({
    id: scene.id,
    name: scene.name,
    index,
    isStart: scene.id === project.startSceneId,
    isCurrent: scene.id === currentSceneId,
    entryPoints: scene.entryPoints || []
  }));
  const edges = [];

  project.scenes.forEach((scene) => {
    (scene.level.entities?.doors || []).forEach((door) => {
      const destination = project.scenes.find((candidate) => candidate.id === door.targetSceneId);
      if (!destination) return;
      const entryPoint = destination.entryPoints?.find((candidate) => candidate.id === door.targetEntryPointId);
      edges.push({
        source: scene.id,
        target: destination.id,
        type: 'door',
        label: `${door.name || door.id} → ${entryPoint?.name || door.targetEntryPointId}`
      });
    });
    (scene.transitions || []).forEach((transition) => {
      const destination = project.scenes.find((candidate) => candidate.id === transition.action.sceneId);
      if (!destination) return;
      const entryPoint = destination.entryPoints?.find((candidate) => candidate.id === transition.action.entryPointId);
      edges.push({
        source: scene.id,
        target: destination.id,
        type: 'transition',
        label: `Goal → ${entryPoint?.name || transition.action.entryPointId}`
      });
    });
  });

  return { rooms, edges };
}

export function layoutRoomGraph(rooms, savedPositions = new Map()) {
  const columns = Math.min(3, Math.max(1, rooms.length));
  const columnGap = 285;
  const rowGap = 175;
  const nodeWidth = 230;
  const nodeHeight = 120;
  const margin = 35;
  const positions = new Map(rooms.map((room) => {
    const saved = savedPositions.get(room.id);
    return [room.id, saved
      ? { x: Math.max(margin, saved.x), y: Math.max(margin, saved.y) }
      : {
        x: margin + (room.index % columns) * columnGap,
        y: margin + Math.floor(room.index / columns) * rowGap
      }];
  }));
  const width = Math.max(
    margin * 2 + columns * columnGap,
    ...[...positions.values()].map(({ x }) => x + nodeWidth + margin)
  );
  const height = Math.max(
    margin * 2 + Math.ceil(rooms.length / columns) * rowGap,
    ...[...positions.values()].map(({ y }) => y + nodeHeight + margin)
  );
  return { positions, width, height, nodeWidth, nodeHeight };
}

export default class Editor {
  constructor() {
    this.form = document.getElementById('level-form');
    this.canvas = document.getElementById('editor-canvas');
    this.statusEl = document.getElementById('editor-status');
    this.context = this.canvas?.getContext('2d') ?? null;
    this.currentProject = null;
    this.currentSceneId = null;
    this.currentEntryPointId = null;
    this.currentLevel = null;
    this.selectedObject = null;
    this.editTool = 'select';
    this.isPointerDown = false;
    this.gestureSnapshot = null;
    this.gestureKind = null;
    this.objectDrag = null;
    this.lastPaintedCell = null;
    this.history = [];
    this.historyIndex = -1;
    this.graphPositions = new Map();
    this.graphDrag = null;
    this.graphSuppressClickUntil = 0;
  }

  init() {
    this.editTool = 'select';
    this.bindEvents();
    this.setTool('select');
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
    document.getElementById('start-scene-selector')?.addEventListener('change', (event) => this.setStartScene(event.target.value));
    document.getElementById('create-scene-button')?.addEventListener('click', () => this.createScene());
    document.getElementById('duplicate-scene-button')?.addEventListener('click', () => this.duplicateScene());
    document.getElementById('rename-scene-button')?.addEventListener('click', () => this.renameScene());
    document.getElementById('delete-scene-button')?.addEventListener('click', () => this.deleteScene());
    document.getElementById('entry-point-selector')?.addEventListener('change', (event) => this.selectEntryPoint(event.target.value));
    document.getElementById('add-entry-point-button')?.addEventListener('click', () => this.addEntryPoint());
    document.getElementById('apply-entry-point-button')?.addEventListener('click', () => this.applyEntryPoint());
    document.getElementById('delete-entry-point-button')?.addEventListener('click', () => this.deleteEntryPoint());
    document.getElementById('transition-scene-selector')?.addEventListener('change', () => this.populateTransitionEntrySelector());
    document.getElementById('door-target-scene')?.addEventListener('change', (event) => {
      this.populateDoorEntrySelector(event.target.value);
    });
    document.getElementById('link-goal-button')?.addEventListener('click', () => this.linkGoalToScene());
    document.getElementById('property-form')?.addEventListener('submit', (event) => this.applySelectedProperties(event));

    document.querySelectorAll('[data-tool]').forEach((button) => {
      button.addEventListener('click', () => this.setTool(button.dataset.tool));
    });
    document.getElementById('scene-tab')?.addEventListener('click', () => this.showWorkspace('scene'));
    document.getElementById('settings-tab')?.addEventListener('click', () => this.showWorkspace('settings'));
    document.getElementById('world-map-tab')?.addEventListener('click', () => this.showWorkspace('world-map'));
    document.getElementById('reset-world-map-button')?.addEventListener('click', () => {
      this.graphPositions.clear();
      this.renderWorldGraph();
    });
    const graphSvg = document.getElementById('world-graph');
    graphSvg?.addEventListener('pointermove', (event) => this.handleGraphPointerMove(event));
    graphSvg?.addEventListener('pointerup', (event) => this.finishGraphDrag(event));
    graphSvg?.addEventListener('pointercancel', (event) => this.finishGraphDrag(event));

    this.canvas?.addEventListener('pointerdown', (event) => this.beginGesture(event));
    this.canvas?.addEventListener('pointermove', (event) => this.continueGesture(event));
    this.canvas?.addEventListener('pointerup', () => this.finishGesture());
    this.canvas?.addEventListener('pointercancel', () => this.finishGesture());
    window.addEventListener('pointerup', () => this.finishGesture());
    window.addEventListener('keydown', (event) => this.handleHistoryShortcut(event));
  }

  setTool(tool) {
    if (!['select', 'wall', 'erase', 'player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(tool)) return;
    this.editTool = tool;
    document.documentElement.dataset.activeTool = tool;
    document.querySelectorAll('[data-tool]').forEach((button) => {
      const active = button.dataset.tool === tool;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const activeToolName = tool === 'pickup'
      ? 'Health'
      : tool === 'hazard'
        ? 'Hazard'
      : `${tool[0].toUpperCase()}${tool.slice(1)}`;
    const activeToolLabel = document.getElementById('active-tool-name');
    const canvasToolLabel = document.getElementById('canvas-active-tool');
    if (activeToolLabel) activeToolLabel.textContent = activeToolName;
    if (canvasToolLabel) canvasToolLabel.textContent = activeToolName;
    const hint = document.getElementById('tool-hint');
    if (hint) {
      hint.textContent = tool === 'select'
        ? 'Click an object to select it, then drag to move it.'
        : tool === 'wall' || tool === 'erase'
          ? `Click or drag to ${tool === 'wall' ? 'paint walls' : 'erase walls'}.`
          : `Click the room canvas to place the ${tool}.`;
    }
    this.showStatus(['player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(tool)
      ? `Place ${activeToolName}: click a cell on the room canvas.`
      : `Active tool: ${tool}.`);
  }

  showWorkspace(name) {
    const workspaces = [
      ['scene', 'scene-tab', 'scene-workspace'],
      ['settings', 'settings-tab', 'settings-workspace'],
      ['world-map', 'world-map-tab', 'world-map-workspace']
    ];
    workspaces.forEach(([workspaceName, tabId, panelId]) => {
      const active = name === workspaceName;
      const tab = document.getElementById(tabId);
      const panel = document.getElementById(panelId);
      tab?.classList.toggle('active', active);
      tab?.setAttribute('aria-selected', String(active));
      if (panel) panel.hidden = !active;
    });
    if (name === 'world-map') this.renderWorldGraph();
  }

  renderWorldGraph() {
    const svg = document.getElementById('world-graph');
    if (!svg || !this.currentProject) return;
    const namespace = 'http://www.w3.org/2000/svg';
    const createSvgElement = (tag, attributes = {}) => {
      const element = document.createElementNS(namespace, tag);
      Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
      return element;
    };
    const graph = buildRoomGraph(this.getProjectData(), this.currentSceneId);
    const { positions, width, height, nodeWidth, nodeHeight } = layoutRoomGraph(graph.rooms, this.graphPositions);
    this.graphLayoutSize = { width, height };
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));

    const defs = createSvgElement('defs');
    [['door', '#52d6bd'], ['transition', '#e8ad56']].forEach(([type, color]) => {
      const marker = createSvgElement('marker', {
        id: `world-graph-arrow-${type}`,
        viewBox: '0 0 10 10',
        refX: '8',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse'
      });
      marker.append(createSvgElement('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color }));
      defs.append(marker);
    });
    svg.append(defs);

    const parallelCounts = new Map();
    graph.edges.forEach((edge) => {
      const key = `${edge.source}\u0000${edge.target}`;
      parallelCounts.set(key, (parallelCounts.get(key) || 0) + 1);
    });
    const parallelIndices = new Map();
    const edgesGroup = createSvgElement('g', { class: 'world-graph-edges' });
    graph.edges.forEach((edge, index) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return;
      const pairKey = `${edge.source}\u0000${edge.target}`;
      const parallelIndex = parallelIndices.get(pairKey) || 0;
      parallelIndices.set(pairKey, parallelIndex + 1);
      const offset = (parallelIndex - (parallelCounts.get(pairKey) - 1) / 2) * 22;
      const sourceCenterX = source.x + nodeWidth / 2;
      const targetCenterX = target.x + nodeWidth / 2;
      const sourceCenterY = source.y + nodeHeight / 2;
      const targetCenterY = target.y + nodeHeight / 2;
      let start;
      let end;
      let controlOffset;
      if (source.x !== target.x) {
        const direction = targetCenterX > sourceCenterX ? 1 : -1;
        start = { x: sourceCenterX + direction * nodeWidth / 2, y: sourceCenterY };
        end = { x: targetCenterX - direction * nodeWidth / 2, y: targetCenterY };
        controlOffset = Math.max(55, Math.abs(end.x - start.x) * 0.42);
        const path = createSvgElement('path', {
          d: `M ${start.x} ${start.y} C ${start.x + direction * controlOffset} ${start.y + offset}, ${end.x - direction * controlOffset} ${end.y + offset}, ${end.x} ${end.y}`,
          class: `graph-edge graph-edge-${edge.type}`,
          'marker-end': `url(#world-graph-arrow-${edge.type})`
        });
        edgesGroup.append(path);
        const label = createSvgElement('text', {
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2 + offset - 9 - (index % 2) * 13,
          class: 'graph-edge-label',
          'text-anchor': 'middle'
        });
        label.textContent = edge.label;
        edgesGroup.append(label);
      } else {
        const direction = targetCenterY > sourceCenterY ? 1 : -1;
        start = { x: sourceCenterX, y: sourceCenterY + direction * nodeHeight / 2 };
        end = { x: targetCenterX, y: targetCenterY - direction * nodeHeight / 2 };
        const side = parallelIndex % 2 ? 1 : -1;
        const bend = 70 + (index % 3) * 24;
        const path = createSvgElement('path', {
          d: `M ${start.x} ${start.y} C ${start.x + side * (bend + offset)} ${start.y + direction * 30}, ${end.x + side * (bend + offset)} ${end.y - direction * 30}, ${end.x} ${end.y}`,
          class: `graph-edge graph-edge-${edge.type}`,
          'marker-end': `url(#world-graph-arrow-${edge.type})`
        });
        edgesGroup.append(path);
        const label = createSvgElement('text', {
          x: sourceCenterX + side * (bend + offset + 6),
          y: (start.y + end.y) / 2,
          class: 'graph-edge-label',
          'text-anchor': side > 0 ? 'start' : 'end'
        });
        label.textContent = edge.label;
        edgesGroup.append(label);
      }
    });
    svg.append(edgesGroup);

    const roomsGroup = createSvgElement('g', { class: 'world-graph-rooms' });
    graph.rooms.forEach((room) => {
      const position = positions.get(room.id);
      const group = createSvgElement('g', {
        class: `graph-room${room.isCurrent ? ' current' : ''}${room.isStart ? ' start' : ''}`,
        role: 'button',
        tabindex: '0',
        'aria-label': `Edit room ${room.name}${room.isStart ? ', world start' : ''}${room.isCurrent ? ', currently open' : ''}`
      });
      group.append(createSvgElement('rect', {
        x: position.x,
        y: position.y,
        width: nodeWidth,
        height: nodeHeight,
        rx: '10',
        class: 'graph-room-card'
      }));
      const title = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 26,
        class: 'graph-room-title'
      });
      title.textContent = room.name;
      group.append(title);
      const badges = [
        room.isStart ? 'WORLD START' : '',
        room.isCurrent ? 'CURRENT ROOM' : ''
      ].filter(Boolean).join(' · ');
      const meta = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 48,
        class: 'graph-room-meta'
      });
      meta.textContent = badges || room.id;
      group.append(meta);
      const entryLabel = room.entryPoints.map((entryPoint) => entryPoint.name || entryPoint.id).join(' · ');
      const entries = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 72,
        class: 'graph-room-entries'
      });
      entries.textContent = entryLabel || 'No entry points';
      group.append(entries);
      const id = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 98,
        class: 'graph-room-id'
      });
      id.textContent = room.id;
      group.append(id);
      const openRoom = () => {
        if (Date.now() < this.graphSuppressClickUntil) return;
        this.switchScene(room.id);
        this.showWorkspace('scene');
      };
      group.addEventListener('click', openRoom);
      group.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const svgRect = svg.getBoundingClientRect();
        if (!svgRect.width || !svgRect.height) return;
        event.preventDefault();
        event.stopPropagation();
        svg.setPointerCapture?.(event.pointerId);
        this.graphDrag = {
          sceneId: room.id,
          pointerId: event.pointerId,
          startClientX: event.clientX,
          startClientY: event.clientY,
          startX: position.x,
          startY: position.y,
          scaleX: this.graphLayoutSize.width / svgRect.width,
          scaleY: this.graphLayoutSize.height / svgRect.height,
          moved: false
        };
      });
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openRoom();
        }
      });
      roomsGroup.append(group);
    });
    svg.append(roomsGroup);
  }

  handleGraphPointerMove(event) {
    const drag = this.graphDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const svg = document.getElementById('world-graph');
    const rect = svg?.getBoundingClientRect();
    if (!svg || !rect?.width || !rect.height) return;
    const deltaX = (event.clientX - drag.startClientX) * drag.scaleX;
    const deltaY = (event.clientY - drag.startClientY) * drag.scaleY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return;
    drag.moved = true;
    this.graphPositions.set(drag.sceneId, {
      x: Math.max(35, drag.startX + deltaX),
      y: Math.max(35, drag.startY + deltaY)
    });
    this.graphSuppressClickUntil = Date.now() + 100;
    this.renderWorldGraph();
  }

  finishGraphDrag(event) {
    if (!this.graphDrag || (event && event.pointerId !== this.graphDrag.pointerId)) return;
    if (this.graphDrag.moved) this.graphSuppressClickUntil = Date.now() + 100;
    this.graphDrag = null;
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
    this.graphPositions.clear();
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
    this.persistLevel();
  }

  populateSceneSelector() {
    const selector = document.getElementById('scene-selector');
    if (!selector || !this.currentProject) return;
    this.populateSelect(selector, this.currentProject.scenes.map((scene) => [scene.id, scene.name]), this.currentSceneId);
    this.populateSelect(
      document.getElementById('start-scene-selector'),
      this.currentProject.scenes.map((scene) => [scene.id, scene.name]),
      this.currentProject.startSceneId
    );
    const scene = this.getCurrentScene();
    const nameInput = document.getElementById('scene-name-input');
    if (nameInput) nameInput.value = scene?.name || '';
    this.populateEntryPointControls();
    this.populateTransitionControls();
  }

  populateSelect(select, options, value) {
    if (!select) return;
    select.replaceChildren();
    options.forEach(([optionValue, label]) => {
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = label;
      select.append(option);
    });
    if (value !== undefined) select.value = value;
  }

  getCurrentScene() {
    return this.currentProject?.scenes.find((scene) => scene.id === this.currentSceneId) || null;
  }

  createSceneId(name) {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scene';
    let id = base;
    let suffix = 2;
    while (this.currentProject.scenes.some((scene) => scene.id === id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    return id;
  }

  createScene() {
    this.syncActiveSceneToProject();
    const name = document.getElementById('scene-name-input')?.value.trim() || 'New Scene';
    const level = this.buildLevelFromForm();
    level.meta.name = name;
    level.meta.description = 'A new scene.';
    level.obstacles = [];
    const tileSize = level.tiles.size;
    level.player.x = tileSize;
    level.player.y = tileSize;
    level.goal.x = Math.max(0, level.viewport.width - tileSize * 2);
    level.goal.y = Math.max(0, level.viewport.height - tileSize * 2);
    level.entities = { enemies: [], pickups: [], doors: [] };
    const id = this.createSceneId(name);
    const scene = {
      id,
      name,
      level,
      controller: { type: 'topDown' },
      entryPoints: [{ id: 'start', name: 'Start', x: level.player.x, y: level.player.y, direction: 'down' }],
      transitions: []
    };
    this.currentProject.scenes.push(scene);
    this.activateScene(id);
    this.finishEdit(`Created scene "${name}".`);
  }

  duplicateScene() {
    this.syncActiveSceneToProject();
    const source = this.getCurrentScene();
    const name = `${source.name} Copy`;
    const duplicate = JSON.parse(JSON.stringify(source));
    duplicate.id = this.createSceneId(name);
    duplicate.name = name;
    duplicate.transitions = [];
    this.currentProject.scenes.push(duplicate);
    this.activateScene(duplicate.id);
    this.finishEdit(`Duplicated scene as "${name}".`);
  }

  renameScene() {
    const scene = this.getCurrentScene();
    const name = document.getElementById('scene-name-input')?.value.trim();
    if (!name) {
      this.showStatus('Enter a scene name first.');
      return;
    }
    scene.name = name;
    scene.level.meta.name = name;
    this.currentLevel.meta.name = name;
    this.populateSceneSelector();
    this.finishEdit(`Renamed scene to "${name}".`);
  }

  setStartScene(sceneId) {
    if (!this.currentProject.scenes.some((scene) => scene.id === sceneId)) return;
    this.currentProject.startSceneId = sceneId;
    this.persistLevel();
    this.showStatus(`Project start scene set to "${this.currentProject.scenes.find((scene) => scene.id === sceneId).name}".`);
  }

  deleteScene() {
    const scene = this.getCurrentScene();
    if (this.currentProject.scenes.length <= 1) {
      this.showStatus('A project must keep at least one scene.');
      return;
    }
    const isStart = this.currentProject.startSceneId === scene.id;
    const replacementId = document.getElementById('start-scene-selector')?.value;
    if (isStart && (!replacementId || replacementId === scene.id)) {
      this.showStatus('Choose another project start scene before deleting this one.');
      return;
    }
    const referencedBy = this.currentProject.scenes.find((candidate) =>
      candidate.transitions?.some((transition) => transition.action.sceneId === scene.id));
    if (referencedBy) {
      this.showStatus(`Remove transitions from "${referencedBy.name}" before deleting this scene.`);
      return;
    }
    if (!window.confirm(`Delete scene "${scene.name}"?`)) return;
    this.currentProject.scenes = this.currentProject.scenes.filter((candidate) => candidate.id !== scene.id);
    if (isStart) this.currentProject.startSceneId = replacementId;
    const nextSceneId = this.currentProject.startSceneId;
    this.activateScene(nextSceneId);
    this.finishEdit(`Deleted scene "${scene.name}".`);
  }

  populateEntryPointControls() {
    const scene = this.getCurrentScene();
    if (!scene) return;
    const select = document.getElementById('entry-point-selector');
    this.populateSelect(select, scene.entryPoints.map((entryPoint) => [entryPoint.id, entryPoint.name]), this.currentEntryPointId);
    this.updateEntryPointFields();
  }

  selectEntryPoint(entryPointId) {
    const scene = this.getCurrentScene();
    const entryPoint = scene?.entryPoints.find((candidate) => candidate.id === entryPointId);
    if (!entryPoint) return;
    this.currentEntryPointId = entryPoint.id;
    this.currentLevel.player.x = entryPoint.x;
    this.currentLevel.player.y = entryPoint.y;
    this.updateEntryPointFields();
    this.renderCurrentLevel();
    this.persistLevel();
  }

  updateEntryPointFields() {
    const entryPoint = this.getCurrentScene()?.entryPoints.find((candidate) => candidate.id === this.currentEntryPointId);
    if (!entryPoint) return;
    const values = {
      'entry-point-name': entryPoint.name,
      'entry-point-x': entryPoint.x,
      'entry-point-y': entryPoint.y,
      'entry-point-direction': entryPoint.direction || 'down'
    };
    Object.entries(values).forEach(([id, value]) => {
      const field = document.getElementById(id);
      if (field) field.value = value;
    });
  }

  addEntryPoint() {
    const scene = this.getCurrentScene();
    const baseName = `Entry ${scene.entryPoints.length + 1}`;
    const id = this.createEntryPointId(scene, baseName);
    const entryPoint = {
      id,
      name: baseName,
      x: this.currentLevel.player.x,
      y: this.currentLevel.player.y,
      direction: 'down'
    };
    scene.entryPoints.push(entryPoint);
    this.currentEntryPointId = id;
    this.populateSceneSelector();
    this.persistLevel();
    this.showStatus(`Added entry point "${baseName}".`);
  }

  createEntryPointId(scene, name) {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'entry';
    let id = base;
    let suffix = 2;
    while (scene.entryPoints.some((entryPoint) => entryPoint.id === id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    return id;
  }

  applyEntryPoint() {
    const scene = this.getCurrentScene();
    const entryPoint = scene.entryPoints.find((candidate) => candidate.id === this.currentEntryPointId);
    if (!entryPoint) return;
    const name = document.getElementById('entry-point-name').value.trim();
    const x = Number(document.getElementById('entry-point-x').value);
    const y = Number(document.getElementById('entry-point-y').value);
    const direction = document.getElementById('entry-point-direction').value;
    const size = this.currentLevel.player.size;
    if (!name || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0
      || x + size > this.currentLevel.viewport.width || y + size > this.currentLevel.viewport.height) {
      this.showStatus('Entry point needs a name and an in-bounds player position.');
      return;
    }
    const playerRect = { x, y, width: size, height: size };
    if (this.currentLevel.obstacles.some((wall) => rectanglesOverlap(playerRect, wall))) {
      this.showStatus('Entry points cannot place the player inside a wall.');
      return;
    }
    if (!['up', 'down', 'left', 'right'].includes(direction)) {
      this.showStatus('Choose a valid facing direction.');
      return;
    }
    entryPoint.name = name;
    entryPoint.x = x;
    entryPoint.y = y;
    entryPoint.direction = direction;
    if (this.currentEntryPointId === entryPoint.id) {
      this.currentLevel.player.x = x;
      this.currentLevel.player.y = y;
    }
    this.populateSceneSelector();
    this.finishEdit(`Updated entry point "${name}".`);
  }

  deleteEntryPoint() {
    const scene = this.getCurrentScene();
    if (scene.entryPoints.length <= 1) {
      this.showStatus('A scene must keep at least one entry point.');
      return;
    }
    const deletingId = this.currentEntryPointId;
    const referenced = this.currentProject.scenes.some((candidate) =>
      candidate.transitions?.some((transition) => transition.action.sceneId === scene.id
        && transition.action.entryPointId === deletingId));
    if (referenced) {
      this.showStatus('Remove transitions targeting this entry point before deleting it.');
      return;
    }
    scene.entryPoints = scene.entryPoints.filter((entryPoint) => entryPoint.id !== deletingId);
    this.currentEntryPointId = scene.entryPoints[0].id;
    this.selectEntryPoint(this.currentEntryPointId);
    this.populateSceneSelector();
    this.persistLevel();
    this.showStatus('Deleted entry point.');
  }

  populateTransitionControls() {
    const scenes = this.currentProject.scenes.filter((scene) => scene.id !== this.currentSceneId);
    const sceneSelector = document.getElementById('transition-scene-selector');
    this.populateSelect(sceneSelector, scenes.map((scene) => [scene.id, scene.name]), scenes[0]?.id || '');
    this.populateTransitionEntrySelector();
    this.renderTransitionList();
  }

  populateTransitionEntrySelector() {
    const sceneId = document.getElementById('transition-scene-selector')?.value;
    const scene = this.currentProject?.scenes.find((candidate) => candidate.id === sceneId);
    this.populateSelect(
      document.getElementById('transition-entry-selector'),
      scene?.entryPoints.map((entryPoint) => [entryPoint.id, entryPoint.name]) || []
    );
  }

  linkGoalToScene() {
    const targetSceneId = document.getElementById('transition-scene-selector').value;
    const targetEntryPointId = document.getElementById('transition-entry-selector').value;
    if (!targetSceneId || !targetEntryPointId) {
      this.showStatus('Choose a destination scene and entry point.');
      return;
    }
    const scene = this.getCurrentScene();
    const id = this.createTransitionId(scene);
    const transition = {
      id,
      trigger: { type: 'overlap', ...this.currentLevel.goal },
      action: { type: 'changeScene', sceneId: targetSceneId, entryPointId: targetEntryPointId }
    };
    const candidate = JSON.parse(JSON.stringify(this.currentProject));
    candidate.scenes.find((item) => item.id === scene.id).transitions.push(transition);
    try {
      this.currentProject = normalizeProjectData(candidate);
      this.renderTransitionList();
      this.finishEdit(`Linked goal to "${this.currentProject.scenes.find((item) => item.id === targetSceneId).name}".`);
    } catch (error) {
      this.showStatus(`Transition not added: ${error.message}`);
    }
  }

  createTransitionId(scene) {
    let suffix = (scene.transitions?.length || 0) + 1;
    let id = `transition-${suffix}`;
    while (scene.transitions?.some((transition) => transition.id === id)) {
      suffix += 1;
      id = `transition-${suffix}`;
    }
    return id;
  }

  renderTransitionList() {
    const list = document.getElementById('transition-list');
    const scene = this.getCurrentScene();
    if (!list || !scene) return;
    list.replaceChildren();
    (scene.transitions || []).forEach((transition) => {
      const destination = this.currentProject.scenes.find((candidate) => candidate.id === transition.action.sceneId);
      const entryPoint = destination?.entryPoints.find((candidate) => candidate.id === transition.action.entryPointId);
      const item = document.createElement('li');
      item.textContent = `Goal -> ${destination?.name || 'Missing scene'} / ${entryPoint?.name || 'Missing entry'}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove transition ${transition.id}`);
      remove.addEventListener('click', () => this.removeTransition(transition.id));
      item.append(remove);
      list.append(item);
    });
  }

  removeTransition(transitionId) {
    const scene = this.getCurrentScene();
    scene.transitions = (scene.transitions || []).filter((transition) => transition.id !== transitionId);
    this.renderTransitionList();
    this.persistLevel();
    this.showStatus('Removed scene transition.');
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
    else {
      const collections = [
        ['doors', 'door'],
        ['interactables', 'interactable'],
        ['hazards', 'hazard'],
        ['checkpoints', 'checkpoint'],
        ['switches', 'switch'],
        ['enemies', 'enemy'],
        ['upgrades', 'upgrade'],
        ['pickups', 'pickup']
      ];
      for (const [collection, type] of collections) {
        const objects = this.currentLevel.entities?.[collection] || [];
        for (let index = objects.length - 1; index >= 0; index -= 1) {
          if (contains(objects[index])) {
            selection = { type, index };
            break;
          }
        }
        if (selection) break;
      }
    }
    if (!selection && contains(this.currentLevel.goal)) selection = { type: 'goal' };
    if (!selection) {
      for (let index = this.currentLevel.obstacles.length - 1; index >= 0; index -= 1) {
        if (contains(this.currentLevel.obstacles[index])) {
          selection = { type: 'wall', index };
          break;
        }
      }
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
      const selected = this.getSelectedObject();
      const point = this.pointFromPointer(event);
      if (!selected || !point) return;
      this.isPointerDown = true;
      this.gestureKind = 'move';
      this.gestureSnapshot = this.snapshot();
      this.objectDrag = {
        startX: point.x,
        startY: point.y,
        objectX: selected.x,
        objectY: selected.y,
        patrol: selected.patrol ? { ...selected.patrol } : null
      };
      this.canvas.setPointerCapture?.(event.pointerId);
      return;
    }
    if (!['wall', 'erase', 'player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(this.editTool)) return;
    const cell = this.cellFromPointer(event);
    if (!cell) return;
    this.isPointerDown = true;
    this.gestureKind = 'paint';
    this.gestureSnapshot = this.snapshot();
    this.lastPaintedCell = null;
    this.canvas.setPointerCapture?.(event.pointerId);
    if (['player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(this.editTool)) {
      this.applyToolToCell(cell);
      this.finishGesture();
      return;
    }
    this.applyToolToCell(cell);
  }

  continueGesture(event) {
    if (!this.isPointerDown) return;
    if (this.gestureKind === 'move') {
      const point = this.pointFromPointer(event);
      if (point) this.moveSelectedObject(point);
      return;
    }
    if (!['wall', 'erase'].includes(this.editTool)) return;
    const cell = this.cellFromPointer(event);
    if (cell) this.applyToolToCell(cell);
  }

  moveSelectedObject(point) {
    const object = this.getSelectedObject();
    if (!object || !this.objectDrag) return;
    const type = this.selectedObject.type;
    const tileSize = this.currentLevel.tiles.size;
    const maxX = this.currentLevel.viewport.width - (type === 'player' ? object.size : object.width);
    const maxY = this.currentLevel.viewport.height - (type === 'player' ? object.size : object.height);
    const x = Math.max(0, Math.min(maxX, this.objectDrag.objectX + Math.round(
      (point.x - this.objectDrag.startX) / tileSize
    ) * tileSize));
    const y = Math.max(0, Math.min(maxY, this.objectDrag.objectY + Math.round(
      (point.y - this.objectDrag.startY) / tileSize
    ) * tileSize));
    const moved = {
      x,
      y,
      width: type === 'player' ? object.size : object.width,
      height: type === 'player' ? object.size : object.height
    };
    const player = this.currentLevel.player;
    const goal = this.currentLevel.goal;
    const playerRect = {
      x: type === 'player' ? x : player.x,
      y: type === 'player' ? y : player.y,
      width: player.size,
      height: player.size
    };
    const goalRect = type === 'goal' ? moved : goal;
    const overlapsWall = (rectangle, excludedIndex = -1) => this.currentLevel.obstacles.some((otherWall, index) =>
      index !== excludedIndex && rectanglesOverlap(rectangle, otherWall));
    if ((type === 'wall' && (
      overlapsWall(moved, this.selectedObject.index)
      || rectanglesOverlap(moved, playerRect)
      || rectanglesOverlap(moved, goal)
    )) || (type === 'player' && overlapsWall(playerRect)) || (type === 'goal' && overlapsWall(goalRect))) {
      return;
    }
    object.x = x;
    object.y = y;
    if (type === 'enemy' && this.objectDrag.patrol) {
      const deltaX = x - this.objectDrag.objectX;
      object.patrol = {
        minX: Math.max(0, Math.min(x, this.objectDrag.patrol.minX + deltaX)),
        maxX: Math.min(this.currentLevel.viewport.width,
          Math.max(x + object.width, this.objectDrag.patrol.maxX + deltaX))
      };
    }
    this.renderCurrentLevel();
  }

  applyToolToCell({ x, y }) {
    if (!['wall', 'erase', 'player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(this.editTool)) return;
    const key = `${x},${y}`;
    if (key === this.lastPaintedCell) return;
    this.lastPaintedCell = key;
    const tileSize = this.currentLevel.tiles.size;
    if (this.editTool === 'player') {
      const entity = this.currentLevel[this.editTool];
      entity.x = x * tileSize;
      entity.y = y * tileSize;
      this.selectedObject = { type: this.editTool };
      const walls = this.getWallCoordinates();
      walls.delete(key);
      this.currentLevel.obstacles = this.wallObjectsFromCells(walls, tileSize);
    } else if (['enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(this.editTool)) {
      this.placeEntity(this.editTool, x, y);
    } else if (this.editTool === 'wall' || this.editTool === 'erase') {
      this.selectedObject = null;
      const walls = this.getWallCoordinates();
      if (this.editTool === 'erase') walls.delete(key);
      else if (this.editTool === 'wall') walls.add(key);
      this.currentLevel.obstacles = this.wallObjectsFromCells(walls, tileSize);
    }
    this.renderCurrentLevel();
  }

  placeEntity(type, cellX, cellY) {
    const entities = this.currentLevel.entities;
    const tileSize = this.currentLevel.tiles.size;
    const x = cellX * tileSize;
    const y = cellY * tileSize;
    const base = {
      x,
      y,
      width: tileSize,
      height: tileSize
    };
    const definitions = {
      enemy: {
        collection: 'enemies',
        color: '#ef5b5b',
        health: 2,
        damage: 1,
        patrol: {
          minX: Math.max(0, x - tileSize),
          maxX: Math.min(this.currentLevel.viewport.width, x + tileSize * 2)
        }
      },
      pickup: { collection: 'pickups', color: '#8fffd1', type: 'health', amount: 1 },
      upgrade: { collection: 'upgrades', color: '#ff9d62', abilityId: 'missiles', name: 'Missiles' },
      switch: { collection: 'switches', color: '#886dff', abilityId: 'missiles', name: 'Relay Switch' },
      door: {
        collection: 'doors',
        color: '#d99b69',
        width: tileSize,
        height: Math.min(tileSize * 2, this.currentLevel.viewport.height),
        health: 3
      },
      interactable: {
        collection: 'interactables',
        color: '#4b98a8',
        width: Math.min(tileSize, 24),
        height: Math.min(tileSize, 24),
        type: 'terminal',
        name: 'Course Terminal',
        message: 'Press E to interact.',
        interactionRange: 64
      },
      checkpoint: { collection: 'checkpoints', color: '#58c995' },
      hazard: { collection: 'hazards', color: '#ef5b5b', type: 'spikes', damage: 1 }
    };
    const definition = definitions[type];
    if (!definition) return;

    if (type === 'door') {
      const destination = this.currentProject.scenes.find((scene) => scene.id !== this.currentSceneId)
        || this.getCurrentScene();
      const entryPoint = destination?.entryPoints[0];
      if (!destination || !entryPoint) {
        this.showStatus('Cannot place a door: choose a valid destination room and entry point first.');
        return;
      }
      base.height = definition.height;
      base.y = Math.min(y, this.currentLevel.viewport.height - base.height);
      const door = {
        ...base,
        id: this.createEntityId(entities.doors, 'door'),
        name: `Door ${entities.doors.length + 1}`,
        color: definition.color,
        health: definition.health,
        targetSceneId: destination.id,
        targetEntryPointId: entryPoint.id
      };
      entities.doors.push(door);
      this.selectedObject = { type, index: entities.doors.length - 1 };
      return;
    }

    if (type === 'switch') {
      let doorIndex = entities.doors.findIndex((door) => !door.requiresSwitchId);
      if (doorIndex < 0) {
        const destination = this.currentProject.scenes.find((scene) => scene.id !== this.currentSceneId)
          || this.getCurrentScene();
        const entryPoint = destination?.entryPoints[0];
        if (!destination || !entryPoint) {
          this.showStatus('Cannot place a switch: no valid room entry point is available for its linked door.');
          return;
        }
        const doorX = Math.max(0, this.currentLevel.viewport.width - tileSize);
        const doorHeight = Math.min(tileSize * 2, this.currentLevel.viewport.height);
        const doorY = Math.min(y, this.currentLevel.viewport.height - doorHeight);
        entities.doors.push({
          id: this.createEntityId(entities.doors, 'door'),
          name: `Door ${entities.doors.length + 1}`,
          x: doorX,
          y: doorY,
          width: tileSize,
          height: doorHeight,
          color: '#d99b69',
          health: 3,
          targetSceneId: destination.id,
          targetEntryPointId: entryPoint.id
        });
        doorIndex = entities.doors.length - 1;
      }
      const door = entities.doors[doorIndex];
      const item = {
        ...base,
        id: this.createEntityId(entities.switches, 'switch'),
        color: '#886dff',
        abilityId: 'missiles',
        name: 'Relay Switch',
        targetDoorId: door.id
      };
      door.requiresAbility = item.abilityId;
      door.requiresSwitchId = item.id;
      entities.switches.push(item);
      this.selectedObject = { type, index: entities.switches.length - 1 };
      return;
    }

    const collection = entities[definition.collection];
    if (type === 'upgrade') {
      base.width = Math.min(tileSize, 24);
      base.height = Math.min(tileSize, 24);
    } else if (type === 'pickup') {
      base.width = Math.min(tileSize, 20);
      base.height = Math.min(tileSize, 24);
    }
    const item = {
      ...base,
      id: this.createEntityId(collection, type),
      ...Object.fromEntries(Object.entries(definition).filter(([key]) => key !== 'collection'))
    };
    if (type === 'upgrade') item.name = `${item.name} ${collection.length + 1}`;
    collection.push(item);
    this.selectedObject = { type, index: collection.length - 1 };
  }

  createEntityId(entities, prefix) {
    let suffix = 1;
    let id = `${prefix}-${suffix}`;
    while (entities.some((entity) => entity.id === id)) {
      suffix += 1;
      id = `${prefix}-${suffix}`;
    }
    return id;
  }

  finishGesture() {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;
    const before = this.gestureSnapshot;
    const kind = this.gestureKind;
    const selectedType = this.selectedObject?.type;
    this.gestureSnapshot = null;
    this.gestureKind = null;
    this.objectDrag = null;
    if (before && before !== this.snapshot()) {
      this.commitSnapshot(before);
      const message = kind === 'move'
        ? `Moved ${selectedType === 'pickup' ? 'health pickup' : selectedType}.`
        : this.editTool === 'erase'
        ? 'Erased level.'
        : ['enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].includes(this.editTool)
          ? `Placed ${this.editTool === 'pickup' ? 'health pickup' : this.editTool}.`
          : this.editTool === 'player'
            ? `Placed ${this.editTool}.`
            : 'Edited level.';
      this.finishEdit(message);
      this.renderPropertyInspector();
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
  }

  updateHistoryButtons() {
    const undo = document.getElementById('undo-button');
    const redo = document.getElementById('redo-button');
    if (undo) undo.disabled = this.historyIndex <= 0;
    if (redo) redo.disabled = this.historyIndex >= this.history.length - 1;
  }

  finishEdit(message) {
    this.renderCurrentLevel();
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
    const drawEntity = (entity, color, label, detailColor = '#f5f7fa') => {
      this.context.fillStyle = entity.color || color;
      this.context.fillRect(entity.x, entity.y, entity.width, entity.height);
      this.context.strokeStyle = detailColor;
      this.context.lineWidth = 2;
      this.context.strokeRect(entity.x + 2, entity.y + 2, Math.max(1, entity.width - 4), Math.max(1, entity.height - 4));
      if (entity.width >= 18 && entity.height >= 18) {
        this.context.fillStyle = detailColor;
        this.context.font = 'bold 9px monospace';
        this.context.textAlign = 'center';
        this.context.textBaseline = 'middle';
        this.context.fillText(label, entity.x + entity.width / 2, entity.y + entity.height / 2);
        this.context.textAlign = 'start';
        this.context.textBaseline = 'alphabetic';
      }
      this.context.lineWidth = 1;
    };
    drawEntity(goal, '#f59e0b', 'EXIT', '#fff0bd');
    const entities = this.currentLevel.entities || {};
    (entities.pickups || []).forEach((pickup) => {
      drawEntity(pickup, '#27a978', '+', '#d2ffea');
    });
    (entities.upgrades || []).forEach((upgrade) => {
      drawEntity(upgrade, '#e67e32', 'UP', '#fff0bd');
    });
    (entities.enemies || []).forEach((enemy) => {
      drawEntity(enemy, '#ef5b5b', 'EN', '#ffe1dc');
    });
    (entities.switches || []).forEach((item) => {
      drawEntity(item, '#7058d6', 'SW', '#e3dcff');
    });
    (entities.doors || []).forEach((door) => {
      drawEntity(door, '#8a5b3e', door.requiresSwitchId ? 'LOCK' : 'DOOR', '#ffe2b7');
    });
    (entities.interactables || []).forEach((item) => {
      drawEntity(item, '#4b98a8', item.type === 'terminal' ? 'TERM' : 'SIGN', '#d7fff1');
    });
    (entities.checkpoints || []).forEach((item) => {
      drawEntity(item, '#58c995', 'SAVE', '#d7fff1');
    });
    (entities.hazards || []).forEach((item) => {
      drawEntity(item, '#ef5b5b', item.type === 'spikes' ? 'SPIKE' : item.type.toUpperCase(), '#ffe1dc');
    });
    const activeScene = this.getCurrentScene();
    (activeScene?.entryPoints || []).forEach((entryPoint) => {
      this.context.fillStyle = entryPoint.id === this.currentEntryPointId ? '#78e8d0' : '#a9c5ff';
      this.context.fillRect(entryPoint.x + 2, entryPoint.y - 7, 8, 8);
      this.context.fillStyle = '#e6f4f8';
      this.context.font = 'bold 9px monospace';
      this.context.fillText(entryPoint.name || entryPoint.id, entryPoint.x + 13, entryPoint.y);
    });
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
    const collectionByType = {
      enemy: 'enemies',
      pickup: 'pickups',
      upgrade: 'upgrades',
      switch: 'switches',
      door: 'doors',
      interactable: 'interactables',
      checkpoint: 'checkpoints',
      hazard: 'hazards'
    };
    const collection = collectionByType[this.selectedObject.type];
    if (collection) return this.currentLevel.entities?.[collection]?.[this.selectedObject.index] || null;
    return null;
  }

  renderPropertyInspector() {
    const form = document.getElementById('property-form');
    const heading = document.getElementById('selected-object-name');
    if (!form || !heading) return;
    const selected = this.getSelectedObject();
    const type = selected ? this.selectedObject.type : null;
    const objectNames = { pickup: 'health pickup' };
    heading.textContent = type ? `Selected ${objectNames[type] || type}` : 'No object selected';
    form.hidden = !selected;
    document.querySelectorAll('[data-entity-group]').forEach((group) => {
      group.hidden = group.dataset.entityGroup !== type;
    });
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

    if (type === 'enemy') {
      document.getElementById('entity-health').value = selected.health;
      document.getElementById('entity-damage').value = selected.damage;
    } else if (type === 'pickup') {
      document.getElementById('entity-amount').value = selected.amount;
    } else if (type === 'upgrade') {
      document.getElementById('entity-name').value = selected.name;
      document.getElementById('entity-ability-id').value = selected.abilityId;
    } else if (type === 'switch') {
      document.getElementById('switch-name').value = selected.name;
      document.getElementById('switch-ability-id').value = selected.abilityId;
      this.populateSelect(
        document.getElementById('entity-target-door'),
        (this.currentLevel.entities.doors || [])
          .filter((door) => !door.requiresSwitchId || door.requiresSwitchId === selected.id)
          .map((door) => [door.id, door.name || door.id]),
        selected.targetDoorId
      );
    } else if (type === 'door') {
      document.getElementById('door-name').value = selected.name || selected.id;
      document.getElementById('door-health').value = selected.health;
      this.populateSelect(
        document.getElementById('door-target-scene'),
        this.currentProject.scenes.map((scene) => [scene.id, scene.name]),
        selected.targetSceneId
      );
      this.populateDoorEntrySelector(selected.targetSceneId, selected.targetEntryPointId);
      heading.textContent = `Selected door: ${selected.name || selected.id}`;
    } else if (type === 'interactable') {
      document.getElementById('interactable-name').value = selected.name || selected.id;
      document.getElementById('interactable-type').value = selected.type;
      document.getElementById('interactable-message').value = selected.message;
      document.getElementById('interactable-range').value = selected.interactionRange;
    } else if (type === 'hazard') {
      document.getElementById('hazard-type').value = selected.type;
      document.getElementById('hazard-damage').value = selected.damage;
    }
    const defaultColors = {
      wall: this.currentLevel.palette.wall,
      player: '#2563eb',
      goal: '#f59e0b',
      enemy: '#ef5b5b',
      pickup: '#8fffd1',
      upgrade: '#ff9d62',
      switch: '#886dff',
      door: '#d99b69'
    };
    if (!selected.color) document.getElementById('property-color').value = defaultColors[type] || '#ffffff';
  }

  populateDoorEntrySelector(sceneId, selectedEntryPointId) {
    const scene = this.currentProject?.scenes.find((candidate) => candidate.id === sceneId);
    this.populateSelect(
      document.getElementById('door-target-entry'),
      scene?.entryPoints.map((entryPoint) => [entryPoint.id, entryPoint.name || entryPoint.id]) || [],
      selectedEntryPointId
    );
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
    const selectedType = this.selectedObject?.type;
    if (selectedType === 'enemy') {
      values.health = document.getElementById('entity-health').value;
      values.damage = document.getElementById('entity-damage').value;
    } else if (selectedType === 'pickup') {
      values.amount = document.getElementById('entity-amount').value;
    } else if (selectedType === 'upgrade') {
      values.name = document.getElementById('entity-name').value;
      values.abilityId = document.getElementById('entity-ability-id').value;
    } else if (selectedType === 'switch') {
      values.name = document.getElementById('switch-name').value;
      values.abilityId = document.getElementById('switch-ability-id').value;
      values.targetDoorId = document.getElementById('entity-target-door').value;
    } else if (selectedType === 'door') {
      values.name = document.getElementById('door-name').value;
      values.health = document.getElementById('door-health').value;
      values.targetSceneId = document.getElementById('door-target-scene').value;
      values.targetEntryPointId = document.getElementById('door-target-entry').value;
    } else if (selectedType === 'interactable') {
      values.name = document.getElementById('interactable-name').value;
      values.type = document.getElementById('interactable-type').value;
      values.message = document.getElementById('interactable-message').value;
      values.interactionRange = document.getElementById('interactable-range').value;
    } else if (selectedType === 'hazard') {
      values.type = document.getElementById('hazard-type').value;
      values.damage = document.getElementById('hazard-damage').value;
    }
    try {
      const updatedLevel = applyObjectProperties(this.currentLevel, this.selectedObject, values);
      const updatedProject = JSON.parse(JSON.stringify(this.currentProject));
      updatedProject.scenes.find((scene) => scene.id === this.currentSceneId).level = updatedLevel;
      const projectErrors = validateProjectData(updatedProject);
      if (projectErrors.length) throw new Error(projectErrors.join(' '));
      this.currentLevel = updatedLevel;
      this.currentProject = updatedProject;
      this.commitSnapshot(before);
      this.finishEdit(`Updated ${this.selectedObject.type} properties.`);
      this.renderPropertyInspector();
      this.renderWorldGraph();
    } catch (error) {
      this.showStatus(`Properties not applied: ${error.message}`);
    }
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
    const scene = project.scenes.find((candidate) => candidate.id === this.currentSceneId);
    const entryPointIndex = scene?.entryPoints.findIndex((entryPoint) => entryPoint.id === this.currentEntryPointId) ?? -1;
    if (scene && entryPointIndex > 0) {
      scene.entryPoints.unshift(scene.entryPoints.splice(entryPointIndex, 1)[0]);
    }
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