import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Editor, { applyObjectProperties, buildRoomGraph, layoutRoomGraph } from '../editor/editor.js';
import { getSampleGameData, getSampleProjectData } from '../shared/sampleGameData.js';
import { normalizeLevelData, validateLevelData } from '../shared/levelSchema.js';
import {
  createRuntimeSaveData,
  normalizeProjectData,
  normalizeRuntimeSaveData,
  validateProjectData
} from '../shared/projectSchema.js';
import { getCanvasDisplaySize, getCanvasView } from '../engine/rendering/canvasViewport.js';
import { isFullscreenSupported } from '../engine/platform/fullscreen.js';

globalThis.window = new EventTarget();
globalThis.HTMLElement = class HTMLElement {};

const { default: Engine } = await import('../engine/engine.js');

test('legacy sample data validates and normalizes to schema version 1', () => {
  const sample = getSampleGameData();
  assert.deepEqual(validateLevelData(sample), []);
  assert.equal(normalizeLevelData(sample).schemaVersion, 1);
});

test('editor tool and workspace controls expose their active state', () => {
  const previousDocument = globalThis.document;
  const createElement = () => ({
    attributes: {},
    classList: {
      values: new Set(),
      toggle(name, active) {
        if (active) this.values.add(name);
        else this.values.delete(name);
      }
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  });
  const tools = ['select', 'wall', 'erase', 'player', 'enemy', 'pickup', 'upgrade', 'switch', 'door', 'interactable', 'checkpoint', 'hazard'].map((tool) => ({
    ...createElement(),
    dataset: { tool }
  }));
  const elements = Object.fromEntries([
    'tool-hint',
    'active-tool-name',
    'canvas-active-tool',
    'scene-tab',
    'settings-tab',
    'world-map-tab',
    'scene-workspace',
    'settings-workspace',
    'world-map-workspace'
  ].map((id) => [id, createElement()]));
  const status = createElement();
  globalThis.document = {
    documentElement: { dataset: {} },
    getElementById(id) {
      return id === 'editor-status' ? status : elements[id];
    },
    querySelectorAll(selector) {
      return selector === '[data-tool]' ? tools : [];
    }
  };

  try {
    const editor = Object.create(Editor.prototype);
    editor.editTool = 'select';
    editor.statusEl = status;
    editor.setTool('select');
    assert.equal(editor.editTool, 'select');
    assert.equal(tools[0].attributes['aria-pressed'], 'true');
    assert.equal(tools[1].attributes['aria-pressed'], 'false');
    assert.equal(globalThis.document.documentElement.dataset.activeTool, 'select');
    assert.equal(elements['canvas-active-tool'].textContent, 'Select');
    editor.setTool('wall');
    assert.equal(tools[0].classList.values.has('active'), false);
    assert.equal(tools[1].classList.values.has('active'), true);
    editor.setTool('enemy');
    assert.equal(editor.editTool, 'enemy');
    assert.equal(tools[4].attributes['aria-pressed'], 'true');
    assert.equal(elements['active-tool-name'].textContent, 'Enemy');
    assert.equal(elements['canvas-active-tool'].textContent, 'Enemy');
    editor.setTool('pickup');
    assert.equal(elements['canvas-active-tool'].textContent, 'Health');
    editor.setTool('upgrade');
    editor.setTool('switch');
    editor.setTool('door');
    assert.equal(tools[8].attributes['aria-pressed'], 'true');
    editor.setTool('goal');
    assert.equal(editor.editTool, 'door');
    editor.setTool('interactable');
    assert.equal(tools[9].attributes['aria-pressed'], 'true');
    editor.setTool('checkpoint');
    assert.equal(tools[10].attributes['aria-pressed'], 'true');
    editor.setTool('hazard');
    assert.equal(tools[11].attributes['aria-pressed'], 'true');

    editor.showWorkspace('settings');
    assert.equal(elements['scene-workspace'].hidden, true);
    assert.equal(elements['settings-workspace'].hidden, false);
    assert.equal(elements['settings-tab'].attributes['aria-selected'], 'true');
    editor.showWorkspace('world-map');
    assert.equal(elements['settings-workspace'].hidden, true);
    assert.equal(elements['world-map-workspace'].hidden, false);
    assert.equal(elements['world-map-tab'].attributes['aria-selected'], 'true');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('world graph includes door and goal-transition room connections', () => {
  const project = normalizeProjectData(getSampleProjectData());
  project.scenes[0].transitions.push({
    id: 'grotto-goal-exit',
    trigger: { type: 'overlap', x: 584, y: 256, width: 32, height: 64 },
    action: { type: 'changeScene', sceneId: 'foundry', entryPointId: 'west' }
  });

  const graph = buildRoomGraph(project, 'grotto');

  assert.equal(graph.rooms.length, 7);
  assert.equal(graph.rooms.find((room) => room.id === 'grotto').isCurrent, true);
  assert.equal(graph.rooms.find((room) => room.id === 'grotto').isStart, true);
  assert.ok(graph.edges.some((edge) => edge.source === 'grotto'
    && edge.target === 'foundry' && edge.type === 'door' && edge.label.includes('Western bulkhead')));
  assert.ok(graph.edges.some((edge) => edge.source === 'foundry'
    && edge.target === 'grotto' && edge.type === 'door'));
  assert.ok(graph.edges.some((edge) => edge.source === 'grotto'
    && edge.target === 'foundry' && edge.type === 'transition' && edge.label.includes('Western bulkhead')));
  assert.ok(graph.edges.some((edge) => edge.type === 'door'
    && edge.connectionId === 'grotto-bulkhead'));
  assert.ok(graph.edges.some((edge) => edge.type === 'transition'
    && edge.connectionId === 'grotto-goal-exit'));
});

test('world graph connection helpers remove only the selected authored connection', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const editor = Object.create(Editor.prototype);
  const door = project.scenes[0].level.entities.doors[0];
  editor.removeConnectionFromProject(project, {
    type: 'door',
    source: project.scenes[0].id,
    connectionId: door.id
  });
  assert.equal(project.scenes[0].level.entities.doors.some((item) => item.id === door.id), false);
  assert.equal(project.scenes[1].level.entities.doors.length > 0, true);

  const transition = {
    id: 'transition-test',
    trigger: { type: 'overlap', x: 0, y: 0, width: 16, height: 16 },
    action: { type: 'changeScene', sceneId: project.scenes[1].id, entryPointId: project.scenes[1].entryPoints[0].id }
  };
  project.scenes[0].transitions.push(transition);
  editor.removeConnectionFromProject(project, {
    type: 'transition',
    source: project.scenes[0].id,
    connectionId: transition.id
  });
  assert.equal(project.scenes[0].transitions.some((item) => item.id === transition.id), false);
});

test('world map exposes accessible connection editing controls and mobile layout hooks', () => {
  const html = readFileSync(new URL('../editor/index.html', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../editor/style.css', import.meta.url), 'utf8');
  assert.match(html, /id="connection-editor"/);
  assert.match(html, /id="connection-source-scene"/);
  assert.match(html, /id="apply-connection-button"/);
  assert.match(html, /id="delete-connection-button"/);
  assert.match(styles, /\.connection-editor\.has-selection/);
  assert.match(styles, /@media \(max-width: 640px\)/);
});

test('world graph node positions can be rearranged without changing project data', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const graph = buildRoomGraph(project, project.startSceneId);
  const initial = layoutRoomGraph(graph.rooms);
  const rearrangedPositions = new Map([
    ['grotto', { x: 470, y: 310 }]
  ]);
  const rearranged = layoutRoomGraph(graph.rooms, rearrangedPositions);

  assert.notDeepEqual(rearranged.positions.get('grotto'), initial.positions.get('grotto'));
  assert.deepEqual(rearranged.positions.get('foundry'), initial.positions.get('foundry'));
  assert.ok(rearranged.width >= 470 + rearranged.nodeWidth);
  assert.ok(rearranged.height >= 310 + rearranged.nodeHeight);
  assert.equal(Object.hasOwn(project.scenes[0], 'graphPosition'), false);
});

test('canvas tools apply edits during pointer gestures', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = project.scenes[0].id;
  editor.currentLevel = normalizeLevelData(project.scenes[0].level);
  editor.canvas = { setPointerCapture() {} };
  editor.renderCurrentLevel = () => {};
  editor.renderPropertyInspector = () => {};
  editor.finishEdit = () => {};
  editor.commitSnapshot = () => {};
  editor.cellFromPointer = () => ({ x: 10, y: 2 });
  editor.selectedObject = null;
  editor.isPointerDown = false;
  editor.lastPaintedCell = null;

  const gesture = () => {
    editor.beginGesture({ button: 0, pointerId: 1 });
    editor.finishGesture();
  };

  editor.editTool = 'wall';
  gesture();
  assert.ok(editor.currentLevel.obstacles.some((wall) => wall.x === 320 && wall.y === 64));

  editor.editTool = 'erase';
  gesture();
  assert.equal(editor.currentLevel.obstacles.some((wall) => wall.x === 320 && wall.y === 64), false);

  editor.editTool = 'player';
  gesture();
  assert.deepEqual(editor.selectedObject, { type: 'player' });
  assert.equal(editor.currentLevel.player.x, 320);
  assert.equal(editor.currentLevel.player.y, 64);

  editor.editTool = 'enemy';
  gesture();
  assert.equal(editor.currentLevel.entities.enemies.length, 2);
  assert.deepEqual(editor.selectedObject, { type: 'enemy', index: 1 });

  for (const [tool, collection] of [['pickup', 'pickups'], ['upgrade', 'upgrades'], ['door', 'doors']]) {
    editor.editTool = tool;
    gesture();
    assert.equal(editor.selectedObject.type, tool);
    assert.ok(editor.currentLevel.entities[collection].length > 0);
  }

  editor.editTool = 'switch';
  editor.cellFromPointer = () => ({ x: 11, y: 3 });
  gesture();
  assert.equal(editor.selectedObject.type, 'switch');
  assert.ok(editor.currentLevel.entities.switches.length > 0);
});

test('select tool drags room objects on the tile grid and records one edit', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = project.scenes[0].id;
  editor.currentLevel = normalizeLevelData(project.scenes[0].level);
  editor.editTool = 'select';
  editor.canvas = { setPointerCapture() {} };
  editor.pointFromPointer = (event) => event.point;
  editor.renderCurrentLevel = () => {};
  editor.renderPropertyInspector = () => {};
  editor.showStatus = () => {};
  let committedEdits = 0;
  editor.commitSnapshot = () => { committedEdits += 1; };
  editor.finishEdit = () => {};

  const crawler = editor.currentLevel.entities.enemies[0];
  editor.beginGesture({ button: 0, pointerId: 1, point: { x: 250, y: 300 } });
  editor.continueGesture({ point: { x: 314, y: 332 } });
  editor.finishGesture();

  assert.deepEqual(editor.selectedObject, { type: 'enemy', index: 0 });
  assert.equal(crawler.x, 308);
  assert.equal(crawler.y, 320);
  assert.deepEqual(crawler.patrol, { minX: 252, maxX: 408 });
  assert.equal(committedEdits, 1);
  assert.equal(editor.isPointerDown, false);

  const wall = editor.currentLevel.obstacles[4];
  editor.beginGesture({ button: 0, pointerId: 2, point: { x: 360, y: 230 } });
  editor.continueGesture({ point: { x: 392, y: 230 } });
  editor.finishGesture();
  assert.deepEqual(editor.selectedObject, { type: 'wall', index: 4 });
  assert.equal(wall.x, 376);
  assert.equal(wall.y, 224);
  assert.equal(committedEdits, 2);
});

test('select tool never paints walls, including through the low-level edit path', () => {
  const editor = Object.create(Editor.prototype);
  editor.currentLevel = normalizeLevelData(getSampleProjectData().scenes[0].level);
  editor.editTool = 'select';
  editor.selectedObject = null;
  editor.isPointerDown = false;
  editor.gestureSnapshot = null;
  editor.renderCurrentLevel = () => {};
  editor.cellFromPointer = () => ({ x: 10, y: 2 });
  editor.selectAtPointer = () => {};
  const before = JSON.stringify(editor.currentLevel.obstacles);

  editor.applyToolToCell({ x: 10, y: 2 });
  editor.beginGesture({ button: 0, pointerId: 1 });

  assert.equal(JSON.stringify(editor.currentLevel.obstacles), before);
  assert.equal(editor.isPointerDown, false);
  assert.equal(editor.gestureSnapshot, null);
});

test('enemy tool places a valid selectable enemy in the room', () => {
  const level = normalizeLevelData(getSampleProjectData().scenes[0].level);
  const editor = Object.create(Editor.prototype);
  editor.currentLevel = level;
  editor.editTool = 'enemy';
  editor.lastPaintedCell = null;
  editor.renderCurrentLevel = () => {};

  editor.applyToolToCell({ x: 7, y: 5 });

  const enemy = level.entities.enemies.at(-1);
  assert.equal(enemy.id, 'enemy-1');
  assert.equal(enemy.x, 224);
  assert.equal(enemy.y, 160);
  assert.deepEqual(editor.selectedObject, { type: 'enemy', index: 1 });
  assert.deepEqual(validateLevelData(level), []);

  const updated = applyObjectProperties(level, editor.selectedObject, {
    x: 320,
    y: 160,
    width: 32,
    height: 32,
    color: '#ef5b5b'
  });
  assert.equal(updated.entities.enemies[1].x, 320);
});

test('editor placement tools create visible, valid metroidvania entities', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const scene = project.scenes[0];
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = scene.id;
  editor.currentLevel = normalizeLevelData(scene.level);
  editor.lastPaintedCell = null;
  editor.renderCurrentLevel = () => {};

  for (const [tool, cell] of [
    ['enemy', { x: 8, y: 6 }],
    ['pickup', { x: 9, y: 6 }],
    ['upgrade', { x: 10, y: 6 }],
    ['door', { x: 18, y: 6 }],
    ['switch', { x: 11, y: 6 }],
    ['interactable', { x: 12, y: 6 }],
    ['checkpoint', { x: 13, y: 6 }],
    ['hazard', { x: 14, y: 6 }]
  ]) {
    editor.editTool = tool;
    editor.lastPaintedCell = null;
    editor.applyToolToCell(cell);
    assert.equal(editor.selectedObject.type, tool);
    assert.ok(editor.getSelectedObject());
  }

  scene.level = editor.currentLevel;
  assert.deepEqual(validateLevelData(editor.currentLevel), []);
  assert.deepEqual(validateProjectData(project), []);
  const terminal = editor.currentLevel.entities.interactables[0];
  const updated = applyObjectProperties(editor.currentLevel, { type: 'interactable', index: 0 }, {
    x: terminal.x,
    y: terminal.y,
    width: terminal.width,
    height: terminal.height,
    color: terminal.color,
    name: 'Training Sign',
    type: 'sign',
    message: 'A new hint.',
    interactionRange: 96,
    actionsJson: JSON.stringify([
      { type: 'setWorldFlag', flagId: 'editor:test' },
      { type: 'showMessage', message: 'Configured via editor.' }
    ]),
    hintsJson: JSON.stringify([
      { message: 'Inspect the relay', requiresFlags: [] }
    ])
  });
  assert.equal(updated.entities.interactables[0].type, 'sign');
  assert.equal(updated.entities.interactables[0].message, 'A new hint.');
  assert.equal(updated.entities.interactables[0].interactionRange, 96);
  assert.equal(updated.entities.interactables[0].actions[0].flagId, 'editor:test');
  assert.equal(updated.entities.interactables[0].hints[0].message, 'Inspect the relay');
  const checkpoint = editor.currentLevel.entities.checkpoints.at(-1);
  const checkpointIndex = editor.currentLevel.entities.checkpoints.findIndex((item) => item.id === checkpoint.id);
  const movedCheckpoint = applyObjectProperties(editor.currentLevel, { type: 'checkpoint', index: checkpointIndex }, {
    x: checkpoint.x + 16,
    y: checkpoint.y,
    width: checkpoint.width,
    height: checkpoint.height,
    color: checkpoint.color
  });
  assert.equal(movedCheckpoint.entities.checkpoints[checkpointIndex].x, checkpoint.x + 16);
  const hazard = editor.currentLevel.entities.hazards.at(-1);
  const hazardIndex = editor.currentLevel.entities.hazards.findIndex((item) => item.id === hazard.id);
  const configuredHazard = applyObjectProperties(editor.currentLevel, { type: 'hazard', index: hazardIndex }, {
    x: hazard.x,
    y: hazard.y,
    width: hazard.width,
    height: hazard.height,
    color: hazard.color,
    type: 'heat',
    damage: 2
  });
  assert.equal(configuredHazard.entities.hazards[hazardIndex].type, 'heat');
  assert.equal(configuredHazard.entities.hazards[hazardIndex].damage, 2);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene(scene.id, scene.entryPoints[0].id);
  assert.ok(engine.hazards.some((item) => item.id === hazard.id));
  engine.playerPosition = { x: checkpoint.x, y: checkpoint.y };
  assert.equal(engine.activateCheckpoints(), true);
  assert.equal(engine.runtimeSaveData.checkpoint.checkpointId, checkpoint.id);
});

test('editor renders every supported entity collection on the room canvas', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const scene = project.scenes[0];
  const level = normalizeLevelData(scene.level);
  level.entities.interactables.push({
    id: 'editor-terminal', type: 'terminal', x: 40, y: 40, width: 24, height: 24,
    message: 'Testing terminal rendering.'
  });
  level.entities.checkpoints.push({
    id: 'editor-checkpoint', x: 80, y: 40, width: 24, height: 24, color: '#58c995'
  });
  level.entities.hazards.push({
    id: 'editor-hazard', x: 120, y: 40, width: 24, height: 24, color: '#ef5b5b', type: 'spikes', damage: 1
  });
  const renderedLabels = [];
  const context = {
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    save() {},
    setLineDash() {},
    restore() {},
    fillText(label) { renderedLabels.push(label); }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext() { return context; }
  };
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = scene.id;
  editor.currentEntryPointId = scene.entryPoints[0].id;
  editor.currentLevel = level;
  editor.canvas = canvas;
  editor.context = context;
  editor.selectedObject = null;

  editor.renderCurrentLevel();

  for (const label of ['EXIT', scene.entryPoints[0].name, '+', 'UP', 'EN', 'SW', 'LOCK', 'TERM', 'SAVE', 'SPIKE']) {
    assert.ok(renderedLabels.includes(label), `expected editor to draw ${label}`);
  }
});

test('door is selectable over the legacy goal marker', () => {
  const level = normalizeLevelData(getSampleProjectData().scenes[0].level);
  const editor = Object.create(Editor.prototype);
  editor.currentLevel = level;
  editor.pointFromPointer = () => ({ x: 590, y: 270 });
  editor.renderCurrentLevel = () => {};
  editor.renderPropertyInspector = () => {};
  editor.showStatus = () => {};

  editor.selectAtPointer({});

  assert.deepEqual(editor.selectedObject, { type: 'door', index: 0 });
});

test('door properties update name, destination, entry point, and health', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const level = normalizeLevelData(project.scenes[0].level);
  const doorIndex = level.entities.doors.findIndex((door) => door.id === 'grotto-bulkhead');
  const updated = applyObjectProperties(level, { type: 'door', index: doorIndex }, {
    x: 584,
    y: 256,
    width: 32,
    height: 64,
    color: '#d99b69',
    name: 'Lower Gate',
    health: 5,
    targetSceneId: 'grotto',
    targetEntryPointId: 'east'
  });

  assert.equal(updated.entities.doors[doorIndex].name, 'Lower Gate');
  assert.equal(updated.entities.doors[doorIndex].health, 5);
  assert.equal(updated.entities.doors[doorIndex].targetSceneId, 'grotto');
  assert.equal(updated.entities.doors[doorIndex].targetEntryPointId, 'east');
  project.scenes[0].level = updated;
  assert.deepEqual(validateProjectData(project), []);
});

test('legacy level data migrates to a stable one-scene project', () => {
  const project = normalizeProjectData(getSampleGameData());
  assert.equal(project.projectVersion, 1);
  assert.equal(project.id, 'sample-labyrinth-project');
  assert.equal(project.startSceneId, 'main');
  assert.equal(project.scenes[0].id, 'main');
  assert.equal(project.scenes[0].entryPoints[0].id, 'start');
  assert.equal(project.scenes[0].entryPoints[0].x, project.scenes[0].level.player.x);
});

test('engine loads a project start scene and switches by scene and entry point id', () => {
  const firstLevel = getSampleGameData();
  const secondLevel = getSampleGameData();
  secondLevel.meta.name = 'Dungeon';
  const project = {
    projectVersion: 1,
    id: 'two-room-project',
    name: 'Two Room Test',
    startSceneId: 'overworld',
    scenes: [
      {
        id: 'overworld',
        name: 'Overworld',
        level: firstLevel,
        entryPoints: [{ id: 'start', x: 64, y: 64 }]
      },
      {
        id: 'dungeon',
        name: 'Dungeon',
        level: secondLevel,
        entryPoints: [{ id: 'entrance', x: 96, y: 96 }]
      }
    ]
  };
  const engine = new Engine();
  engine.loadGameData(project);
  assert.equal(engine.currentSceneId, 'overworld');
  engine.loadScene('dungeon', 'entrance');
  assert.equal(engine.currentSceneId, 'dungeon');
  assert.equal(engine.currentEntryPointId, 'entrance');
  assert.deepEqual(engine.playerPosition, { x: 96, y: 96 });
  engine.destroy();
});

test('sample project includes connected adventure and platformer gym rooms', () => {
  const project = normalizeProjectData(getSampleProjectData());
  assert.equal(project.scenes.length, 7);
  assert.equal(project.scenes[0].controller.type, 'platformer');
  assert.equal(project.scenes[1].controller.type, 'platformer');
  assert.ok(project.scenes[0].level.entities.enemies.length > 0);
  assert.ok(project.scenes[0].level.entities.pickups.length > 0);
  assert.ok(project.scenes[0].level.entities.doors.length > 0);
  assert.deepEqual(project.scenes.slice(2).map((scene) => scene.id), [
    'gym-movement', 'gym-double-jump', 'gym-combat', 'gym-checkpoint', 'gym-ledge-climb'
  ]);
  assert.ok(project.scenes.slice(2).every((scene) => scene.level.entities.checkpoints.length > 0));
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-double-jump')
    .level.entities.doors.find((door) => door.id === 'gym-double-jump-east-door').requiresAbility, 'doubleJump');
  assert.ok(project.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.enemies.some((enemy) => enemy.id === 'gym-melee-dummy'));
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.enemies.find((enemy) => enemy.id === 'gym-combat-target').weaknessAbilityId, 'missiles');
  assert.equal(project.scenes[0].level.entities.doors
    .find((door) => door.id === 'grotto-secret-combat-door').hiddenUntilFlag,
  'enemy:grotto:grotto-crawler');
  const movementGym = project.scenes.find((scene) => scene.id === 'gym-movement');
  assert.equal(movementGym.level.entities.upgrades[0].abilityId, 'dash');
  assert.equal(movementGym.level.entities.movingPlatforms.length, 1);
  assert.equal(movementGym.level.entities.oneWayPlatforms.length, 1);
  assert.equal(movementGym.level.entities.slopes[0].direction, 'risingRight');
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-ledge-climb')
    .level.entities.upgradeStations[0].abilityId, 'ledgeGrab');
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-ledge-climb')
    .level.entities.pushableObjects[0].weight, 2);
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-ledge-climb')
    .level.entities.interactables[0].id, 'gym-ledge-course-terminal');

  const engine = new Engine();
  engine.loadGameData(project);
  assert.equal(engine.controllerMode, 'platformer');
  engine.loadScene('foundry', 'west');
  assert.equal(engine.controllerMode, 'platformer');
  engine.destroy();
});

test('checkpoint activation persists and death respawns at the active checkpoint', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'west');
  engine.playerPosition = { x: 336, y: 288 };
  assert.equal(engine.activateCheckpoints(), true);
  assert.deepEqual(engine.runtimeSaveData.checkpoint, {
    sceneId: 'gym-checkpoint',
    entryPointId: 'west',
    checkpointId: 'gym-gauntlet-midpoint',
    playerPosition: { x: 336, y: 288 }
  });

  test('save station interaction heals, updates respawn location, and records persistent state', () => {
    const engine = new Engine();
    engine.loadGameData(getSampleProjectData());
    engine.playerPosition = { x: 100, y: 288 };
    engine.health = 2;
    engine.controller.interactQueued = true;
    engine.activateSaveStation();

    assert.equal(engine.health, engine.maxHealth);
    assert.deepEqual(engine.runtimeSaveData.checkpoint, {
      sceneId: 'grotto',
      entryPointId: 'start',
      checkpointId: null,
      playerPosition: { x: 100, y: 288 }
    });
    assert.equal(engine.runtimeSaveData.worldFlags['saveStation:grotto:grotto-save-station'], true);
    assert.match(engine.statusMessage, /health restored/);
    const save = engine.createSaveData();
    assert.equal(save.checkpoint.playerPosition.x, 100);
    engine.destroy();
  });

  engine.loadScene('foundry', 'west');
  engine.health = 1;
  assert.equal(engine.takeDamage(), true);
  assert.equal(engine.currentSceneId, 'gym-checkpoint');
  assert.deepEqual(engine.playerPosition, { x: 336, y: 288 });
  assert.equal(engine.health, engine.maxHealth);
  assert.match(engine.statusMessage, /Returned to your checkpoint/);

  const save = engine.createSaveData();
  assert.ok(save.visitedScenes.includes('foundry'));
  assert.ok(save.visitedScenes.includes('gym-checkpoint'));
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.runtimeSaveData.checkpoint.checkpointId, 'gym-gauntlet-midpoint');
  assert.equal(restored.checkpoints.find((item) => item.id === 'gym-gauntlet-midpoint').active, true);
  assert.ok(restored.getRoomMap().rooms.some((room) => room.id === 'foundry'));
  engine.destroy();
  restored.destroy();
});

test('death resets only authored reset-on-death progress, including the active checkpoint', () => {
  const project = getSampleProjectData();
  const grotto = project.scenes.find((scene) => scene.id === 'grotto');
  const level = grotto.level;
  const crawler = level.entities.enemies[0];
  const heart = level.entities.pickups[0];
  const door = level.entities.doors.find((item) => item.id === 'grotto-bulkhead');
  const checkpoint = level.entities.checkpoints[0];
  crawler.resetOnDeath = true;
  heart.resetOnDeath = true;
  door.resetOnDeath = true;
  checkpoint.resetOnDeath = true;
  const retainedEnemy = project.scenes.find((scene) => scene.id === 'foundry').level.entities.enemies[0];

  const malformed = structuredClone(level);
  malformed.entities.enemies[0].resetOnDeath = 'yes';
  assert.throws(() => normalizeLevelData(malformed), /resetOnDeath must be a boolean/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.runtimeSaveData.worldFlags[`enemy:grotto:${crawler.id}`] = true;
  engine.runtimeSaveData.worldFlags[`enemy:foundry:${retainedEnemy.id}`] = true;
  engine.runtimeSaveData.worldFlags[`pickup:grotto:${heart.id}`] = true;
  engine.runtimeSaveData.worldFlags[`door:grotto:${door.id}`] = true;
  engine.runtimeSaveData.checkpoint = {
    sceneId: 'grotto', entryPointId: 'start', checkpointId: checkpoint.id,
    playerPosition: { x: checkpoint.x, y: checkpoint.y }
  };
  engine.health = 1;
  engine.takeDamage(1);

  assert.ok(engine.enemies.some((item) => item.id === crawler.id));
  assert.ok(engine.pickups.some((item) => item.id === heart.id));
  assert.equal(engine.doors.find((item) => item.id === door.id).open, false);
  assert.equal(engine.runtimeSaveData.worldFlags[`enemy:foundry:${retainedEnemy.id}`], true);
  assert.equal(engine.runtimeSaveData.checkpoint.checkpointId, null);
  assert.deepEqual(engine.playerPosition, { x: 48, y: 288 });
  engine.destroy();
});

test('interactable door actions follow resetOnDeath policies', () => {
  const project = getSampleProjectData();
  const combat = project.scenes.find((scene) => scene.id === 'gym-combat');
  combat.level.entities.doors.push({
    id: 'reset-door',
    name: 'Reset Door',
    x: 336,
    y: 256,
    width: 32,
    height: 64,
    health: 1,
    resetOnDeath: true,
    targetSceneId: 'gym-movement',
    targetEntryPointId: 'west'
  });
  combat.level.entities.interactables.push({
    id: 'reset-terminal',
    type: 'terminal',
    name: 'Reset Terminal',
    x: 260,
    y: 176,
    width: 24,
    height: 24,
    interactionRange: 90,
    message: 'Route unlocked.',
    actions: [
      { type: 'setWorldFlag', flagId: 'terminal:reset-door' },
      { type: 'openDoor', doorId: 'reset-door' }
    ]
  });

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 232, y: 180 };
  engine.controller.facing = 'right';
  const interact = (pressed) => engine.controller.handleKey({
    key: 'e', target: null, preventDefault() {}
  }, pressed);
  interact(true);
  assert.equal(engine.activateSaveStation(), true);
  interact(false);
  assert.equal(engine.doors.find((item) => item.id === 'reset-door').open, true);
  assert.equal(engine.runtimeSaveData.worldFlags['door:gym-combat:reset-door'], true);
  assert.equal(engine.runtimeSaveData.worldFlags['terminal:reset-door'], true);
  engine.runtimeSaveData.checkpoint = {
    sceneId: 'gym-combat',
    entryPointId: 'west',
    checkpointId: null,
    playerPosition: { x: 48, y: 288 }
  };

  engine.health = 1;
  engine.takeDamage(1);
  assert.equal(engine.doors.find((item) => item.id === 'reset-door').open, false);
  assert.equal(engine.runtimeSaveData.worldFlags['door:gym-combat:reset-door'], undefined);
  assert.equal(engine.runtimeSaveData.worldFlags['terminal:reset-door'], true);
  engine.destroy();
});

test('room map reveals only visited rooms and tracks connections', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  assert.deepEqual(engine.getRoomMap().rooms.map((room) => room.id), [
    'grotto', 'foundry', 'gym-movement'
  ]);
  assert.equal(engine.getRoomMap().rooms.some((room) => room.id === 'gym-combat'), false);
  assert.ok(engine.getRoomMap().rooms.some((room) => room.id === 'gym-movement' && !room.isVisited));
  assert.equal(engine.toggleMap(), true);
  assert.equal(engine.mapVisible, true);

  engine.loadScene('gym-movement', 'start');
  const map = engine.getRoomMap();
  assert.ok(map.rooms.some((room) => room.id === 'grotto'));
  assert.ok(map.rooms.some((room) => room.id === 'gym-movement'));
  assert.ok(map.rooms.find((room) => room.id === 'gym-movement').isCurrent);
  assert.ok(map.rooms.find((room) => room.id === 'foundry').isRevealed);
  assert.equal(map.rooms.find((room) => room.id === 'foundry').isVisited, false);
  assert.ok(map.connections.some((edge) => edge.source === 'grotto' && edge.target === 'gym-movement'));
  engine.addMapMarker('gym-movement', { x: 120, y: 180, label: 'Secret' });
  assert.equal(engine.getRoomMap().rooms.find((room) => room.id === 'gym-movement').markers[0].label, 'Secret');
  const restored = new Engine();
  restored.loadGameData(getSampleProjectData());
  restored.loadSaveData(engine.createSaveData());
  assert.ok(restored.getRoomMap().rooms.some((room) => room.id === 'gym-movement'));
  assert.equal(restored.getRoomMap().rooms.find((room) => room.id === 'gym-movement').markers[0].label, 'Secret');
  engine.destroy();
  restored.destroy();
});

test('objectives and discovery notifications fire once and can be dismissed without progression changes', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const beforeFlags = { ...engine.runtimeSaveData.worldFlags };
  assert.deepEqual(engine.getNotifications(), []);

  engine.loadScene('gym-movement', 'start');
  const roomNotification = engine.getNotifications().find((item) => item.id === 'room:gym-movement');
  assert.ok(roomNotification);
  assert.equal(roomNotification.type, 'discovery');
  assert.equal(engine.dismissNotification('room:gym-movement'), true);
  assert.equal(engine.getNotifications().some((item) => item.id === 'room:gym-movement'), false);
  assert.deepEqual(engine.runtimeSaveData.worldFlags, beforeFlags);

  engine.loadScene('grotto', 'start');
  engine.loadScene('gym-movement', 'start');
  assert.equal(engine.getNotifications().some((item) => item.id === 'room:gym-movement'), false);

  engine.loadScene('gym-double-jump', 'west');
  engine.playerPosition = { x: 176, y: 248 };
  engine.collectUpgrades();
  const abilityNotification = engine.getNotifications().find((item) => item.id === 'ability:doubleJump');
  assert.ok(abilityNotification);
  assert.equal(abilityNotification.type, 'objective');
  assert.equal(engine.dismissNotification('ability:doubleJump'), true);
  assert.equal(engine.getNotifications().some((item) => item.id === 'ability:doubleJump'), false);

  const restored = new Engine();
  restored.loadGameData(getSampleProjectData());
  restored.loadSaveData(engine.createSaveData());
  assert.equal(restored.getNotifications().length, 0);
  restored.loadScene('gym-movement', 'start');
  assert.equal(restored.getNotifications().some((item) => item.id === 'room:gym-movement'), false);
  restored.destroy();
  engine.destroy();
});

test('progression summary follows save data and migrates saves without settings', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.runtimeSaveData.abilities = { doubleJump: true, missiles: false };
  engine.runtimeSaveData.worldFlags['boss:gym:training-titan'] = true;
  engine.health = 3;
  engine.maxHealth = 7;

  assert.deepEqual(engine.getProgressionSummary(), {
    abilities: ['doubleJump'],
    milestones: ['boss:gym:training-titan'],
    health: { current: 3, maximum: 7 },
    visitedRooms: 1
  });
  assert.equal(engine.toggleProgression(), true);
  assert.equal(engine.progressionVisible, true);
  assert.equal(engine.mapVisible, false);
  assert.equal(engine.toggleMap(), true);
  assert.equal(engine.progressionVisible, false);

  const legacySave = engine.createSaveData();
  delete legacySave.settings;
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(legacySave);
  assert.deepEqual(restored.getProgressionSummary(), engine.getProgressionSummary());
  assert.equal(restored.runtimeSaveData.settings.keyBindings.jump, 'space');
  engine.destroy();
  restored.destroy();
});

test('health, weapon, ability, and map HUD snapshot matches runtime state across gameplay and restore', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  let hud = engine.getHudSnapshot();
  assert.equal(hud.roomId, 'grotto');
  assert.equal(hud.selectedWeapon, 'pulse');
  assert.deepEqual(hud.abilities, []);
  assert.equal(hud.mapVisible, false);

  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  hud = engine.getHudSnapshot();
  assert.equal(hud.selectedWeapon, 'missiles');
  assert.ok(hud.abilities.includes('missiles'));

  engine.invulnerabilityTime = 0;
  engine.maxHealth = 7;
  engine.health = 7;
  engine.takeDamage(2);
  hud = engine.getHudSnapshot();
  assert.ok(hud.health < 7);
  assert.equal(hud.maxHealth, 7);

  engine.toggleMap();
  hud = engine.getHudSnapshot();
  assert.equal(hud.mapVisible, true);
  engine.state = 'running';
  engine.isRunning = true;
  engine.togglePause();
  hud = engine.getHudSnapshot();
  assert.equal(hud.paused, true);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  const restoredHud = restored.getHudSnapshot();
  assert.equal(restoredHud.selectedWeapon, hud.selectedWeapon);
  assert.deepEqual(restoredHud.abilities, hud.abilities);
  assert.equal(restoredHud.maxHealth, hud.maxHealth);
  engine.destroy();
  restored.destroy();
});

test('accessibility settings validate, affect render preferences, and persist in saves', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const startingPosition = { ...engine.playerPosition };
  assert.deepEqual(engine.runtimeSaveData.settings.accessibility, {
    reducedMotion: false,
    reduceFlashes: false,
    highContrast: false,
    screenShake: true
  });
  engine.setAccessibilityOption('reducedMotion', true);
  engine.setAccessibilityOption('reduceFlashes', true);
  engine.setAccessibilityOption('highContrast', true);
  engine.setAccessibilityOption('screenShake', false);
  assert.deepEqual(engine.runtimeSaveData.settings.accessibility, {
    reducedMotion: true,
    reduceFlashes: true,
    highContrast: true,
    screenShake: false
  });
  assert.deepEqual(engine.playerPosition, startingPosition);
  assert.deepEqual(engine.getAccessibilitySnapshot(), {
    reducedMotion: true,
    reduceFlashes: true,
    highContrast: true,
    screenShake: false,
    useAnimatedDarkness: false,
    useInvulnerabilityBlink: false,
    palette: {
      hudTopBackground: '#000000',
      hudTopText: '#ffffff',
      hudBottomBackground: '#000000',
      hudBottomText: '#ffffff'
    }
  });
  engine.invulnerabilityTime = 0;
  engine.health = 5;
  engine.takeDamage(1);
  assert.equal(engine.cameraShakeTime, 0);
  engine.setAccessibilityOption('reducedMotion', false);
  engine.setAccessibilityOption('screenShake', true);
  engine.invulnerabilityTime = 0;
  engine.takeDamage(1);
  assert.ok(engine.cameraShakeTime > 0);
  assert.throws(() => engine.setAccessibilityOption('difficulty', true), /Unknown accessibility setting/);
  assert.throws(() => engine.setAccessibilityOption('highContrast', 'yes'), /must be a boolean/);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.deepEqual(restored.runtimeSaveData.settings.accessibility, engine.runtimeSaveData.settings.accessibility);

  const oldSave = engine.createSaveData();
  delete oldSave.settings;
  assert.deepEqual(normalizeRuntimeSaveData(oldSave, project).settings.accessibility, {
    reducedMotion: false,
    reduceFlashes: false,
    highContrast: false,
    screenShake: true
  });
  assert.deepEqual(normalizeRuntimeSaveData(oldSave, project).settings.aimAssist, {
    enabled: false,
    angleDegrees: 18,
    range: 320
  });
  const malformed = engine.createSaveData();
  malformed.settings.accessibility.reduceFlashes = 1;
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /must be a boolean/);
  engine.destroy();
  restored.destroy();
});

test('difficulty settings scale incoming damage and persist in saves', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  assert.deepEqual(engine.runtimeSaveData.settings.gameplay, { difficulty: 'normal' });
  engine.setDifficulty('hard');
  engine.maxHealth = 10;
  engine.health = 10;
  engine.invulnerabilityTime = 0;
  engine.takeDamage(2);
  assert.equal(engine.health, 7);
  engine.setDifficulty('easy');
  engine.health = 10;
  engine.invulnerabilityTime = 0;
  engine.takeDamage(2);
  assert.equal(engine.health, 8);
  assert.throws(() => engine.setDifficulty('nightmare'), /Difficulty must be easy, normal, or hard/);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.deepEqual(restored.runtimeSaveData.settings.gameplay, engine.runtimeSaveData.settings.gameplay);

  const malformed = engine.createSaveData();
  malformed.settings.gameplay.difficulty = 'nightmare';
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /difficulty must be easy, normal, or hard/);
  engine.destroy();
  restored.destroy();
});

test('audio bus settings persist and gameplay requests expected sound cues', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  assert.deepEqual(engine.runtimeSaveData.settings.audio, {
    master: { volume: 1, muted: false },
    music: { volume: 0.8, muted: false },
    sfx: { volume: 0.9, muted: false }
  });

  engine.setAudioBus('master', { volume: 0.5 });
  engine.setAudioBus('sfx', { volume: 0.4 });
  engine.playAudioCue('test.sfx', null, 'sfx', 1);
  const audibleCue = engine.consumeAudioCues()[0];
  assert.equal(audibleCue.id, 'test.sfx');
  assert.equal(audibleCue.bus, 'sfx');
  assert.equal(audibleCue.muted, false);
  assert.equal(audibleCue.volume, 0.2);

  engine.setAudioBus('master', { muted: true });
  engine.playAudioCue('test.suppressed.master', null, 'sfx', 1);
  assert.deepEqual(engine.consumeAudioCues(), []);
  assert.equal(engine.consumeRequestedAudioCues().at(-1).id, 'test.suppressed.master');
  engine.setAudioBus('master', { muted: false });
  engine.setAudioBus('sfx', { muted: true });
  engine.playAudioCue('test.suppressed.sfx', null, 'sfx', 1);
  assert.deepEqual(engine.consumeAudioCues(), []);
  assert.equal(engine.consumeRequestedAudioCues().at(-1).id, 'test.suppressed.sfx');
  engine.setAudioBus('sfx', { muted: false, volume: 0.9 });

  engine.maxHealth = 8;
  engine.health = 8;
  engine.invulnerabilityTime = 0;
  engine.takeDamage(1);
  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  const requestedIds = engine.consumeRequestedAudioCues().map((cue) => cue.id);
  assert.ok(requestedIds.includes('player.hurt'));
  assert.ok(requestedIds.includes('upgrade.acquire'));

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.deepEqual(restored.runtimeSaveData.settings.audio, engine.runtimeSaveData.settings.audio);

  const malformed = engine.createSaveData();
  malformed.settings.audio.sfx.volume = 2;
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /volume must be between 0 and 1/);
  malformed.settings.audio = { unknown: { volume: 1, muted: false } };
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /Unknown audio bus/);
  assert.throws(() => engine.setAudioBus('voice', { volume: 0.5 }), /Unknown audio bus/);
  assert.throws(() => engine.setAudioBus('music', { volume: 3 }), /volume must be between 0 and 1/);
  assert.equal(engine.playAudioCue('test.invalid', null, 'voice').handled, false);
  engine.destroy();
  restored.destroy();
});

test('localization falls back for missing keys and safely renders parameterized strings', () => {
  const project = getSampleProjectData();
  project.localization = {
    defaultLocale: 'en',
    locales: {
      en: {
        'status.playerHurt': 'Ouch! {health}/{maxHealth} HP. Find a heart pickup.',
        'ui.greeting': 'Hello, {name}!'
      },
      es: {
        'ui.greeting': 'Hola, {name}!'
      }
    }
  };
  const engine = new Engine();
  engine.loadGameData(project);
  assert.deepEqual(engine.getAvailableLocales(), ['en', 'es']);
  engine.setLocale('es');
  assert.equal(
    engine.localizeText('ui.greeting', { name: '<script>alert(1)</script>' }),
    'Hola, &lt;script&gt;alert(1)&lt;/script&gt;!'
  );
  engine.maxHealth = 8;
  engine.health = 8;
  engine.invulnerabilityTime = 0;
  engine.takeDamage(2);
  assert.match(engine.statusMessage, /Ouch! 6\/8 HP/);
  assert.equal(engine.localizeText('ui.missing', {}, 'Fallback text'), 'Fallback text');

  const save = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.runtimeSaveData.settings.localization.locale, 'es');
  assert.throws(() => engine.setLocale('fr'), /not available/);

  const malformed = engine.createSaveData();
  malformed.settings.localization = { locale: '', fallbackLocale: 'en' };
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /must be non-empty strings/);
  malformed.settings.localization = { locale: 'es', fallbackLocale: 'en', extra: true };
  assert.throws(() => normalizeRuntimeSaveData(malformed, project), /Unknown localization setting/);
  engine.destroy();
  restored.destroy();
});

test('aim assist respects its cone, range, line of sight, and save settings', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 200, y: 180 };
  engine.controller.facing = 'right';
  engine.enemies = [{
    id: 'aim-target', x: 242, y: 168, width: 24, height: 24, health: 2
  }];
  engine.fireProjectile();
  assert.equal(engine.projectiles.at(-1).velocityY, 0);

  engine.setAimAssist(true, { angleDegrees: 20, range: 100 });
  engine.fireProjectile();
  assert.ok(engine.projectiles.at(-1).velocityX > 0);
  assert.ok(engine.projectiles.at(-1).velocityY < 0);
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.deepEqual(restored.runtimeSaveData.settings.aimAssist, {
    enabled: true,
    angleDegrees: 20,
    range: 100
  });

  engine.gameData.obstacles.push({ x: 230, y: 180, width: 10, height: 20 });
  engine.fireProjectile();
  assert.equal(engine.projectiles.at(-1).velocityY, 0);
  engine.gameData.obstacles.pop();
  engine.setAimAssist(true, { range: 20 });
  engine.fireProjectile();
  assert.equal(engine.projectiles.at(-1).velocityY, 0);
  assert.throws(() => engine.setAimAssist(true, { angleDegrees: 100 }), /angle must be from zero to 90/);
  const invalidSave = engine.createSaveData();
  invalidSave.settings.aimAssist.unknown = true;
  assert.throws(() => normalizeRuntimeSaveData(invalidSave, project), /Unknown aim assist setting/);
  engine.destroy();
  restored.destroy();
});

test('terminals and signs require range and facing, select the nearest target, and honor flags', () => {
  const project = getSampleProjectData();
  const combat = project.scenes.find((scene) => scene.id === 'gym-combat');
  combat.level.entities.switches.push({
    id: 'terminal-relay',
    abilityId: 'missiles',
    name: 'Terminal Relay',
    x: 300,
    y: 176,
    width: 24,
    height: 24,
    targetDoorId: 'terminal-door'
  });
  combat.level.entities.doors.push({
    id: 'terminal-door',
    name: 'Terminal Door',
    x: 320,
    y: 256,
    width: 32,
    height: 64,
    health: 2,
    requiresAbility: 'missiles',
    requiresSwitchId: 'terminal-relay',
    targetSceneId: 'gym-movement',
    targetEntryPointId: 'west'
  });
  combat.level.entities.interactables = [
    {
      id: 'near-terminal', type: 'terminal', name: 'Relay Terminal', x: 232, y: 176,
      width: 24, height: 24, interactionRange: 80, requiresFlag: 'relay:powered',
      lockedMessage: 'The relay is still dark.', message: 'Relay controls are online.',
      actions: [
        { type: 'setWorldFlag', flagId: 'terminal:visited' },
        { type: 'setObjective', objectiveId: 'gym.combat.relay', status: 'completed' },
        { type: 'startDialogue', dialogueId: 'relay-terminal-intro' },
        { type: 'playAudioCue', cueId: 'ui.terminal.confirm' },
        { type: 'activateSwitch', switchId: 'terminal-relay' },
        { type: 'openDoor', doorId: 'terminal-door' },
        { type: 'showMessage', message: 'Relay controls are online.' }
      ],
      hints: [
        { message: 'Check the wall beside the relay.', requiresFlags: ['terminal:visited'] },
        {
          message: 'Use the missile launcher on the marked panel.',
          requiresFlags: ['terminal:visited', 'terminal:calibrated']
        }
      ]
    },
    {
      id: 'far-sign', type: 'sign', name: 'Training Sign', x: 260, y: 176,
      width: 24, height: 24, interactionRange: 80, message: 'Keep moving.'
    }
  ];
  assert.deepEqual(validateProjectData(project), []);
  const invalid = structuredClone(project);
  invalid.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].message = '';
  assert.ok(validateProjectData(invalid).some((error) => error.includes('message must be a non-empty string')));
  const invalidRange = structuredClone(project);
  invalidRange.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].interactionRange = 0;
  assert.ok(validateProjectData(invalidRange).some((error) => error.includes('interactionRange must be a positive number')));
  const invalidAction = structuredClone(project);
  invalidAction.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[0] = { type: 'eval', code: 'not executed' };
  assert.ok(validateProjectData(invalidAction).some((error) => error.includes('type must be')));
  const invalidDoorAction = structuredClone(project);
  invalidDoorAction.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[5].doorId = '';
  assert.ok(validateProjectData(invalidDoorAction).some((error) => error.includes('doorId must be a non-empty door ID')));
  const invalidActionRef = structuredClone(project);
  invalidActionRef.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[4].switchId = 'missing-relay';
  assert.ok(validateProjectData(invalidActionRef).some((error) => error.includes('switchId must reference a switch in this room')));
  const invalidObjectiveStatus = structuredClone(project);
  invalidObjectiveStatus.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[1].status = 'failed';
  assert.ok(validateProjectData(invalidObjectiveStatus).some((error) => error.includes('status must be active or completed')));
  const invalidAudioBus = structuredClone(project);
  invalidAudioBus.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[3].bus = 'voice';
  assert.ok(validateProjectData(invalidAudioBus).some((error) => error.includes('bus must be music or sfx')));
  const invalidAudioVolume = structuredClone(project);
  invalidAudioVolume.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[3].volume = 2;
  assert.ok(validateProjectData(invalidAudioVolume).some((error) => error.includes('volume must be between zero and one')));
  const invalidHint = structuredClone(project);
  invalidHint.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].hints[0].requiresFlags = ['terminal:visited', ''];
  assert.ok(validateProjectData(invalidHint).some((error) => error.includes('hints[0].requiresFlags')));

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 200, y: 180 };
  engine.controller.facing = 'right';
  const interact = (pressed) => engine.controller.handleKey({
    key: 'e', target: null, preventDefault() {}
  }, pressed);

  interact(true);
  assert.equal(engine.activateSaveStation(), false);
  assert.equal(engine.statusMessage, 'The relay is still dark.');
  interact(false);
  engine.runtimeSaveData.worldFlags['relay:powered'] = true;
  interact(true);
  assert.equal(engine.activateSaveStation(), true);
  assert.equal(engine.statusMessage, 'Check the wall beside the relay.');
  assert.equal(engine.runtimeSaveData.worldFlags['terminal:visited'], true);
  assert.equal(engine.runtimeSaveData.objectives['gym.combat.relay'], 'completed');
  assert.equal(engine.activeDialogueId, 'relay-terminal-intro');
  assert.deepEqual(engine.consumeAudioCues().map((cue) => cue.id), ['ui.terminal.confirm', 'door.open']);
  assert.deepEqual(engine.consumeAudioCues(), []);
  assert.equal(engine.switches.find((item) => item.id === 'terminal-relay').active, true);
  assert.equal(engine.doors.find((door) => door.id === 'terminal-door').open, true);
  assert.equal(engine.runtimeSaveData.worldFlags['door:gym-combat:terminal-door'], true);
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.equal(restored.runtimeSaveData.worldFlags['terminal:visited'], true);
  assert.equal(restored.runtimeSaveData.objectives['gym.combat.relay'], 'completed');
  assert.equal(restored.runtimeSaveData.worldFlags['door:gym-combat:terminal-door'], true);
  assert.throws(() => normalizeRuntimeSaveData({
    ...engine.createSaveData(),
    objectives: { 'gym.combat.relay': 'failed' }
  }, project), /Save objectives must be an object with active\/completed statuses/);
  restored.destroy();

  interact(false);
  engine.runtimeSaveData.worldFlags['terminal:calibrated'] = true;
  interact(true);
  assert.equal(engine.activateSaveStation(), true);
  assert.equal(engine.statusMessage, 'Use the missile launcher on the marked panel.');
  interact(false);
  engine.controller.facing = 'left';
  interact(true);
  assert.equal(engine.activateSaveStation(), false);
  assert.match(engine.statusMessage, /facing/);
  interact(false);
  engine.controller.facing = 'right';
  engine.playerPosition = { x: 64, y: 180 };
  interact(true);
  assert.equal(engine.activateSaveStation(), false);
  assert.match(engine.statusMessage, /facing/);
  engine.destroy();
});

test('dialogue choices invoke validated actions and dialogue progress saves/restores', () => {
  const project = getSampleProjectData();
  const combat = project.scenes.find((scene) => scene.id === 'gym-combat');
  combat.level.entities.doors.push({
    id: 'dialogue-door',
    name: 'Dialogue Door',
    x: 320,
    y: 256,
    width: 32,
    height: 64,
    health: 1,
    targetSceneId: 'gym-movement',
    targetEntryPointId: 'west'
  });
  combat.level.entities.interactables = [{
    id: 'dialogue-terminal',
    type: 'terminal',
    name: 'Dialogue Terminal',
    x: 232,
    y: 176,
    width: 24,
    height: 24,
    interactionRange: 90,
    message: 'Choose a route.',
    actions: [{ type: 'startDialogue', dialogueId: 'relay-route' }]
  }];
  combat.level.dialogues = [{
    id: 'relay-route',
    startNodeId: 'intro',
    nodes: [
      {
        id: 'intro',
        text: 'Route terminal online. Choose an objective.',
        choices: [
          {
            id: 'mark-objective',
            label: 'Track relay objective',
            nextNodeId: 'confirm',
            actions: [{ type: 'setObjective', objectiveId: 'gym.route', status: 'active' }]
          },
          {
            id: 'leave',
            label: 'Not now',
            actions: [{ type: 'showMessage', message: 'Come back when ready.' }]
          }
        ]
      },
      {
        id: 'confirm',
        text: 'Route locked in. Open the training bulkhead?',
        choices: [{
          id: 'open-route',
          label: 'Open it',
          actions: [
            { type: 'openDoor', doorId: 'dialogue-door' },
            { type: 'playAudioCue', cueId: 'ui.dialogue.confirm', bus: 'sfx', volume: 0.6 }
          ]
        }]
      }
    ]
  }];
  assert.deepEqual(validateProjectData(project), []);

  const invalidAction = structuredClone(project);
  invalidAction.scenes.find((scene) => scene.id === 'gym-combat')
    .level.dialogues[0].nodes[0].choices[0].actions[0] = { type: 'eval', code: 'not executed' };
  assert.ok(validateProjectData(invalidAction).some((error) => error.includes('type must be')));
  const invalidNextNode = structuredClone(project);
  invalidNextNode.scenes.find((scene) => scene.id === 'gym-combat')
    .level.dialogues[0].nodes[0].choices[0].nextNodeId = 'missing-node';
  assert.ok(validateProjectData(invalidNextNode).some((error) => error.includes('nextNodeId must reference a dialogue node')));
  const invalidSave = structuredClone(project);
  const invalidActionScene = invalidSave.scenes.find((scene) => scene.id === 'gym-combat');
  invalidActionScene.level.dialogues[0].nodes[1].choices[0].actions.push({
    type: 'changeScene',
    sceneId: 'missing-scene',
    entryPointId: 'west'
  });
  assert.ok(validateProjectData(invalidSave).some((error) => error.includes('targets a scene that does not exist')));

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 200, y: 180 };
  engine.controller.facing = 'right';
  engine.controller.handleKey({ key: 'e', target: null, preventDefault() {} }, true);
  assert.equal(engine.activateSaveStation(), true);
  let dialogueState = engine.getDialogueState();
  assert.equal(dialogueState.dialogueId, 'relay-route');
  assert.equal(dialogueState.nodeId, 'intro');

  assert.equal(engine.consumeDialogueChoice('mark-objective').handled, true);
  dialogueState = engine.getDialogueState();
  assert.equal(dialogueState.nodeId, 'confirm');
  assert.equal(engine.runtimeSaveData.objectives['gym.route'], 'active');

  assert.equal(engine.consumeDialogueChoice('open-route').handled, true);
  assert.equal(engine.getDialogueState(), null);
  assert.equal(engine.doors.find((door) => door.id === 'dialogue-door').open, true);
  const cueIds = engine.consumeRequestedAudioCues().map((cue) => cue.id);
  assert.ok(cueIds.includes('door.open'));
  assert.ok(cueIds.includes('ui.dialogue.confirm'));

  const saveData = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(saveData);
  assert.equal(restored.runtimeSaveData.dialogueProgress['relay-route'], 'confirm');
  restored.startDialogue('relay-route');
  assert.equal(restored.getDialogueState().nodeId, 'confirm');
  const malformedSave = structuredClone(saveData);
  malformedSave.dialogueProgress['relay-route'] = 'missing-node';
  assert.throws(() => normalizeRuntimeSaveData(malformedSave, project), /dialogueProgress node/);
  engine.destroy();
  restored.destroy();
});

test('interactable changeScene actions are validated and execute deterministic scene travel', () => {
  const project = getSampleProjectData();
  const combat = project.scenes.find((scene) => scene.id === 'gym-combat');
  combat.level.entities.interactables = [{
    id: 'travel-terminal',
    type: 'terminal',
    name: 'Travel Terminal',
    x: 232,
    y: 176,
    width: 24,
    height: 24,
    interactionRange: 90,
    message: 'Route online.',
    actions: [{
      type: 'changeScene',
      sceneId: 'gym-movement',
      entryPointId: 'west',
      message: 'Transferred to Movement Gym.'
    }]
  }];
  assert.deepEqual(validateProjectData(project), []);
  const invalidScene = structuredClone(project);
  invalidScene.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[0].sceneId = 'missing-scene';
  assert.ok(validateProjectData(invalidScene).some((error) => error.includes('targets a scene that does not exist')));
  const invalidEntry = structuredClone(project);
  invalidEntry.scenes.find((scene) => scene.id === 'gym-combat')
    .level.entities.interactables[0].actions[0].entryPointId = 'missing-entry';
  assert.ok(validateProjectData(invalidEntry).some((error) => error.includes('targets an entry point that does not exist')));

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 200, y: 180 };
  engine.controller.facing = 'right';
  const interact = (pressed) => engine.controller.handleKey({
    key: 'e', target: null, preventDefault() {}
  }, pressed);
  interact(true);
  assert.equal(engine.activateSaveStation(), true);
  assert.equal(engine.currentSceneId, 'gym-movement');
  assert.equal(engine.currentEntryPointId, 'west');
  assert.equal(engine.statusMessage, 'Transferred to Movement Gym.');
  engine.destroy();
});

test('secret doors stay hidden and blocked until their reveal flag is acquired', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const secretDoor = engine.doors.find((door) => door.id === 'grotto-secret-combat-door');
  assert.equal(secretDoor.hidden, true);
  assert.equal(engine.getRoomMap().rooms.some((room) => room.id === 'gym-combat'), false);
  assert.equal(engine.isColliding(secretDoor.x, secretDoor.y, engine.gameData.player.size), true);
  engine.projectiles.push({
    x: secretDoor.x, y: secretDoor.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 1, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(secretDoor.open, false);

  engine.runtimeSaveData.worldFlags['enemy:grotto:grotto-crawler'] = true;
  engine.refreshHiddenDoors();
  assert.equal(secretDoor.hidden, false);
  assert.ok(engine.getRoomMap().rooms.some((room) => room.id === 'gym-combat'));
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.equal(restored.doors.find((door) => door.id === 'grotto-secret-combat-door').hidden, false);
  assert.ok(restored.getRoomMap().rooms.some((room) => room.id === 'gym-combat'));
  restored.destroy();
  engine.projectiles.push({
    x: secretDoor.x, y: secretDoor.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 1, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(secretDoor.open, true);
  engine.playerPosition = { x: secretDoor.x, y: secretDoor.y };
  assert.equal(engine.tryDoorTransition(), true);
  assert.equal(engine.currentSceneId, 'gym-combat');

  const invalid = structuredClone(project.scenes[0].level);
  invalid.entities.doors.find((door) => door.id === 'grotto-secret-combat-door').hiddenUntilFlag = '';
  assert.throws(() => normalizeLevelData(invalid), /hiddenUntilFlag must be a non-empty world flag ID/);
  engine.destroy();
});

test('gym rooms are reachable and the Double Jump course gate enforces its ability', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.controller.facing = 'left';
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(engine.doors.find((door) => door.id === 'grotto-gym-door').open, true);
  engine.playerPosition = { x: 20, y: 288 };
  engine.movePlayer(0);
  assert.equal(engine.currentSceneId, 'gym-movement');

  engine.loadScene('gym-double-jump', 'west');
  engine.controller.facing = 'right';
  engine.playerPosition = { x: 540, y: 288 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.match(engine.statusMessage, /Double Jump upgrade/);
  assert.equal(engine.doors.find((door) => door.id === 'gym-double-jump-east-door').open, false);

  engine.playerPosition = { x: 176, y: 248 };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.abilities.doubleJump, true);
  engine.playerPosition = { x: 540, y: 288 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(engine.doors.find((door) => door.id === 'gym-double-jump-east-door').open, true);
  engine.destroy();
});

test('gym Dash upgrade enables dash movement and the Dash-gated route', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('gym-movement', 'west');
  engine.playerPosition = { x: 176, y: 248 };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.abilities.dash, true);
  assert.equal(engine.controller.dashEnabled, true);

  const gate = engine.doors.find((door) => door.id === 'gym-movement-east-door');
  engine.playerPosition = { x: gate.x - 42, y: gate.y + 32 };
  engine.runtimeSaveData.abilities.dash = false;
  engine.controller.setDashEnabled(false);
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.match(engine.statusMessage, /dash upgrade/);
  assert.equal(gate.open, false);

  engine.runtimeSaveData.abilities.dash = true;
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(gate.open, true);
  engine.destroy();
});

test('shooting open a door allows traversal to its linked room entry point', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const door = engine.doors[0];
  engine.playerPosition = { x: door.x - 42, y: door.y + 32 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(door.currentHealth, 3);
  assert.match(engine.statusMessage, /Missiles upgrade/);

  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.abilities.missiles, true);

  engine.playerPosition = { x: 480, y: 288 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(engine.switches[0].active, true);
  assert.equal(engine.runtimeSaveData.worldFlags['switch:grotto:grotto-relay'], true);

  engine.playerPosition = { x: door.x - 42, y: door.y + 32 };
  for (let shot = 0; shot < 2; shot += 1) {
    engine.fireProjectile();
    engine.updateProjectiles(0.1);
  }
  assert.equal(door.open, true);
  assert.equal(engine.runtimeSaveData.worldFlags['door:grotto:grotto-bulkhead'], true);
  engine.playerPosition = { x: door.x - 20, y: door.y + 32 };
  engine.controller.input.right = true;
  engine.movePlayer(50);
  assert.equal(engine.currentSceneId, 'foundry');
  assert.equal(engine.currentEntryPointId, 'west');
  assert.deepEqual(engine.playerPosition, { x: 48, y: 288 });
  assert.ok(engine.runtimeSaveData.sceneStates.grotto.playerPosition.x > door.x - 20);
  engine.destroy();
});

test('room transitions keep a single animation loop active', () => {
  const previousRequest = globalThis.requestAnimationFrame;
  const previousCancel = globalThis.cancelAnimationFrame;
  const scheduledFrames = [];
  globalThis.requestAnimationFrame = (callback) => {
    scheduledFrames.push(callback);
    return scheduledFrames.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  const engine = new Engine();
  try {
    engine.loadGameData(getSampleProjectData());
    const door = engine.doors[0];
    door.open = true;
    engine.playerPosition = { x: door.x - 20, y: door.y + 32 };
    engine.start();
    scheduledFrames[0](performance.now() + 16);
    assert.equal(engine.currentSceneId, 'foundry');
    assert.equal(scheduledFrames.length, 2);
  } finally {
    engine.destroy();
    if (previousRequest === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRequest;
    if (previousCancel === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = previousCancel;
  }
});

test('runtime save persists current position and restores the project scene', () => {
  const storageValues = new Map();
  const storage = {
    setItem(key, value) { storageValues.set(key, value); },
    getItem(key) { return storageValues.get(key) ?? null; }
  };
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('foundry', 'west');
  engine.playerPosition = { x: 160, y: 180 };
  engine.health = 3;
  engine.runtimeSaveData.worldFlags.doorOpened = true;
  const saved = engine.saveToStorage(storage);
  assert.deepEqual(saved.playerPosition, { x: 160, y: 180 });
  assert.equal(saved.health, 3);
  assert.equal(saved.worldFlags.doorOpened, true);
  assert.ok(saved.sceneStates.grotto);

  const restoredEngine = new Engine();
  restoredEngine.loadGameData(project);
  const restored = restoredEngine.loadFromStorage(storage);
  assert.equal(restoredEngine.currentSceneId, 'foundry');
  assert.deepEqual(restoredEngine.playerPosition, { x: 160, y: 180 });
  assert.equal(restoredEngine.health, 3);
  assert.equal(restoredEngine.runtimeSaveData.worldFlags.doorOpened, true);
  engine.destroy();
  restoredEngine.destroy();
});

test('weapon switching is ability-gated, changes projectiles, and persists in saves', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const keyEvent = (key) => ({ key, target: null, preventDefault() {} });

  engine.controller.handleKey(keyEvent('c'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.runtimeSaveData.selectedWeapon, 'pulse');
  engine.controller.handleKey(keyEvent('c'), false);

  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.selectedWeapon, 'missiles');
  engine.controller.handleKey(keyEvent('c'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.runtimeSaveData.selectedWeapon, 'pulse');
  engine.controller.handleKey(keyEvent('c'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.runtimeSaveData.selectedWeapon, 'pulse');
  engine.controller.handleKey(keyEvent('c'), false);
  engine.fireProjectile();
  assert.equal(engine.projectiles.at(-1).damage, 1);
  assert.equal(engine.projectiles.at(-1).abilityId, null);

  const save = engine.createSaveData();
  const restoredEngine = new Engine();
  restoredEngine.loadGameData(project);
  restoredEngine.loadSaveData(save);
  assert.equal(restoredEngine.runtimeSaveData.selectedWeapon, 'pulse');
  assert.throws(() => normalizeRuntimeSaveData({
    ...save,
    selectedWeapon: 'missiles',
    abilities: {}
  }, project), /selectedWeapon must be an unlocked weapon/);
  engine.destroy();
  restoredEngine.destroy();
});

test('health capacity upgrades increase and refill health, then persist across saves', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'start');
  engine.maxHealth = 3;
  engine.runtimeSaveData.maxHealth = 3;
  engine.health = 1;
  engine.runtimeSaveData.health = 1;
  engine.playerPosition = { x: 520, y: 208 };
  engine.collectUpgrades();
  assert.equal(engine.maxHealth, 5);
  assert.equal(engine.health, 5);
  assert.equal(engine.runtimeSaveData.maxHealth, 5);
  assert.equal(engine.runtimeSaveData.abilities.healthTank, true);

  const save = engine.createSaveData();
  const restoredEngine = new Engine();
  restoredEngine.loadGameData(project);
  restoredEngine.loadSaveData(save);
  assert.equal(restoredEngine.maxHealth, 5);
  assert.equal(restoredEngine.health, 5);
  assert.equal(restoredEngine.upgrades.some((upgrade) => upgrade.id === 'gym-health-tank'), false);

  const invalid = structuredClone(getSampleProjectData().scenes
    .find((scene) => scene.id === 'gym-checkpoint').level);
  invalid.entities.upgrades.push({
    id: 'bad-health-tank', abilityId: 'badHealthTank', x: 16, y: 16,
    width: 24, height: 24, maxHealthIncrease: 0
  });
  assert.throws(() => normalizeLevelData(invalid), /maxHealthIncrease must be a positive number/);
  engine.destroy();
  restoredEngine.destroy();
});

test('optional Health Tank can be skipped while the room exit remains usable', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'west');
  const tank = engine.upgrades.find((item) => item.id === 'gym-health-tank');
  const exit = engine.doors.find((item) => item.id === 'gym-checkpoint-east-door');
  assert.ok(tank);
  assert.equal(engine.runtimeSaveData.abilities.healthTank, undefined);
  assert.equal(engine.maxHealth, 5);
  assert.equal(exit.requiresAbility, undefined);

  engine.projectiles.push({
    x: exit.x, y: exit.y, width: 8, height: 8, velocityX: 0, velocityY: 0,
    damage: 1, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(exit.open, true);
  engine.playerPosition = { x: exit.x, y: exit.y };
  assert.equal(engine.tryDoorTransition(), true);
  assert.equal(engine.currentSceneId, 'gym-ledge-climb');
  assert.equal(engine.maxHealth, 5);

  engine.loadScene('gym-checkpoint', 'start');
  assert.ok(engine.upgrades.some((item) => item.id === tank.id));
  engine.playerPosition = { x: tank.x, y: tank.y };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.abilities.healthTank, true);
  assert.equal(engine.maxHealth, 7);
  engine.destroy();
});

test('directional melee slash respects range, walls, one-hit input, and cooldown', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.playerPosition = { x: 100, y: 120 };
  engine.controller.facing = 'right';
  engine.enemies = [
    { id: 'front', x: 124, y: 116, width: 24, height: 32, health: 3, hurtTime: 0 },
    { id: 'front-nearby', x: 140, y: 116, width: 16, height: 32, health: 3, hurtTime: 0 },
    { id: 'behind', x: 72, y: 116, width: 24, height: 32, health: 3, hurtTime: 0 }
  ];
  const keyEvent = (key) => ({ key, target: null, preventDefault() {} });
  engine.controller.handleKey(keyEvent('z'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front').health, 2);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front-nearby').health, 2);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'behind').health, 3);

  engine.controller.handleKey(keyEvent('z'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front').health, 2);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front-nearby').health, 2);
  engine.controller.handleKey(keyEvent('z'), false);
  engine.controller.handleKey(keyEvent('z'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front').health, 2);

  engine.meleeCooldown = 0;
  engine.gameData.obstacles.push({ x: 120, y: 110, width: 8, height: 40 });
  engine.controller.handleKey(keyEvent('z'), false);
  engine.controller.handleKey(keyEvent('z'), true);
  engine.updateMetroidvania(0);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'front').health, 2);
  assert.equal(engine.meleeActiveTime, 150);
  engine.destroy();
});

test('charged shots require a hold threshold and launch a stronger projectile', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.playerPosition = { x: 400, y: 180 };
  const keyEvent = (key) => ({ key, target: null, preventDefault() {} });
  const charge = (duration) => {
    engine.controller.handleKey(keyEvent('v'), true);
    engine.controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport,
      duration, () => false);
    engine.controller.handleKey(keyEvent('v'), false);
    engine.updateMetroidvania(0);
  };

  charge(599);
  assert.equal(engine.projectiles.length, 0);
  assert.match(engine.statusMessage, /at least 600 ms/);
  charge(600);
  assert.equal(engine.projectiles.length, 1);
  assert.equal(engine.projectiles[0].damage, 2);
  assert.equal(engine.projectiles[0].charged, true);
  assert.equal(engine.projectiles[0].width, 24);
  assert.equal(engine.statusMessage, 'Charged area shot launched.');
  engine.destroy();
});

test('charged blasts damage only in-range enemies with an unobstructed line of sight', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.enemies = [
    { id: 'blast-origin', x: 100, y: 100, width: 16, height: 16, health: 4, hurtTime: 0 },
    { id: 'blast-nearby', x: 140, y: 100, width: 16, height: 16, health: 4, hurtTime: 0 },
    { id: 'blast-far', x: 220, y: 100, width: 16, height: 16, health: 4, hurtTime: 0 },
    { id: 'blast-blocked', x: 100, y: 150, width: 16, height: 16, health: 4, hurtTime: 0 }
  ];
  engine.gameData.obstacles.push({ x: 96, y: 128, width: 32, height: 8 });
  engine.projectiles.push({
    x: 100, y: 100, width: 8, height: 8, velocityX: 0, velocityY: 0,
    damage: 2, charged: true, areaRadius: 64, stunDuration: 700, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'blast-origin').health, 2);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'blast-nearby').health, 2);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'blast-far').health, 4);
  assert.equal(engine.enemies.find((enemy) => enemy.id === 'blast-blocked').health, 4);
  engine.destroy();
});

test('enemy health drops are collectible once and persist after revisiting the room', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const enemy = engine.enemies.find((item) => item.id === 'grotto-crawler');
  enemy.health = 1;
  engine.playerPosition = { x: 210, y: 288 };
  engine.controller.facing = 'right';
  engine.performMeleeAttack();
  assert.equal(engine.enemies.some((item) => item.id === 'grotto-crawler'), false);

  const dropId = 'drop:grotto-crawler:crawler-heart';
  const drop = engine.pickups.find((item) => item.id === dropId);
  assert.ok(drop);
  assert.equal(drop.amount, 2);
  engine.health = 2;
  engine.playerPosition = { x: drop.x, y: drop.y };
  engine.collectPickups();
  assert.equal(engine.health, 4);
  assert.equal(engine.runtimeSaveData.worldFlags[`pickup:grotto:${dropId}`], true);

  engine.loadScene('foundry', 'west');
  engine.loadScene('grotto', 'start');
  assert.equal(engine.enemies.some((item) => item.id === 'grotto-crawler'), false);
  assert.equal(engine.pickups.some((item) => item.id === dropId), false);

  const invalid = structuredClone(project.scenes[0].level);
  invalid.entities.enemies[0].drops[0].amount = 0;
  assert.throws(() => normalizeLevelData(invalid), /drops\[0\].amount must be a positive number/);
  engine.destroy();
});

test('charged shots stun enemies and suppress their behavior until the effect expires', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('foundry', 'west');
  const shooter = engine.enemies.find((enemy) => enemy.id === 'foundry-sentry');
  engine.playerPosition = { x: shooter.x - 8, y: shooter.y };
  engine.projectiles.push({
    x: shooter.x, y: shooter.y, width: 8, height: 8, velocityX: 0, velocityY: 0,
    damage: 1, stunDuration: 700, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(shooter.stunTime, 700);
  engine.updateEnemies(0.5);
  assert.equal(shooter.stunTime, 200);
  assert.equal(engine.enemyProjectiles.length, 0);
  engine.updateEnemies(0.2);
  assert.equal(shooter.stunTime, 0);
  assert.equal(engine.enemyProjectiles.length, 0);
  engine.updateEnemies(0.016);
  assert.equal(engine.enemyProjectiles.length, 1);
  engine.destroy();
});

test('missile burn/rupture and pulse slow effects deal damage, reduce movement, and expire', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('foundry', 'west');
  const enemy = engine.enemies.find((item) => item.id === 'foundry-crawler');
  enemy.health = 7;
  enemy.speed = 100;
  enemy.patrol = { minX: enemy.x - 100, maxX: enemy.x + 100 };
  engine.runtimeSaveData.abilities.missiles = true;
  engine.runtimeSaveData.selectedWeapon = 'missiles';
  engine.playerPosition = { x: enemy.x - 40, y: enemy.y };
  engine.fireProjectile();
  assert.equal(engine.projectiles[0].burnDuration, 1000);
  engine.updateProjectiles(0);
  assert.equal(enemy.health, 5);
  assert.equal(enemy.burnTime, 1000);
  engine.fireProjectile(true);
  const chargedMissile = engine.projectiles.pop();
  assert.equal(chargedMissile.ruptureDuration, 1200);
  engine.applyEnemyProjectileEffects(enemy, chargedMissile);
  assert.equal(enemy.ruptureTime, 1200);

  engine.runtimeSaveData.selectedWeapon = 'pulse';
  engine.fireProjectile(true);
  const chargedPulse = engine.projectiles.pop();
  assert.equal(chargedPulse.slowDuration, 1200);
  engine.applyEnemyProjectileEffects(enemy, chargedPulse);
  const xBeforeSlowMove = enemy.x;
  engine.updateEnemies(0.5);
  assert.equal(enemy.health, 3);
  assert.equal(enemy.slowTime, 700);
  assert.equal(enemy.ruptureTime, 700);
  assert.ok(enemy.x - xBeforeSlowMove < 75);
  engine.updateEnemies(0.5);
  assert.equal(enemy.burnTime, 0);
  assert.equal(enemy.ruptureTime, 200);
  assert.equal(enemy.slowTime, 200);
  engine.updateEnemies(0.2);
  assert.equal(enemy.ruptureTime, 0);
  assert.equal(enemy.slowTime, 0);
  assert.ok(engine.damageIndicators.some((indicator) => indicator.color === '#ffab6b'));
  assert.ok(engine.damageIndicators.some((indicator) => indicator.color === '#ff9ff1'));
  engine.destroy();
});

test('shielded enemies reject mismatched attacks and take damage from their weakness', () => {
  const project = getSampleProjectData();
  const targetScene = project.scenes.find((scene) => scene.id === 'gym-combat');
  const invalid = structuredClone(targetScene.level);
  delete invalid.entities.enemies.find((enemy) => enemy.id === 'gym-combat-target').weaknessAbilityId;
  assert.throws(() => normalizeLevelData(invalid), /weaknessAbilityId must be specified/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  const target = engine.enemies.find((enemy) => enemy.id === 'gym-combat-target');
  engine.projectiles.push({
    x: target.x, y: target.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 1, abilityId: null,
    burnDuration: 1000, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(target.health, 3);
  assert.equal(target.burnTime, undefined);
  assert.match(engine.statusMessage, /requires missiles/);

  engine.projectiles.push({
    x: target.x, y: target.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 2, abilityId: 'missiles',
    burnDuration: 1000, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(target.health, 1);
  assert.equal(target.burnTime, 1000);
  engine.destroy();
});

test('door validation rejects unknown destination scenes and entry points', () => {
  const unknownScene = getSampleProjectData();
  unknownScene.scenes[0].level.entities.doors[0].targetSceneId = 'missing';
  assert.throws(() => normalizeProjectData(unknownScene), /targets a scene that does not exist/);
  const unknownEntry = getSampleProjectData();
  unknownEntry.scenes[0].level.entities.doors[0].targetEntryPointId = 'missing';
  assert.throws(() => normalizeProjectData(unknownEntry), /targets an entry point that does not exist/);
  const selfTransition = getSampleProjectData();
  selfTransition.scenes[0].transitions.push({
    id: 'loop',
    trigger: { type: 'overlap', x: 64, y: 64, width: 24, height: 24 },
    action: { type: 'changeScene', sceneId: 'grotto', entryPointId: 'start' }
  });
  assert.throws(() => normalizeProjectData(selfTransition), /cannot transition back into its own scene/);
});

test('switches must use the ability required by their linked door', () => {
  const mismatchedAbility = getSampleProjectData();
  mismatchedAbility.scenes[0].level.entities.switches[0].abilityId = 'otherAbility';
  assert.throws(() => normalizeProjectData(mismatchedAbility), /must require the ability used by its switch/);
  const mismatchedDoor = getSampleProjectData();
  mismatchedDoor.scenes[0].level.entities.switches[0].targetDoorId = 'foundry-bulkhead';
  assert.throws(() => normalizeProjectData(mismatchedDoor), /switch targeting this door/);
});

test('one switch unlocks every linked door and validates every target reference', () => {
  const project = getSampleProjectData();
  const grotto = project.scenes.find((scene) => scene.id === 'grotto');
  const relay = grotto.level.entities.switches[0];
  relay.targetDoorIds = ['grotto-bulkhead', 'grotto-gym-door'];
  const gymDoor = grotto.level.entities.doors.find((door) => door.id === 'grotto-gym-door');
  gymDoor.requiresAbility = 'missiles';
  gymDoor.requiresSwitchId = relay.id;
  const normalized = normalizeProjectData(project);
  assert.deepEqual(normalized.scenes.find((scene) => scene.id === 'grotto')
    .level.entities.switches[0].targetDoorIds, relay.targetDoorIds);

  const invalidTarget = structuredClone(project);
  invalidTarget.scenes.find((scene) => scene.id === 'grotto')
    .level.entities.switches[0].targetDoorIds = ['grotto-bulkhead', 'missing-door'];
  assert.throws(() => normalizeProjectData(invalidTarget), /target door "missing-door" must reference a door in this room/);
  const invalidList = structuredClone(project);
  invalidList.scenes.find((scene) => scene.id === 'grotto')
    .level.entities.switches[0].targetDoorIds = ['grotto-bulkhead', 'grotto-bulkhead'];
  assert.throws(() => normalizeProjectData(invalidList), /targetDoorIds must contain unique non-empty door IDs/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.runtimeSaveData.abilities.missiles = true;
  const shoot = (x, y) => {
    engine.projectiles.push({
      x, y, width: 8, height: 8, velocityX: 0, velocityY: 0,
      damage: 1, abilityId: 'missiles', lifetime: 1000
    });
    engine.updateProjectiles(0);
  };
  shoot(gymDoor.x, gymDoor.y);
  assert.equal(engine.doors.find((door) => door.id === gymDoor.id).open, false);
  assert.match(engine.statusMessage, /Activate its relay switch/);
  const relaySwitch = engine.switches.find((item) => item.id === relay.id);
  shoot(relaySwitch.x, relaySwitch.y);
  assert.equal(relaySwitch.active, true);
  for (let hit = 0; hit < 3; hit += 1) shoot(600, 270);
  assert.equal(engine.doors.find((door) => door.id === 'grotto-bulkhead').open, true);
  shoot(gymDoor.x, gymDoor.y);
  assert.equal(engine.doors.find((door) => door.id === gymDoor.id).open, true);
  engine.destroy();
});

test('timed switches temporarily unlock doors and reset when their timer expires', () => {
  const project = getSampleProjectData();
  const grotto = project.scenes.find((scene) => scene.id === 'grotto');
  const relay = grotto.level.entities.switches[0];
  const door = grotto.level.entities.doors.find((item) => item.id === 'grotto-bulkhead');
  relay.durationMs = 500;
  door.health = 4;

  const invalid = structuredClone(project);
  invalid.scenes.find((scene) => scene.id === 'grotto').level.entities.switches[0].durationMs = 0;
  assert.throws(() => normalizeProjectData(invalid), /durationMs must be a positive number/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.runtimeSaveData.abilities.missiles = true;
  const shoot = (x, y) => {
    engine.projectiles.push({
      x, y, width: 8, height: 8, velocityX: 0, velocityY: 0,
      damage: 1, abilityId: 'missiles', lifetime: 1000
    });
    engine.updateProjectiles(0);
  };
  const runtimeDoor = engine.doors.find((item) => item.id === door.id);
  const runtimeSwitch = engine.switches.find((item) => item.id === relay.id);
  shoot(runtimeSwitch.x, runtimeSwitch.y);
  assert.equal(runtimeSwitch.active, true);
  assert.equal(engine.runtimeSaveData.worldFlags['switch:grotto:grotto-relay'], undefined);
  shoot(runtimeDoor.x, runtimeDoor.y);
  assert.equal(runtimeDoor.currentHealth, 3);

  engine.updateMetroidvania(500);
  assert.equal(runtimeSwitch.active, false);
  assert.equal(runtimeSwitch.timerRemaining, 0);
  shoot(runtimeDoor.x, runtimeDoor.y);
  assert.equal(runtimeDoor.currentHealth, 3);
  assert.match(engine.statusMessage, /Activate its relay switch/);

  shoot(runtimeSwitch.x, runtimeSwitch.y);
  assert.equal(runtimeSwitch.active, true);
  const timedSave = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(timedSave);
  assert.equal(restored.switches.find((item) => item.id === relay.id).active, false);
  restored.loadScene('foundry', 'west');
  restored.loadScene('grotto', 'start');
  assert.equal(restored.switches.find((item) => item.id === relay.id).active, false);
  assert.equal(restored.doors.find((item) => item.id === door.id).currentHealth, 4);
  restored.destroy();
  engine.destroy();
});

test('switch sequences require ordered activation, reset on mistakes, and persist progress', () => {
  const project = getSampleProjectData();
  const grotto = project.scenes.find((scene) => scene.id === 'grotto');
  const door = grotto.level.entities.doors.find((item) => item.id === 'grotto-bulkhead');
  const sequence = [1, 2, 3].map((order) => ({
    id: `relay-sequence-${order}`,
    name: `Sequence Relay ${order}`,
    x: 120 + order * 48, y: 200, width: 24, height: 24,
    abilityId: 'missiles', targetDoorId: door.id,
    sequenceGroup: 'grotto-relay-sequence', sequenceOrder: order
  }));
  grotto.level.entities.switches.push(...sequence);
  door.requiresSwitchId = sequence[2].id;
  assert.deepEqual(validateLevelData(grotto.level), []);

  const invalidOrder = structuredClone(grotto.level);
  invalidOrder.entities.switches.find((item) => item.id === 'relay-sequence-3').sequenceOrder = 2;
  assert.throws(() => normalizeLevelData(invalidOrder), /orders must be unique and contiguous starting at one/);
  const invalidGate = structuredClone(grotto.level);
  invalidGate.entities.doors.find((item) => item.id === door.id).requiresSwitchId = sequence[0].id;
  assert.throws(() => normalizeLevelData(invalidGate), /must reference the final switch in its sequence/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.runtimeSaveData.abilities.missiles = true;
  const shoot = (runtime, target) => {
    runtime.projectiles.push({
      x: target.x, y: target.y, width: 8, height: 8, velocityX: 0, velocityY: 0,
      damage: 1, abilityId: 'missiles', lifetime: 1000
    });
    runtime.updateProjectiles(0);
  };
  const runtimeSequence = sequence.map((item) =>
    engine.switches.find((candidate) => candidate.id === item.id));
  shoot(engine, sequence[1]);
  assert.ok(runtimeSequence.every((item) => !item.active));
  assert.match(engine.statusMessage, /sequence reset/);
  shoot(engine, sequence[0]);
  assert.equal(runtimeSequence[0].active, true);
  engine.loadScene('foundry', 'west');
  engine.loadScene('grotto', 'start');
  const returnedSequence = sequence.map((item) =>
    engine.switches.find((candidate) => candidate.id === item.id));
  assert.equal(returnedSequence[0].active, true);
  assert.equal(returnedSequence[1].active, false);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  const restoredSequence = sequence.map((item) =>
    restored.switches.find((candidate) => candidate.id === item.id));
  assert.equal(restoredSequence[0].active, true);
  shoot(restored, sequence[1]);
  shoot(restored, sequence[2]);
  const runtimeDoor = restored.doors.find((item) => item.id === door.id);
  assert.equal(runtimeDoor.open, false);
  shoot(restored, { x: runtimeDoor.x, y: runtimeDoor.y });
  assert.equal(runtimeDoor.currentHealth, 2);
  assert.match(restored.statusMessage, /Bulkhead damaged/);
  restored.destroy();
  engine.destroy();
});

test('combat damages the player, defeats enemies, and collects health pickups', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const enemy = engine.enemies[0];
  engine.controller.handleKey({ key: 'x', target: null, preventDefault() {} }, true);
  engine.updateMetroidvania(0);
  assert.equal(engine.projectiles.length, 1);
  assert.equal(engine.projectiles[0].abilityId, null);
  assert.equal(engine.projectiles[0].damage, 1);
  engine.projectiles = [];

  engine.playerPosition = { x: enemy.x, y: enemy.y };
  engine.checkEnemyContact();
  assert.equal(engine.health, 4);
  assert.equal(engine.takeDamage(), false);
  assert.equal(engine.health, 4);

  engine.playerPosition = { x: enemy.x - 40, y: enemy.y };
  engine.controller.facing = 'right';
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(enemy.health, 1);
  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  assert.equal(engine.runtimeSaveData.abilities.missiles, true);
  assert.equal(engine.upgrades.length, 0);
  engine.fireProjectile();
  assert.equal(engine.projectiles.at(-1).damage, 2);
  assert.equal(engine.projectiles.at(-1).abilityId, 'missiles');
  assert.equal(engine.projectiles.at(-1).width, 18);
  assert.equal(engine.statusMessage, 'Missile launched.');
  engine.playerPosition = { x: enemy.x - 40, y: enemy.y };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(engine.enemies.length, 0);
  assert.equal(engine.runtimeSaveData.worldFlags['enemy:grotto:grotto-crawler'], true);

  engine.playerPosition = { x: engine.pickups[0].x, y: engine.pickups[0].y };
  engine.collectPickups();
  assert.equal(engine.health, 5);
  assert.equal(engine.pickups.length, 1);
  assert.equal(engine.pickups[0].id, 'drop:grotto-crawler:crawler-heart');
  assert.equal(engine.runtimeSaveData.worldFlags['pickup:grotto:grotto-heart'], true);
  engine.destroy();
});

test('combat feedback shows applied damage and caps knockback against room walls', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('gym-combat', 'start');
  const wall = { x: 536, y: 152, width: 32, height: 32 };
  engine.gameData.obstacles.push(wall);
  const enemy = {
    id: 'feedback-target', x: wall.x - 28, y: wall.y + 8, width: 28, height: 24,
    health: 4, damage: 1, hurtTime: 0, stunTime: 0
  };
  engine.enemies = [enemy];
  engine.playerPosition = { x: enemy.x - 48, y: enemy.y };
  assert.equal(engine.damageEnemy(enemy, 2), true);
  assert.equal(enemy.health, 2);
  assert.equal(enemy.knockbackVelocity, 150);
  assert.deepEqual(engine.damageIndicators[0], {
    x: enemy.x + enemy.width / 2, y: enemy.y, text: '-2', color: '#ffe2a8', remaining: 700
  });

  const originalX = enemy.x;
  engine.updateEnemies(0.16);
  assert.equal(enemy.x, originalX);
  engine.updateMetroidvania(500);
  assert.equal(engine.damageIndicators.length, 1);
  engine.updateMetroidvania(200);
  assert.equal(engine.damageIndicators.length, 0);

  engine.health = 5;
  engine.invulnerabilityTime = 0;
  assert.equal(engine.takeDamage(2), true);
  assert.equal(engine.damageIndicators.at(-1).text, '-2');
  engine.destroy();
});

test('flying enemies pursue the player and stationary shooters fire within range', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('foundry', 'west');

  const flyer = engine.enemies.find((enemy) => enemy.id === 'foundry-stalker');
  const shooter = engine.enemies.find((enemy) => enemy.id === 'foundry-sentry');
  assert.ok(flyer);
  assert.ok(shooter);

  engine.playerPosition = { x: 400, y: 288 };
  const playerCenter = () => ({
    x: engine.playerPosition.x + engine.gameData.player.size / 2,
    y: engine.playerPosition.y + engine.gameData.player.size / 2
  });
  const distanceToFlyer = () => {
    const center = playerCenter();
    return Math.hypot(center.x - (flyer.x + flyer.width / 2), center.y - (flyer.y + flyer.height / 2));
  };
  const startDistance = distanceToFlyer();
  const shooterPosition = { x: shooter.x, y: shooter.y };
  engine.updateEnemies(0.1);
  assert.ok(distanceToFlyer() < startDistance);
  assert.deepEqual({ x: shooter.x, y: shooter.y }, shooterPosition);
  assert.equal(engine.enemyProjectiles.length, 1);
  assert.equal(engine.enemyProjectiles[0].remainingRange, shooter.attackRange);

  engine.updateEnemyProjectiles(0.5);
  assert.equal(engine.health, 4);
  assert.equal(engine.enemyProjectiles.length, 0);

  engine.playerPosition = { x: 200, y: 288 };
  shooter.attackCooldownRemaining = 0;
  engine.updateEnemies(0.1);
  assert.equal(engine.enemyProjectiles.length, 0);
  engine.destroy();
});

test('hunter enemies transition through alert, pursue, attack, hurt, and defeated states', () => {
  const project = getSampleProjectData();
  const combatLevel = project.scenes.find((scene) => scene.id === 'gym-combat').level;
  const invalid = structuredClone(combatLevel);
  invalid.entities.enemies.find((enemy) => enemy.id === 'gym-combat-hunter').aiMode = 'teleport';
  assert.throws(() => normalizeLevelData(invalid), /aiMode must be hunter when specified/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'start');
  const hunter = engine.enemies.find((enemy) => enemy.id === 'gym-combat-hunter');
  engine.playerPosition = { x: 288, y: 288 };
  const sightBlocker = { x: 350, y: 288, width: 32, height: 48 };
  engine.gameData.obstacles.push(sightBlocker);
  engine.updateEnemies(0);
  assert.equal(hunter.state, 'idle');
  engine.gameData.obstacles.splice(engine.gameData.obstacles.indexOf(sightBlocker), 1);
  engine.updateEnemies(0);
  assert.equal(hunter.state, 'alert');
  engine.updateEnemies(0.4);
  assert.equal(hunter.state, 'pursue');
  engine.updateEnemies(0.5);
  assert.ok(hunter.x < 420);
  engine.playerPosition = { x: hunter.x - 24, y: hunter.y };
  engine.updateEnemies(0);
  assert.equal(hunter.state, 'attack');
  engine.health = 5;
  engine.updateEnemies(0.016);
  assert.equal(engine.health, 4);
  assert.equal(hunter.state, 'attack');
  engine.updateEnemies(0.5);
  assert.equal(engine.health, 4);

  engine.damageEnemy(hunter, 1);
  assert.equal(hunter.state, 'hurt');
  engine.updateEnemies(0.12);
  assert.equal(hunter.state, 'pursue');
  engine.playerPosition = { x: hunter.x - 24, y: hunter.y };
  engine.updateEnemies(0);
  assert.equal(hunter.state, 'attack');
  engine.damageEnemy(hunter, 10);
  assert.equal(hunter.state, 'defeated');
  assert.equal(engine.enemies.includes(hunter), false);
  engine.destroy();
});

test('enemy behaviors and combat settings are validated', () => {
  const invalidBehavior = getSampleProjectData();
  invalidBehavior.scenes[1].level.entities.enemies[1].behavior = 'teleport';
  assert.throws(() => normalizeProjectData(invalidBehavior), /behavior must be patrol, flyer, or shooter/);

  const invalidRange = getSampleProjectData();
  invalidRange.scenes[1].level.entities.enemies[2].attackRange = 0;
  assert.throws(() => normalizeProjectData(invalidRange), /attackRange must be a positive number/);
});

test('bosses telegraph attacks, change phases, and remain defeated after restoring a save', () => {
  const project = getSampleProjectData();
  const invalidBoss = structuredClone(project.scenes
    .find((scene) => scene.id === 'gym-checkpoint').level);
  invalidBoss.entities.bosses[0].phaseThresholds = [1];
  assert.throws(() => normalizeLevelData(invalidBoss), /phaseThresholds\[0\] must be between zero and one/);
  invalidBoss.entities.bosses[0].phaseThresholds = [0.5, 0.5];
  assert.throws(() => normalizeLevelData(invalidBoss), /phaseThresholds must not contain duplicates/);
  invalidBoss.entities.bosses[0].phaseThresholds = [0.5];
  invalidBoss.entities.bosses[0].phaseDamage = [2, 0];
  assert.throws(() => normalizeLevelData(invalidBoss), /phaseDamage\[1\] must be a positive number/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'start');
  const boss = engine.bosses.find((item) => item.id === 'gym-checkpoint-titan');
  engine.playerPosition = { x: boss.x - 12, y: boss.y };
  engine.health = 5;
  engine.updateBosses(0);
  assert.equal(boss.telegraphTimeRemaining, 600);
  engine.updateBosses(0.3);
  assert.equal(engine.health, 5);
  engine.updateBosses(0.3);
  assert.equal(engine.health, 3);

  for (let hit = 0; hit < 5; hit += 1) engine.performMeleeAttack();
  assert.equal(boss.health, 5);
  assert.equal(boss.phase, 2);
  assert.match(engine.statusMessage, /enters phase 2/);
  engine.health = 5;
  engine.invulnerabilityTime = 0;
  engine.playerPosition = { x: boss.x - 12, y: boss.y };
  engine.updateBosses(1.8);
  engine.updateBosses(0.6);
  assert.equal(engine.health, 2);
  assert.match(engine.statusMessage, /phase 2 attack/);
  engine.damageBoss(boss, 5);
  assert.equal(engine.bosses.length, 0);
  assert.equal(engine.runtimeSaveData.worldFlags['boss:gym-checkpoint:gym-checkpoint-titan'], true);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.equal(restored.bosses.some((item) => item.id === 'gym-checkpoint-titan'), false);
  restored.destroy();
  engine.destroy();
});

test('miniboss reward flags open shortcuts once and persist through room travel and save restore', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'start');
  const boss = engine.bosses.find((item) => item.id === 'gym-checkpoint-titan');
  const shortcut = engine.doors.find((item) => item.id === 'gym-checkpoint-titan-shortcut');
  const rewardFlag = 'bossReward:gym-checkpoint:training-titan';
  assert.equal(shortcut.open, false);

  const invalid = structuredClone(project.scenes.find((scene) => scene.id === 'gym-checkpoint').level);
  invalid.entities.bosses[0].shortcutDoorId = 'missing-door';
  assert.throws(() => normalizeLevelData(invalid), /shortcutDoorId must reference a door in this room/);
  engine.damageBoss(boss, boss.health);
  assert.equal(engine.runtimeSaveData.worldFlags[rewardFlag], true);
  assert.equal(shortcut.open, true);
  assert.match(engine.statusMessage, /Reward secured and shortcut opened/);
  assert.equal(engine.bosses.includes(boss), false);

  const save = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.bosses.some((item) => item.id === boss.id), false);
  assert.equal(restored.doors.find((item) => item.id === shortcut.id).open, true);
  restored.destroy();
  engine.destroy();
});

test('pushable blocks press weight plates and cannot pass through solid walls', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-ledge-climb', 'start');
  const plate = engine.pressurePlates.find((item) => item.id === 'gym-ledge-weight-plate');
  const block = engine.pushableObjects.find((item) => item.id === 'gym-ledge-weight-block');
  const gate = engine.doors.find((item) => item.id === 'gym-ledge-pressure-gate');
  const invalid = structuredClone(project);
  invalid.scenes.find((scene) => scene.id === 'gym-ledge-climb')
    .level.entities.doors.find((item) => item.id === gate.id).requiresPressurePlateId = 'missing-plate';
  assert.throws(() => normalizeProjectData(invalid), /requiresPressurePlateId must reference a pressure plate/);

  engine.playerPosition = { x: 352, y: 296 };
  engine.controller.input.right = true;
  engine.updatePressurePlates();
  assert.equal(plate.active, false);

  engine.projectiles.push({
    x: gate.x, y: gate.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 1, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(gate.open, false);
  assert.match(engine.statusMessage, /pressure plate/);

  for (let push = 0; push < 8; push += 1) {
    engine.controller.wallDirection = 1;
    engine.updatePushableObjects(50);
  }
  engine.updatePressurePlates();
  assert.equal(plate.active, true);
  assert.ok(block.x + block.width <= 432);
  assert.equal(engine.isColliding(432, 296, 24), true);

  engine.projectiles.push({
    x: gate.x, y: gate.y, width: 8, height: 8,
    velocityX: 0, velocityY: 0, damage: 1, lifetime: 1000
  });
  engine.updateProjectiles(0);
  assert.equal(gate.open, true);
  engine.destroy();
});

test('breakable walls block travel until damaged by a permitted attack and persist after destruction', () => {
  const project = getSampleProjectData();
  const invalidWall = structuredClone(project.scenes
    .find((scene) => scene.id === 'gym-combat').level);
  invalidWall.entities.breakableWalls[0].health = 0;
  assert.throws(() => normalizeLevelData(invalidWall), /breakableWalls\[0\]\.health must be a positive number/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'start');
  const wall = engine.breakableWalls.find((item) => item.id === 'gym-combat-missile-wall');
  assert.equal(engine.isColliding(wall.x, wall.y, engine.gameData.player.size), true);

  const shootWall = (abilityId) => engine.projectiles.push({
    x: wall.x, y: wall.y, width: 8, height: 8, velocityX: 0, velocityY: 0,
    damage: 1, abilityId, lifetime: 1000
  });
  shootWall('pulse');
  engine.updateProjectiles(0);
  assert.equal(wall.currentHealth, 2);
  assert.match(engine.statusMessage, /requires the missiles upgrade/);

  engine.runtimeSaveData.abilities.missiles = true;
  shootWall('missiles');
  engine.updateProjectiles(0);
  assert.equal(wall.currentHealth, 1);
  assert.equal(engine.isColliding(wall.x, wall.y, engine.gameData.player.size), true);
  shootWall('missiles');
  engine.updateProjectiles(0);
  assert.equal(engine.breakableWalls.length, 0);
  assert.equal(engine.runtimeSaveData.worldFlags['breakableWall:gym-combat:gym-combat-missile-wall'], true);
  assert.equal(engine.isColliding(wall.x, wall.y, engine.gameData.player.size), false);

  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(engine.createSaveData());
  assert.equal(restored.breakableWalls.some((item) => item.id === wall.id), false);
  restored.destroy();
  engine.destroy();
});

test('up arrow aims upward and fires vertical shots without triggering a jump', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const enemy = engine.enemies[0];
  enemy.x = 244;
  enemy.y = 256;
  engine.playerPosition = { x: 244, y: 288 };

  const event = (key) => ({ key, target: null, preventDefault() {} });
  engine.controller.handleKey(event('ArrowUp'), true);
  assert.equal(engine.controller.input.aimUp, true);
  assert.equal(engine.controller.jumpBuffer, 0);

  engine.fireProjectile();
  const projectile = engine.projectiles[0];
  assert.equal(projectile.velocityX, 0);
  assert.ok(projectile.velocityY < 0);
  assert.equal(projectile.x + projectile.width / 2, engine.playerPosition.x + engine.gameData.player.size / 2);
  engine.updateProjectiles(0);
  assert.equal(enemy.health, 1);
  assert.equal(engine.projectiles.length, 0);

  engine.controller.handleKey(event('ArrowUp'), false);
  assert.equal(engine.controller.input.aimUp, false);
  engine.controller.handleKey(event('w'), true);
  assert.equal(engine.controller.jumpBuffer, 0);
  engine.controller.handleKey(event(' '), true);
  assert.equal(engine.controller.jumpBuffer, 120);
  engine.destroy();
});

test('platformer movement uses arrows and Space instead of WASD', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const controller = engine.controller;
  const event = (key) => ({ key, target: null, preventDefault() {} });

  controller.handleKey(event('a'), true);
  controller.handleKey(event('d'), true);
  controller.handleKey(event('w'), true);
  assert.equal(controller.input.left, false);
  assert.equal(controller.input.right, false);
  assert.equal(controller.jumpBuffer, 0);

  controller.handleKey(event('ArrowLeft'), true);
  controller.handleKey(event('ArrowRight'), true);
  controller.handleKey(event(' '), true);
  assert.equal(controller.input.left, true);
  assert.equal(controller.input.right, true);
  assert.equal(controller.jumpBuffer, 120);
  engine.destroy();
});

test('keyboard controls can be rebound without conflicts or editable-field gameplay', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const controller = engine.controller;
  assert.deepEqual(engine.rebindControl('jump', 'k'), { ok: true });
  assert.equal(controller.bindings.jump, 'k');
  const keyEvent = (key, target = null) => ({ key, target, preventDefault() {} });
  controller.handleKey(keyEvent('k'), true);
  assert.equal(controller.jumpBuffer, 120);
  controller.handleKey(keyEvent('k'), false);
  controller.jumpBuffer = 0;

  const conflict = engine.rebindControl('left', 'k');
  assert.equal(conflict.ok, false);
  assert.match(conflict.error, /already assigned to "left"/);
  assert.equal(controller.bindings.left, 'arrowleft');

  class EditableInput extends HTMLElement {
    constructor() {
      super();
      this.tagName = 'INPUT';
      this.isContentEditable = false;
    }
  }
  controller.handleKey(keyEvent('k', new EditableInput()), true);
  assert.equal(controller.jumpBuffer, 0);

  const topDownEngine = new Engine();
  topDownEngine.loadGameData(getSampleGameData());
  assert.deepEqual(topDownEngine.rebindControl('left', 'a'), { ok: true });
  topDownEngine.controller.handleKey(keyEvent('a'), true);
  assert.equal(topDownEngine.controller.input.left, true);

  const save = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.controller.bindings.jump, 'k');
  const invalid = { ...save, settings: { keyBindings: { jump: 'arrowleft' } } };
  assert.throws(() => normalizeRuntimeSaveData(invalid, project), /already assigned to "left"/);
  engine.destroy();
  restored.destroy();
  topDownEngine.destroy();
});

test('touch input is consumed by platformer actions and canvas view selection stays isolated', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  const actions = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: true,
    fire: false,
    melee: false,
    interact: false,
    dash: false,
    grapple: false,
    switchWeapon: false,
    charge: false
  };
  engine.setTouchInput({ getActions: () => ({ ...actions }) });
  engine.controller.updateGamepadActions();
  assert.equal(engine.controller.jumpBuffer, 120);
  assert.equal(getCanvasView({ viewport: { width: 10, height: 20 } }, 'topDown').width, 10);
  assert.equal(getCanvasView({
    viewport: { width: 10, height: 20 },
    camera: { width: 30, height: 40 }
  }, 'platformer').width, 30);
  assert.deepEqual(getCanvasDisplaySize({ width: 640, height: 360 }, { width: 1280, height: 600 }), {
    width: 1066,
    height: 600,
    scale: 600 / 360
  });
  assert.equal(isFullscreenSupported({ requestFullscreen() {} }, { exitFullscreen() {} }), true);
  assert.equal(isFullscreenSupported({}, { exitFullscreen() {} }), false);
  engine.destroy();
});

test('engine touch controls provide in-canvas pause and phone orientation layouts', () => {
  const engineHtml = readFileSync(new URL('../engine/index.html', import.meta.url), 'utf8');
  const engineStyles = readFileSync(new URL('../engine/style.css', import.meta.url), 'utf8');
  const engineApp = readFileSync(new URL('../engine/app.js', import.meta.url), 'utf8');
  assert.match(
    engineHtml,
    /<div class="canvas-frame">[\s\S]*<div class="surface-controls"[^>]*>[\s\S]*id="pause-game"[^>]*>Pause<\/button>/
  );
  assert.match(engineHtml, /id="game-menu-toggle"[^>]*aria-controls="game-menu"/);
  assert.match(engineHtml, /id="game-menu"[^>]*hidden/);
  assert.match(engineHtml, /id="toggle-status"[^>]*aria-pressed="false">Show Log/);
  assert.match(engineApp, /gameMenuContent\.append\([\s\S]*document\.querySelector\('\.engine-header \.controls'\)/);
  assert.match(engineApp, /function setMenuOpen\(open\)/);
  assert.match(engineApp, /function syncStatusVisibility\(\)/);
  assert.match(engineApp, /canvasFrame\.clientHeight - controlsHeight - statusHeight/);
  assert.match(engineStyles, /\.canvas-frame\.has-status/);
  assert.match(
    engineStyles,
    /@media \(pointer: coarse\) and \(orientation: landscape\) and \(max-width: 900px\)/
  );
  assert.match(
    engineStyles,
    /grid-template-columns: minmax\(132px, auto\) minmax\(0, 1fr\) minmax\(154px, auto\);/
  );
  assert.match(engineStyles, /\.touch-controls \{[\s\S]*display: contents;/);
  assert.match(engineStyles, /\.touch-joystick \{[\s\S]*grid-column: 1;/);
  assert.match(engineStyles, /\.touch-actions \{[\s\S]*grid-column: 3;/);
  assert.match(engineApp, /const landscapeTouchLayout = touchCapable/);
});

test('PWA precache includes every engine runtime module import', () => {
  const serviceWorker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  [
    './engine/engine.js',
    './engine/interactions.js',
    './engine/mapProgression.js',
    './engine/saveState.js',
    './engine/platform/touchInput.js',
    './engine/platform/fullscreen.js',
    './engine/rendering/canvasViewport.js',
    './engine/controllers/keyboardTopDownController.js',
    './engine/controllers/platformerController.js',
    './shared/levelSchema.js',
    './shared/projectSchema.js'
  ].forEach((asset) => assert.ok(serviceWorker.includes(`'${asset}'`), `Missing precache asset: ${asset}`));
});

test('upgrades persist across room travel and save restore', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.playerPosition = { x: 380, y: 288 };
  engine.collectUpgrades();
  engine.loadScene('foundry', 'west');
  assert.equal(engine.runtimeSaveData.abilities.missiles, true);

  const save = engine.createSaveData();
  const restoredEngine = new Engine();
  restoredEngine.loadGameData(project);
  restoredEngine.loadSaveData(save);
  assert.equal(restoredEngine.runtimeSaveData.abilities.missiles, true);
  assert.equal(restoredEngine.runtimeSaveData.selectedWeapon, 'missiles');
  assert.equal(restoredEngine.upgrades.length, 1);
  assert.equal(restoredEngine.upgrades[0].abilityId, 'doubleJump');

  restoredEngine.loadScene('foundry', 'west');
  assert.equal(restoredEngine.controller.doubleJumpEnabled, false);
  restoredEngine.controller.isGrounded = true;
  restoredEngine.controller.queueJump();
  restoredEngine.controller.update(restoredEngine.playerPosition, restoredEngine.gameData.player,
    restoredEngine.gameData.viewport, 0, (x, y, size) => restoredEngine.isColliding(x, y, size));
  assert.equal(restoredEngine.controller.jumpsUsed, 1);
  restoredEngine.controller.queueJump();
  restoredEngine.controller.update(restoredEngine.playerPosition, restoredEngine.gameData.player,
    restoredEngine.gameData.viewport, 0, (x, y, size) => restoredEngine.isColliding(x, y, size));
  assert.equal(restoredEngine.controller.jumpsUsed, 1);
  restoredEngine.controller.jumpBuffer = 0;

  restoredEngine.playerPosition = { x: 176, y: 232 };
  restoredEngine.collectUpgrades();
  assert.equal(restoredEngine.runtimeSaveData.abilities.doubleJump, true);
  assert.equal(restoredEngine.controller.doubleJumpEnabled, true);
  assert.equal(restoredEngine.upgrades.length, 0);
  const doubleJumpSave = restoredEngine.createSaveData();
  const finalEngine = new Engine();
  finalEngine.loadGameData(project);
  finalEngine.loadSaveData(doubleJumpSave);
  assert.equal(finalEngine.controller.doubleJumpEnabled, true);

  finalEngine.controller.isGrounded = true;
  finalEngine.controller.queueJump();
  finalEngine.controller.update(finalEngine.playerPosition, finalEngine.gameData.player,
    finalEngine.gameData.viewport, 0, (x, y, size) => finalEngine.isColliding(x, y, size));
  assert.equal(finalEngine.controller.jumpsUsed, 1);
  finalEngine.controller.queueJump();
  finalEngine.controller.update(finalEngine.playerPosition, finalEngine.gameData.player,
    finalEngine.gameData.viewport, 0, (x, y, size) => finalEngine.isColliding(x, y, size));
  assert.equal(finalEngine.controller.jumpsUsed, 2);
  finalEngine.controller.queueJump();
  finalEngine.controller.update(finalEngine.playerPosition, finalEngine.gameData.player,
    finalEngine.gameData.viewport, 0, (x, y, size) => finalEngine.isColliding(x, y, size));
  assert.equal(finalEngine.controller.jumpsUsed, 2);
  finalEngine.controller.jumpBuffer = 0;
  finalEngine.controller.velocityY = 900;
  const landingPosition = { x: 48, y: 288 };
  finalEngine.controller.update(landingPosition, finalEngine.gameData.player,
    finalEngine.gameData.viewport, 50, (x, y, size) => finalEngine.isColliding(x, y, size));
  assert.equal(finalEngine.controller.isGrounded, true);
  assert.equal(finalEngine.controller.jumpsUsed, 0);
  engine.destroy();
  restoredEngine.destroy();
  finalEngine.destroy();
});

test('sample project round-trips through editor data and engine scene loading', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const platformerScene = project.scenes.find((scene) => scene.id === 'foundry');
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = platformerScene.id;
  editor.currentEntryPointId = 'west';
  editor.currentLevel = normalizeLevelData(platformerScene.level);
  editor.currentLevel.player.x = 64;

  const exportedProject = editor.getProjectData();
  assert.equal(exportedProject.startSceneId, 'grotto');
  const playtestProject = editor.getPlaytestProjectData();
  assert.equal(playtestProject.startSceneId, 'foundry');
  const engine = new Engine();
  engine.loadGameData(playtestProject);
  assert.equal(engine.currentSceneId, 'foundry');
  assert.equal(engine.controllerMode, 'platformer');
  assert.equal(engine.playerPosition.x, 64);
  assert.equal(engine.projectData.scenes.length, 7);
  engine.destroy();
});

test('editor checkpoint playtest payload restores checkpoint spawn without mutating project data', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const scene = project.scenes.find((item) => item.id === 'gym-checkpoint');
  const checkpoint = scene.level.entities.checkpoints[0];
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = scene.id;
  editor.currentEntryPointId = scene.entryPoints[0].id;
  editor.currentLevel = normalizeLevelData(scene.level);
  const before = JSON.stringify(editor.currentProject);

  const payload = editor.getPlaytestPayload({ spawnMode: 'checkpoint', checkpointId: checkpoint.id });
  assert.ok(payload.projectData);
  assert.ok(payload.runtimeSaveData);
  assert.equal(payload.projectData.startSceneId, scene.id);
  assert.equal(payload.runtimeSaveData.checkpoint.sceneId, scene.id);
  assert.equal(payload.runtimeSaveData.checkpoint.checkpointId, checkpoint.id);
  assert.deepEqual(payload.runtimeSaveData.playerPosition, { x: checkpoint.x, y: checkpoint.y });

  const engine = new Engine();
  engine.loadGameData(payload.projectData);
  engine.loadSaveData(payload.runtimeSaveData);
  assert.equal(engine.currentSceneId, scene.id);
  assert.equal(engine.runtimeSaveData.checkpoint.checkpointId, checkpoint.id);
  assert.deepEqual(engine.playerPosition, { x: checkpoint.x, y: checkpoint.y });
  assert.equal(JSON.stringify(editor.currentProject), before);
  engine.destroy();
});

test('top-down controller ignores WASD and moves with arrow keys', () => {
  const engine = new Engine();
  const level = getSampleGameData();
  engine.loadGameData(level);
  const initialPosition = { ...engine.playerPosition };
  engine.controller.handleKey({ key: 'd', target: null, preventDefault() {} }, true);
  engine.movePlayer(50);
  assert.deepEqual(engine.playerPosition, initialPosition);

  engine.controller.handleKey({ key: 'ArrowRight', target: null, preventDefault() {} }, true);
  engine.movePlayer(50);
  assert.ok(engine.playerPosition.x > initialPosition.x);
  engine.destroy();
});

test('platformer controller falls onto platforms and can jump', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('grotto', 'start');
  for (let frame = 0; frame < 20; frame += 1) engine.movePlayer(50);

  const floorY = 320 - engine.gameData.player.size;
  assert.ok(Math.abs(engine.playerPosition.y - floorY) < 0.01);
  assert.equal(engine.controller.isGrounded, true);

  engine.controller.handleKey({ key: ' ', target: null, preventDefault() {} }, true);
  engine.movePlayer(50);
  assert.ok(engine.playerPosition.y < floorY);
  assert.ok(engine.controller.velocityY < 0);
  engine.destroy();
});

test('gamepad movement and actions work in both controllers and recover after disconnect', () => {
  const previousNavigator = window.navigator;
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  const pad = { connected: true, axes: [0, 0], buttons };
  window.navigator = { getGamepads: () => [pad] };

  const topDown = new Engine();
  topDown.loadGameData(getSampleGameData());
  const initialX = topDown.playerPosition.x;
  pad.axes[0] = 1;
  topDown.movePlayer(50);
  assert.ok(topDown.playerPosition.x > initialX);
  pad.connected = false;
  const stoppedX = topDown.playerPosition.x;
  topDown.movePlayer(50);
  assert.equal(topDown.playerPosition.x, stoppedX);
  pad.connected = true;
  pad.axes[0] = -1;
  topDown.movePlayer(50);
  assert.ok(topDown.playerPosition.x < stoppedX);

  const platformer = new Engine();
  platformer.loadGameData(getSampleProjectData());
  platformer.loadScene('gym-movement', 'start');
  const controller = platformer.controller;
  controller.isGrounded = true;
  pad.axes = [1, 0];
  pad.buttons[0] = { pressed: true, value: 1 };
  pad.buttons[2] = { pressed: true, value: 1 };
  pad.buttons[5] = { pressed: true, value: 1 };
  const platformerStartX = platformer.playerPosition.x;
  platformer.movePlayer(50);
  assert.ok(platformer.playerPosition.x > platformerStartX);
  assert.ok(controller.velocityY < 0);
  assert.ok(platformer.projectiles.length > 0);
  assert.equal(controller.grappleHeld, true);

  pad.connected = false;
  platformer.movePlayer(50);
  assert.equal(controller.grappleHeld, false);
  pad.connected = true;
  pad.buttons[5] = { pressed: false, value: 0 };
  pad.buttons[0] = { pressed: false, value: 0 };
  pad.buttons[2] = { pressed: false, value: 0 };
  pad.axes = [0, 0];
  platformer.movePlayer(50);
  pad.buttons[2] = { pressed: true, value: 1 };
  controller.update(platformer.playerPosition, platformer.gameData.player, platformer.gameData.viewport,
    16, () => false);
  assert.equal(controller.consumeAttack(), true);

  topDown.destroy();
  platformer.destroy();
  if (previousNavigator === undefined) delete window.navigator;
  else window.navigator = previousNavigator;
});

test('platformer controller supports coyote-time jumps and variable jump height', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const controller = engine.controller;
  controller.isGrounded = false;
  controller.coyoteTimeRemaining = 80;
  controller.queueJump();
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 16,
    () => false);
  assert.ok(controller.velocityY < 0);
  assert.equal(controller.coyoteTimeRemaining, 0);

  controller.input.jump = true;
  controller.velocityY = -300;
  controller.handleKey({ key: ' ', target: null, preventDefault() {} }, false);
  assert.equal(controller.velocityY, -150);

  controller.velocityY = 0;
  controller.coyoteTimeRemaining = 0;
  controller.isGrounded = false;
  controller.queueJump();
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 16,
    () => false);
  assert.ok(Math.abs(controller.velocityY - 22.4) < 0.0001);
  engine.destroy();
});

test('platformer acceleration distinguishes ground and air control', () => {
  const project = getSampleProjectData();
  project.scenes[0].controller.groundAcceleration = 400;
  project.scenes[0].controller.airAcceleration = 100;
  project.scenes[0].controller.groundDeceleration = 800;
  const engine = new Engine();
  engine.loadGameData(project);
  const controller = engine.controller;
  controller.isGrounded = true;
  controller.input.right = true;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.equal(controller.horizontalVelocity, 20);
  controller.isGrounded = false;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.equal(controller.horizontalVelocity, 25);
  controller.input.right = false;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.equal(controller.horizontalVelocity, 25);
  controller.isGrounded = true;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.equal(controller.horizontalVelocity, 0);
  engine.destroy();
});

test('one-way platforms block falling from above but allow ascent and drop-through', () => {
  const project = getSampleProjectData();
  project.scenes[0].level.entities.oneWayPlatforms = [
    { id: 'grotto-one-way', x: 120, y: 200, width: 120, height: 8 }
  ];
  const engine = new Engine();
  engine.loadGameData(project);
  const playerSize = engine.gameData.player.size;
  assert.equal(engine.isColliding(140, 180, playerSize, {
    verticalDirection: 1, previousY: 170
  }), true);
  assert.equal(engine.isColliding(140, 210, playerSize, {
    verticalDirection: -1, previousY: 220
  }), false);
  assert.equal(engine.isColliding(140, 180, playerSize, {
    verticalDirection: 1, previousY: 170, dropThrough: true
  }), false);
  engine.destroy();
});

test('conveyors carry grounded players and bounce surfaces launch on landing', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-movement', 'west');

  engine.playerPosition = { x: 320, y: 296 };
  engine.controller.isGrounded = true;
  engine.movePlayer(50);
  assert.ok(Math.abs(engine.playerPosition.x - 324) < 0.01);
  assert.equal(engine.controller.isGrounded, true);

  engine.playerPosition = { x: 190, y: 288 };
  engine.controller.isGrounded = false;
  engine.controller.velocityY = 0;
  engine.movePlayer(16);
  assert.equal(engine.controller.isGrounded, false);
  assert.equal(engine.controller.velocityY, -620);

  const invalid = structuredClone(project.scenes.find((scene) => scene.id === 'gym-movement').level);
  invalid.entities.specialPlatforms[0].speed = 0;
  assert.throws(() => normalizeLevelData(invalid), /speed must be positive for conveyors/);
  engine.destroy();
});

test('slopes resolve uphill movement and provide stable grounded collision', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-movement', 'start');
  const slope = engine.gameData.entities.slopes[0];
  assert.equal(engine.isColliding(slope.x + 8, slope.y - 24, 24), false);
  assert.equal(engine.isColliding(slope.x + 8, slope.y + 20, 24), true);

  const controller = engine.controller;
  const player = engine.gameData.player;
  engine.playerPosition = { x: 520, y: 296 };
  controller.isGrounded = true;
  controller.horizontalVelocity = player.speed;
  controller.input.right = true;
  controller.update(engine.playerPosition, player, engine.gameData.viewport, 50,
    (x, y, size, options) => engine.isColliding(x, y, size, options));
  assert.ok(engine.playerPosition.x > 520);
  assert.ok(engine.playerPosition.y < 296);
  assert.equal(controller.isGrounded, true);

  const invalid = structuredClone(project.scenes.find((scene) => scene.id === 'gym-movement').level);
  invalid.entities.slopes[0].direction = 'flat';
  assert.throws(() => normalizeLevelData(invalid), /direction must be risingLeft or risingRight/);
  engine.destroy();
});

test('spike hazards damage on contact and honor the shared invulnerability window', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('gym-checkpoint', 'west');
  engine.playerPosition = { x: 264, y: 320 };
  engine.health = 5;
  engine.checkHazards();
  assert.equal(engine.health, 3);
  engine.playerPosition = { x: 264, y: 320 };
  engine.checkHazards();
  assert.equal(engine.health, 3);

  const malformed = getSampleProjectData();
  malformed.scenes.find((scene) => scene.id === 'gym-checkpoint')
    .level.entities.hazards[0].type = 'instant-kill';
  assert.throws(() => normalizeProjectData(malformed), /type must be spikes, laser, or heat/);
  engine.destroy();
});

test('hazards damage enemies with an immunity override and shared damage cooldown', () => {
  const project = getSampleProjectData();
  const checkpointScene = project.scenes.find((scene) => scene.id === 'gym-checkpoint');
  checkpointScene.level.entities.enemies.push(
    { id: 'hazard-vulnerable', x: 260, y: 304, width: 24, height: 24, health: 3, damage: 1 },
    {
      id: 'hazard-immune', x: 288, y: 304, width: 24, height: 24, health: 3, damage: 1,
      hazardImmuneTypes: ['spikes']
    }
  );
  const invalid = structuredClone(checkpointScene.level);
  invalid.entities.enemies.find((enemy) => enemy.id === 'hazard-immune').hazardImmuneTypes = ['acid'];
  assert.throws(() => normalizeLevelData(invalid), /hazardImmuneTypes must contain only spikes, laser, or heat/);

  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-checkpoint', 'west');
  engine.hazards[0].damage = 1;
  const vulnerable = engine.enemies.find((enemy) => enemy.id === 'hazard-vulnerable');
  const immune = engine.enemies.find((enemy) => enemy.id === 'hazard-immune');
  engine.checkHazards();
  assert.equal(vulnerable.health, 2);
  assert.equal(immune.health, 3);
  engine.checkHazards();
  assert.equal(vulnerable.health, 2);
  engine.updateEnemies(0.8);
  engine.checkHazards();
  assert.equal(vulnerable.health, 1);
  engine.destroy();
});

test('moving platforms stay within bounds, carry grounded players, and collide', () => {
  const project = getSampleProjectData();
  project.scenes[0].level.entities.movingPlatforms = [
    { id: 'grotto-lift', x: 100, y: 200, width: 96, height: 8, axis: 'horizontal', min: 100, max: 104, speed: 80 }
  ];
  const engine = new Engine();
  engine.loadGameData(project);
  engine.playerPosition = { x: 110, y: 176 };
  engine.controller.isGrounded = true;
  engine.movePlayer(50);
  const platform = engine.movingPlatforms[0];
  assert.equal(platform.x, 104);
  assert.equal(engine.playerPosition.x, 114);
  assert.equal(engine.isColliding(120, 190, 24), true);

  const invalid = getSampleProjectData();
  invalid.scenes[0].level.entities.movingPlatforms = [
    { id: 'bad-lift', x: 100, y: 200, width: 96, height: 8, axis: 'horizontal', min: 0, max: 700, speed: 80 }
  ];
  assert.throws(() => normalizeProjectData(invalid), /valid min\/max movement bounds/);
  engine.destroy();
});

test('camera follows within larger room bounds and sizes the canvas to its view', () => {
  const project = getSampleProjectData();
  const room = project.scenes.find((scene) => scene.id === 'gym-movement');
  assert.deepEqual(room.level.camera, { width: 320, height: 352 });

  const canvas = { width: 0, height: 0, getContext: () => null };
  const engine = new Engine(canvas);
  engine.loadGameData(project);
  engine.loadScene('gym-movement', 'west');
  assert.equal(canvas.width, 320);
  assert.equal(canvas.height, 352);

  engine.playerPosition = { x: 500, y: 288 };
  assert.deepEqual(engine.getCameraOffset(), { x: 320, y: 0 });
  engine.playerPosition = { x: 0, y: 0 };
  assert.deepEqual(engine.getCameraOffset(), { x: 0, y: 0 });

  const invalid = getSampleProjectData();
  invalid.scenes.find((scene) => scene.id === 'gym-movement').level.camera.width = 900;
  assert.throws(() => normalizeProjectData(invalid), /camera.width must be positive/);
  engine.destroy();
});

test('camera locks hold an encounter view, release outside the area, and validate bounds', () => {
  const project = getSampleProjectData();
  const combatScene = project.scenes.find((scene) => scene.id === 'gym-combat');
  assert.equal(combatScene.level.camera.width, 320);
  assert.equal(combatScene.level.entities.cameraLocks[0].cameraX, 160);
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');

  engine.playerPosition = { x: 300, y: 280 };
  assert.deepEqual(engine.getCameraOffset(), { x: 160, y: 0 });
  engine.playerPosition = { x: 540, y: 280 };
  assert.deepEqual(engine.getCameraOffset(), { x: 320, y: 0 });

  const invalidLock = structuredClone(combatScene.level);
  invalidLock.entities.cameraLocks[0].cameraX = 321;
  assert.throws(() => normalizeLevelData(invalidLock), /cameraX must place the camera inside the viewport/);
  engine.destroy();
});

test('water and low-gravity zones apply movement modifiers and clear on exit', () => {
  const project = getSampleProjectData();
  const waterRoom = project.scenes.find((scene) => scene.id === 'gym-double-jump');
  const lowGravityRoom = project.scenes.find((scene) => scene.id === 'gym-movement');
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene(waterRoom.id, 'west');
  engine.playerPosition = { x: 350, y: 240 };
  engine.updateEnvironment();
  assert.equal(engine.controller.gravity, engine.controller.baseGravity * 0.45);
  assert.equal(engine.environmentMovementMultiplier, 0.7);

  engine.playerPosition = { x: 48, y: 288 };
  engine.updateEnvironment();
  assert.equal(engine.controller.gravity, engine.controller.baseGravity);
  assert.equal(engine.environmentMovementMultiplier, 1);

  engine.loadScene(lowGravityRoom.id, 'west');
  engine.playerPosition = { x: 520, y: 160 };
  engine.updateEnvironment();
  assert.equal(engine.controller.gravity, engine.controller.baseGravity * 0.4);
  engine.destroy();
});

test('grapple attaches to the nearest visible point and releases safely', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('gym-combat', 'west');
  engine.playerPosition = { x: 200, y: 180 };
  engine.controller.handleKey({ key: 'g', target: null, preventDefault() {} }, true);
  assert.equal(engine.updateGrappleTarget(), true);
  assert.deepEqual(engine.controller.grappleTarget, { x: 328, y: 120 });
  const before = { ...engine.playerPosition };
  engine.controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50,
    (x, y, size) => engine.isColliding(x, y, size));
  assert.ok(engine.playerPosition.y < before.y);

  engine.gameData.obstacles.push({ x: 248, y: 140, width: 24, height: 24 });
  assert.equal(engine.updateGrappleTarget(), false);
  assert.equal(engine.controller.grappleTarget, null);
  engine.controller.grappleHeld = false;
  engine.destroy();
});

test('collectible keys set persistent world flags and unlock keyed doors', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-combat', 'west');
  const door = engine.doors.find((item) => item.id === 'gym-combat-east-door');
  engine.playerPosition = { x: door.x - 42, y: door.y + 32 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.match(engine.statusMessage, /Find key:gym-combat/);
  assert.equal(door.open, false);

  engine.playerPosition = { x: 520, y: 288 };
  engine.collectCollectibles();
  const keyFlag = 'key:gym-combat:gym-combat-foundry-key';
  assert.equal(engine.runtimeSaveData.worldFlags[keyFlag], true);
  assert.equal(engine.collectibles.length, 0);
  engine.playerPosition = { x: door.x - 42, y: door.y + 32 };
  engine.fireProjectile();
  engine.updateProjectiles(0.1);
  assert.equal(door.open, true);

  const save = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.collectibles.length, 0);
  assert.equal(restored.runtimeSaveData.worldFlags[keyFlag], true);
  engine.destroy();
  restored.destroy();
});

test('dash is ability-gated, bounded by walls, and respects cooldown', () => {
  const project = getSampleProjectData();
  project.scenes[0].controller.dashSpeed = 460;
  project.scenes[0].controller.dashDuration = 100;
  project.scenes[0].controller.dashCooldown = 400;
  const engine = new Engine();
  engine.loadGameData(project);
  const controller = engine.controller;
  controller.dashQueued = true;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.equal(controller.dashRemaining, 0);
  controller.setDashEnabled(true);
  controller.dashQueued = true;
  const before = engine.playerPosition.x;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, () => false);
  assert.ok(engine.playerPosition.x > before + 15);
  assert.ok(controller.dashCooldownRemaining > 0);
  const afterDash = engine.playerPosition.x;
  controller.dashQueued = true;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 16, () => false);
  assert.ok(engine.playerPosition.x - afterDash < 10);
  engine.destroy();
});

test('wall slide caps downward speed and wall jump pushes away from the contacted wall', () => {
  const project = getSampleProjectData();
  project.scenes[0].controller.maxFallSpeedWhileSliding = 40;
  const engine = new Engine();
  engine.loadGameData(project);
  const controller = engine.controller;
  const wallCollision = (x, y, size) => x + size > 100;
  engine.playerPosition = { x: 70, y: 120 };
  controller.input.right = true;
  controller.velocityY = 500;
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 50, wallCollision);
  assert.equal(controller.wallDirection, 1);
  assert.equal(controller.velocityY, 40);

  controller.queueJump();
  controller.update(engine.playerPosition, engine.gameData.player, engine.gameData.viewport, 16, wallCollision);
  assert.ok(controller.velocityY < 0);
  assert.ok(controller.horizontalVelocity < 0);
  engine.destroy();
});

test('ledge grab holds at a reachable wall and climbs onto clear supporting ground', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const controller = engine.controller;
  controller.setLedgeGrabEnabled(true);
  controller.input.right = true;
  controller.velocityY = 200;
  controller.horizontalVelocity = 220;
  const position = { x: 76, y: 100 };
  const wallCollision = (x, y, size) => x < 140 && x + size > 100 && y < 220 && y + size > 120;

  controller.update(position, engine.gameData.player, engine.gameData.viewport, 50, wallCollision);
  assert.equal(controller.ledgeGrabbed, true);
  assert.equal(controller.velocityY, 0);
  const target = controller.ledgeClimbTarget;
  assert.equal(wallCollision(target.x, target.y, engine.gameData.player.size), false);

  controller.input.right = false;
  controller.input.aimUp = true;
  controller.update(position, engine.gameData.player, engine.gameData.viewport, 16, wallCollision);
  assert.deepEqual(position, target);
  assert.equal(controller.ledgeGrabbed, false);
  assert.equal(controller.isGrounded, true);
  assert.equal(wallCollision(position.x, position.y, engine.gameData.player.size), false);
  engine.destroy();
});

test('ledge grab rejects unreachable ledges blocked by overhead geometry', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  const controller = engine.controller;
  controller.setLedgeGrabEnabled(true);
  controller.input.right = true;
  controller.velocityY = 200;
  controller.horizontalVelocity = 220;
  const position = { x: 76, y: 100 };
  const collision = (x, y, size) => {
    const overlaps = (rect) => x < rect.x + rect.width && x + size > rect.x
      && y < rect.y + rect.height && y + size > rect.y;
    return overlaps({ x: 100, y: 120, width: 40, height: 100 })
      || overlaps({ x: 100, y: 70, width: 40, height: 50 });
  };

  controller.update(position, engine.gameData.player, engine.gameData.viewport, 50, collision);
  assert.equal(controller.ledgeGrabbed, false);
  assert.ok(position.y > 100);
  engine.destroy();
});

test('upgrade stations require interaction and persist ability and tutorial completion', () => {
  const project = getSampleProjectData();
  const engine = new Engine();
  engine.loadGameData(project);
  engine.loadScene('gym-ledge-climb', 'start');
  engine.playerPosition = { x: 64, y: 288 };
  assert.equal(engine.controller.ledgeGrabEnabled, false);
  assert.equal(engine.runtimeSaveData.worldFlags['tutorial:gym-ledge:controls'], undefined);
  engine.controller.interactQueued = true;
  assert.equal(engine.activateSaveStation(), true);
  assert.equal(engine.controller.ledgeGrabEnabled, true);
  assert.equal(engine.runtimeSaveData.worldFlags['tutorial:gym-ledge:controls'], true);
  assert.match(engine.statusMessage, /Ledge Grab acquired/);

  const save = engine.createSaveData();
  const restored = new Engine();
  restored.loadGameData(project);
  restored.loadSaveData(save);
  assert.equal(restored.runtimeSaveData.abilities.ledgeGrab, true);
  assert.equal(restored.controller.ledgeGrabEnabled, true);
  assert.equal(restored.runtimeSaveData.worldFlags['tutorial:gym-ledge:controls'], true);

  const gatedProject = getSampleProjectData();
  const gatedStation = gatedProject.scenes.find((scene) => scene.id === 'gym-ledge-climb')
    .level.entities.upgradeStations[0];
  gatedStation.requiresFlag = 'foundry:access';
  const gatedEngine = new Engine();
  gatedEngine.loadGameData(gatedProject);
  gatedEngine.loadScene('gym-ledge-climb', 'start');
  gatedEngine.playerPosition = { x: 64, y: 288 };
  gatedEngine.controller.interactQueued = true;
  assert.equal(gatedEngine.activateSaveStation(), false);
  assert.equal(gatedEngine.controller.ledgeGrabEnabled, false);
  assert.match(gatedEngine.statusMessage, /Find foundry:access/);
  gatedEngine.runtimeSaveData.worldFlags['foundry:access'] = true;
  gatedEngine.controller.interactQueued = true;
  assert.equal(gatedEngine.activateSaveStation(), true);
  engine.destroy();
  restored.destroy();
  gatedEngine.destroy();
});

test('checkpoint and coyote-time data reject invalid references and settings', () => {
  const project = getSampleProjectData();
  const invalidCheckpoint = createRuntimeSaveData(project);
  invalidCheckpoint.checkpoint.checkpointId = 'missing-checkpoint';
  assert.throws(() => normalizeRuntimeSaveData(invalidCheckpoint, project), /unknown checkpoint/);
  assert.throws(() => normalizeRuntimeSaveData({ ...invalidCheckpoint, checkpoint: 'bad' }, project), /must be an object/);

  const legacySave = createRuntimeSaveData(project);
  delete legacySave.checkpoint;
  delete legacySave.visitedScenes;
  delete legacySave.saveVersion;
  const migratedSave = normalizeRuntimeSaveData(legacySave, project);
  assert.equal(legacySave.saveVersion, undefined);
  assert.equal(migratedSave.saveVersion, 1);
  assert.equal(migratedSave.checkpoint.checkpointId, null);
  assert.deepEqual(migratedSave.visitedScenes, ['grotto']);

  const invalidCoyoteTime = getSampleProjectData();
  invalidCoyoteTime.scenes[0].controller.coyoteTime = 0;
  assert.throws(() => normalizeProjectData(invalidCoyoteTime), /coyoteTime must be a positive number/);
});

test('restarting a platformer resets vertical movement state', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('grotto', 'start');
  engine.controller.velocityY = 360;
  engine.controller.isGrounded = true;
  engine.resetRuntimeState();
  assert.equal(engine.controller.velocityY, 0);
  assert.equal(engine.controller.isGrounded, false);
  engine.destroy();
});

test('pausing clears held platformer input without resetting velocity', () => {
  const previousRequest = globalThis.requestAnimationFrame;
  const previousCancel = globalThis.cancelAnimationFrame;
  let scheduledFrames = 0;
  globalThis.requestAnimationFrame = () => {
    scheduledFrames += 1;
    return scheduledFrames;
  };
  globalThis.cancelAnimationFrame = () => {};
  const engine = new Engine();
  try {
    engine.loadGameData(getSampleProjectData());
    engine.loadScene('grotto', 'start');
    engine.isRunning = true;
    engine.state = 'running';
    engine.controller.velocityY = 180;
    engine.controller.input.right = true;
    assert.equal(engine.togglePause(), 'paused');
    assert.equal(engine.state, 'paused');
    assert.equal(engine.controller.velocityY, 180);
    assert.equal(engine.controller.input.right, false);
    assert.equal(engine.togglePause(), 'running');
    engine._runLoop();
    assert.equal(scheduledFrames, 1);
  } finally {
    engine.destroy();
    if (previousRequest === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRequest;
    if (previousCancel === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = previousCancel;
  }
});

test('settings menu pauses active gameplay and resumes only when it opened from running state', () => {
  const previousRequest = globalThis.requestAnimationFrame;
  const previousCancel = globalThis.cancelAnimationFrame;
  let scheduledFrames = 0;
  globalThis.requestAnimationFrame = () => {
    scheduledFrames += 1;
    return scheduledFrames;
  };
  globalThis.cancelAnimationFrame = () => {};
  const engine = new Engine();
  try {
    engine.loadGameData(getSampleProjectData());
    engine.loadScene('grotto', 'start');
    engine.isRunning = true;
    engine.state = 'running';
    engine.controller.input.right = true;
    assert.equal(engine.openSettingsMenu(), true);
    assert.equal(engine.settingsMenuVisible, true);
    assert.equal(engine.state, 'paused');
    assert.equal(engine.controller.input.right, false);
    assert.equal(engine.closeSettingsMenu(), true);
    assert.equal(engine.settingsMenuVisible, false);
    assert.equal(engine.state, 'running');
    assert.equal(scheduledFrames, 1);

    engine.stop();
    assert.equal(engine.state, 'ready');
    assert.equal(engine.openSettingsMenu(), true);
    assert.equal(engine.state, 'ready');
    assert.equal(engine.settingsMenuVisible, true);
    assert.equal(engine.closeSettingsMenu(), true);
    assert.equal(engine.state, 'ready');
    assert.equal(engine.getHudSnapshot().settingsMenuVisible, false);
    assert.equal(engine.closeSettingsMenu(), false);
  } finally {
    engine.destroy();
    if (previousRequest === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRequest;
    if (previousCancel === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = previousCancel;
  }
});

test('project validation rejects unsupported scene controller types', () => {
  const project = getSampleProjectData();
  project.scenes[1].controller.type = 'unknown';
  assert.throws(() => normalizeProjectData(project), /controller.type must be topDown or platformer/);
});

test('editor project sync preserves other scenes and project naming', () => {
  const firstLevel = getSampleGameData();
  const secondLevel = getSampleGameData();
  const project = normalizeProjectData({
    projectVersion: 1,
    id: 'editor-project',
    name: 'My World',
    startSceneId: 'village',
    scenes: [
      { id: 'village', name: 'Village', level: firstLevel, entryPoints: [{ id: 'start', x: 64, y: 64 }] },
      { id: 'cave', name: 'Cave', level: secondLevel, entryPoints: [{ id: 'entrance', x: 96, y: 96 }] }
    ]
  });
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = 'village';
  editor.currentEntryPointId = 'start';
  editor.currentLevel = normalizeLevelData(firstLevel);
  editor.currentLevel.player.x = 112;

  const exported = editor.getProjectData();
  assert.equal(exported.name, 'My World');
  assert.deepEqual(exported.scenes.map((scene) => scene.name), ['Village', 'Cave']);
  assert.equal(exported.scenes[0].level.player.x, 112);
  assert.equal(exported.scenes[0].entryPoints[0].x, 112);
  assert.equal(exported.scenes[1].level.player.x, secondLevel.player.x);
});

test('editor can create, duplicate, rename, and delete scenes with stable IDs', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const level = normalizeLevelData(project.scenes[0].level);
  const makeElement = (value = '') => ({
    value,
    hidden: false,
    textContent: '',
    dataset: {},
    disabled: false,
    options: [],
    setAttribute() {},
    addEventListener() {},
    replaceChildren() { this.options = []; },
    append(option) { this.options.push(option); }
  });
  const elements = new Map([
    ['scene-selector', makeElement()],
    ['start-scene-selector', makeElement()],
    ['scene-name-input', makeElement('Cove')],
    ['transition-scene-selector', makeElement()],
    ['transition-entry-selector', makeElement()],
    ['transition-list', makeElement()],
    ['scene-status', makeElement()]
  ]);
  const previousDocument = globalThis.document;
  const previousStorage = window.localStorage;
  const previousConfirm = window.confirm;
  globalThis.document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: () => makeElement(),
    querySelectorAll: () => []
  };
  window.localStorage = { setItem() {} };
  window.confirm = () => true;

  try {
    const editor = Object.create(Editor.prototype);
    editor.currentProject = project;
    editor.currentSceneId = 'grotto';
    editor.currentEntryPointId = 'start';
    editor.currentLevel = level;
    editor.currentLevel.tiles = { size: 24, width: 30, height: 18 };
    editor.currentLevel.viewport = { width: 720, height: 432 };
    editor.currentLevel.goal.width = 24;
    editor.currentLevel.goal.height = 24;
    editor.canvas = null;
    editor.context = null;
    editor.jsonOutput = null;
    editor.statusEl = elements.get('scene-status');
    editor.selectedObject = null;
    editor.history = [];
    editor.historyIndex = -1;
    editor.buildLevelFromForm = () => normalizeLevelData(level);

    editor.deleteScene();
    assert.equal(editor.currentProject.scenes.some((scene) => scene.id === 'grotto'), true);

    editor.createScene();
    const createdSceneId = editor.currentSceneId;
    assert.equal(editor.getCurrentScene().name, 'Cove');
    editor.duplicateScene();
    const duplicateId = editor.currentSceneId;
    assert.notEqual(duplicateId, createdSceneId);
    assert.equal(editor.getCurrentScene().name, 'Cove Copy');

    elements.get('scene-name-input').value = 'Hidden Cove';
    editor.renameScene();
    assert.equal(editor.getCurrentScene().name, 'Hidden Cove');
    editor.setStartScene(duplicateId);
    assert.equal(editor.currentProject.startSceneId, duplicateId);
    editor.switchScene(createdSceneId);
    editor.deleteScene();
    assert.equal(editor.currentProject.scenes.some((scene) => scene.id === createdSceneId), false);
    assert.equal(editor.currentSceneId, duplicateId);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousStorage === undefined) delete window.localStorage;
    else window.localStorage = previousStorage;
    if (previousConfirm === undefined) delete window.confirm;
    else window.confirm = previousConfirm;
  }
});

test('editor can add and update a bounded entry point', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const level = normalizeLevelData(project.scenes[0].level);
  const makeElement = (value = '') => ({
    value,
    hidden: false,
    textContent: '',
    dataset: {},
    disabled: false,
    options: [],
    setAttribute() {},
    addEventListener() {},
    replaceChildren() { this.options = []; },
    append(option) { this.options.push(option); }
  });
  const elements = new Map([
    ['scene-selector', makeElement()],
    ['start-scene-selector', makeElement()],
    ['scene-name-input', makeElement()],
    ['entry-point-selector', makeElement()],
    ['entry-point-name', makeElement()],
    ['entry-point-x', makeElement('128')],
    ['entry-point-y', makeElement('96')],
    ['entry-point-direction', makeElement('left')],
    ['transition-scene-selector', makeElement()],
    ['transition-entry-selector', makeElement()],
    ['transition-list', makeElement()],
    ['scene-status', makeElement()]
  ]);
  const previousDocument = globalThis.document;
  const previousStorage = window.localStorage;
  globalThis.document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: () => makeElement(),
    querySelectorAll: () => []
  };
  window.localStorage = { setItem() {} };
  try {
    const editor = Object.create(Editor.prototype);
    editor.currentProject = project;
    editor.currentSceneId = 'grotto';
    editor.currentEntryPointId = 'start';
    editor.currentLevel = level;
    editor.canvas = null;
    editor.context = null;
    editor.jsonOutput = null;
    editor.statusEl = elements.get('scene-status');
    editor.selectedObject = null;
    editor.history = [];
    editor.historyIndex = -1;

    editor.addEntryPoint();
    elements.get('entry-point-name').value = 'North Gate';
    elements.get('entry-point-x').value = '200';
    elements.get('entry-point-y').value = '200';
    elements.get('entry-point-direction').value = 'left';
    editor.applyEntryPoint();
    const entryPoint = editor.getCurrentScene().entryPoints.find((item) => item.id === editor.currentEntryPointId);
    assert.equal(entryPoint.name, 'North Gate');
    assert.equal(entryPoint.x, 200);
    assert.equal(entryPoint.y, 200);
    assert.equal(entryPoint.direction, 'left');

    elements.get('entry-point-x').value = '204';
    elements.get('entry-point-y').value = '200';
    editor.currentLevel.obstacles = [{ x: 192, y: 200, width: 24, height: 24 }];
    editor.applyEntryPoint();
    assert.equal(entryPoint.x, 200);

    elements.get('entry-point-x').value = '9000';
    editor.applyEntryPoint();
    assert.equal(entryPoint.x, 200);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousStorage === undefined) delete window.localStorage;
    else window.localStorage = previousStorage;
  }
});

test('editor scene switching saves the current scene and loads the selected entry point', () => {
  const firstLevel = getSampleGameData();
  const secondLevel = getSampleGameData();
  const project = normalizeProjectData({
    projectVersion: 1,
    id: 'editor-scene-test',
    name: 'Scene Test',
    startSceneId: 'village',
    scenes: [
      { id: 'village', name: 'Village', level: firstLevel, entryPoints: [{ id: 'start', x: 64, y: 64 }] },
      { id: 'cave', name: 'Cave', level: secondLevel, entryPoints: [{ id: 'entrance', x: 96, y: 96 }] }
    ]
  });
  const makeElement = () => ({
    value: '',
    hidden: false,
    textContent: '',
    dataset: {},
    disabled: false,
    replaceChildren() { this.options = []; },
    append(option) { this.options.push(option); }
  });
  const elements = new Map([
    ['scene-selector', makeElement()],
    ['property-form', makeElement()],
    ['selected-object-name', makeElement()],
    ['undo-button', makeElement()],
    ['redo-button', makeElement()]
  ]);
  const previousDocument = globalThis.document;
  const previousStorage = window.localStorage;
  globalThis.document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: () => makeElement(),
    querySelectorAll: () => []
  };
  window.localStorage = { setItem() {} };

  try {
    const editor = Object.create(Editor.prototype);
    editor.currentProject = project;
    editor.currentSceneId = 'village';
    editor.currentEntryPointId = 'start';
    editor.currentLevel = normalizeLevelData(firstLevel);
    editor.canvas = null;
    editor.context = null;
    editor.jsonOutput = null;
    editor.statusEl = makeElement();
    editor.selectedObject = null;
    editor.history = [];
    editor.historyIndex = -1;

    editor.switchScene('cave');

    assert.equal(editor.currentSceneId, 'cave');
    assert.equal(editor.currentEntryPointId, 'entrance');
    assert.deepEqual(editor.currentLevel.player, { ...secondLevel.player, x: 96, y: 96 });
    assert.equal(editor.currentProject.scenes[0].level.player.x, firstLevel.player.x);
    assert.equal(elements.get('scene-selector').value, 'cave');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousStorage === undefined) delete window.localStorage;
    else window.localStorage = previousStorage;
  }
});

test('property edits are validated, immutable, and reject collisions', () => {
  const level = normalizeLevelData(getSampleGameData());
  const updated = applyObjectProperties(level, { type: 'player' }, {
    x: 80,
    y: 80,
    size: 24,
    speed: 260,
    color: '#0f766e'
  });
  assert.equal(level.player.x, 64);
  assert.equal(updated.player.x, 80);
  assert.equal(updated.player.speed, 260);
  assert.throws(() => applyObjectProperties(level, { type: 'player' }, {
    x: 710,
    y: 80,
    size: 24,
    speed: 260,
    color: '#0f766e'
  }), /inside the viewport/);
  assert.throws(() => applyObjectProperties(level, { type: 'player' }, {
    x: 144,
    y: 80,
    size: 24,
    speed: 260,
    color: '#0f766e'
  }), /cannot overlap a wall/);
});

test('interactable property edits parse actions and hints JSON arrays', () => {
  const level = normalizeLevelData(getSampleGameData());
  if (!level.entities.interactables.length) {
    level.entities.interactables.push({
      id: 'editor-test-terminal',
      x: 160,
      y: 96,
      width: 24,
      height: 24,
      color: '#34d399',
      type: 'terminal',
      name: 'Editor Test Terminal',
      message: 'Initial message.',
      interactionRange: 72
    });
  }
  const firstInteractable = level.entities.interactables[0];
  const updated = applyObjectProperties(level, { type: 'interactable', index: 0 }, {
    x: firstInteractable.x,
    y: firstInteractable.y,
    width: firstInteractable.width,
    height: firstInteractable.height,
    color: firstInteractable.color,
    name: firstInteractable.name,
    type: firstInteractable.type,
    message: firstInteractable.message,
    interactionRange: firstInteractable.interactionRange,
    actionsJson: '[{"type":"setObjective","objectiveId":"explore:find-lab"}]',
    hintsJson: '[{"message":"Use the scan visor first."}]'
  });

  assert.equal(updated.entities.interactables[0].actions[0].objectiveId, 'explore:find-lab');
  assert.equal(updated.entities.interactables[0].hints[0].message, 'Use the scan visor first.');
  assert.throws(() => applyObjectProperties(level, { type: 'interactable', index: 0 }, {
    x: firstInteractable.x,
    y: firstInteractable.y,
    width: firstInteractable.width,
    height: firstInteractable.height,
    color: firstInteractable.color,
    name: firstInteractable.name,
    type: firstInteractable.type,
    message: firstInteractable.message,
    interactionRange: firstInteractable.interactionRange,
    actionsJson: '{'
  }), /Actions must be valid JSON/);
  assert.throws(() => applyObjectProperties(level, { type: 'interactable', index: 0 }, {
    x: firstInteractable.x,
    y: firstInteractable.y,
    width: firstInteractable.width,
    height: firstInteractable.height,
    color: firstInteractable.color,
    name: firstInteractable.name,
    type: firstInteractable.type,
    message: firstInteractable.message,
    interactionRange: firstInteractable.interactionRange,
    hintsJson: '{"message":"not an array"}'
  }), /Hints must be a JSON array/);
});

test('wall property edits must align to the tile grid and avoid overlap', () => {
  const level = normalizeLevelData(getSampleGameData());
  level.tiles = { size: 24, width: 30, height: 18 };
  level.obstacles = [{ x: 24, y: 24, width: 24, height: 24, color: '#475569' }];
  const updated = applyObjectProperties(level, { type: 'wall', index: 0 }, {
    x: 48,
    y: 24,
    width: 24,
    height: 24,
    color: '#334155'
  });
  assert.equal(updated.obstacles[0].x, 48);
  assert.throws(() => applyObjectProperties(level, { type: 'wall', index: 0 }, {
    x: 49,
    y: 24,
    width: 24,
    height: 24,
    color: '#334155'
  }), /align to the 24px tile grid/);
  assert.throws(() => applyObjectProperties(level, { type: 'wall', index: 0 }, {
    x: 72,
    y: 72,
    width: 24,
    height: 24,
    color: '#334155'
  }), /overlap the player or goal/);
});

test('project rejects duplicate scene IDs and missing start scenes', () => {
  const level = getSampleGameData();
  const project = {
    projectVersion: 1,
    id: 'bad-project',
    name: 'Bad Project',
    startSceneId: 'missing',
    scenes: [
      { id: 'room', name: 'Room A', level },
      { id: 'room', name: 'Room B', level }
    ]
  };
  const errors = validateProjectData(project);
  assert.ok(errors.some((error) => error.includes('must be unique')));
  assert.ok(errors.some((error) => error.includes('startSceneId')));
  assert.throws(() => normalizeProjectData(project), /must be unique/);
});

test('project rejects missing scene IDs and duplicate entry-point IDs', () => {
  const level = getSampleGameData();
  const missingSceneId = {
    projectVersion: 1,
    id: 'missing-scene-id',
    name: 'Invalid Project',
    startSceneId: 'room',
    scenes: [{ name: 'Room', level }]
  };
  assert.throws(() => normalizeProjectData(missingSceneId), /scenes\[0\]\.id must be a non-empty string/);

  const duplicateEntryPointIds = {
    projectVersion: 1,
    id: 'duplicate-entry-points',
    name: 'Invalid Project',
    startSceneId: 'room',
    scenes: [{
      id: 'room',
      name: 'Room',
      level,
      entryPoints: [{ id: 'start', x: 64, y: 64 }, { id: 'start', x: 96, y: 96 }]
    }]
  };
  assert.throws(() => normalizeProjectData(duplicateEntryPointIds), /must be unique within its scene/);
});

test('runtime save data references a valid project scene and entry point', () => {
  const project = normalizeProjectData(getSampleGameData());
  const save = createRuntimeSaveData(project);
  assert.equal(save.projectId, project.id);
  assert.equal(save.currentSceneId, project.startSceneId);
  assert.deepEqual(normalizeRuntimeSaveData(save, project), save);
  assert.throws(() => normalizeRuntimeSaveData({ ...save, projectId: 'other' }, project), /different project/);
  assert.throws(() => normalizeRuntimeSaveData({ ...save, saveVersion: 2 }, project), /Unsupported save schema version: 2/);
  assert.throws(() => normalizeRuntimeSaveData({ ...save, saveVersion: 'invalid' }, project), /Unsupported save schema version: invalid/);
});

test('invalid bounds and unsupported schema versions are rejected', () => {
  assert.throws(() => normalizeLevelData({ schemaVersion: 2 }), /Unsupported level schema version/);
  const invalid = getSampleGameData();
  invalid.player.x = invalid.viewport.width;
  assert.throws(() => normalizeLevelData(invalid), /player must be inside the viewport/);
});

test('an invalid scene does not replace the currently loaded scene', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleGameData());
  const loadedScene = engine.gameData;
  assert.throws(() => engine.loadGameData({ viewport: { width: -1, height: 10 } }));
  assert.equal(engine.gameData, loadedScene);
  engine.destroy();
});

test('player can slide along a wall during diagonal movement', () => {
  const engine = new Engine();
  const level = getSampleGameData();
  level.viewport = { width: 100, height: 100 };
  level.player = { x: 40, y: 30, size: 10, speed: 100, color: '#2563eb' };
  level.goal = { x: 80, y: 80, width: 10, height: 10, color: '#f59e0b' };
  level.obstacles = [{ x: 55, y: 20, width: 10, height: 60 }];
  engine.loadGameData(level);
  engine.state = 'running';
  engine.controller.getDirection = () => ({ x: Math.SQRT1_2, y: Math.SQRT1_2 });
  engine.movePlayer(100);
  assert.equal(engine.playerPosition.x, 40);
  assert.ok(engine.playerPosition.y > 30);
  engine.destroy();
});

test('reaching the goal completes and stops the runtime', () => {
  const engine = new Engine();
  const level = getSampleGameData();
  level.player.x = 64;
  level.player.y = 64;
  level.goal = { x: 64, y: 64, width: 36, height: 36, color: '#f59e0b' };
  engine.loadGameData(level);
  engine.state = 'running';
  engine.isRunning = true;
  engine.update(16);
  assert.equal(engine.state, 'complete');
  assert.equal(engine.isRunning, false);
  engine.destroy();
});