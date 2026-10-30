import test from 'node:test';
import assert from 'node:assert/strict';
import Editor, { applyObjectProperties, buildRoomGraph, layoutRoomGraph } from '../editor/editor.js';
import { getSampleGameData, getSampleProjectData } from '../shared/sampleGameData.js';
import { normalizeLevelData, validateLevelData } from '../shared/levelSchema.js';
import {
  createRuntimeSaveData,
  normalizeProjectData,
  normalizeRuntimeSaveData,
  validateProjectData
} from '../shared/projectSchema.js';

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
  const tools = ['select', 'wall', 'erase', 'player', 'enemy', 'pickup', 'upgrade', 'switch', 'door'].map((tool) => ({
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

  assert.equal(graph.rooms.length, 6);
  assert.equal(graph.rooms.find((room) => room.id === 'grotto').isCurrent, true);
  assert.equal(graph.rooms.find((room) => room.id === 'grotto').isStart, true);
  assert.ok(graph.edges.some((edge) => edge.source === 'grotto'
    && edge.target === 'foundry' && edge.type === 'door' && edge.label.includes('Western bulkhead')));
  assert.ok(graph.edges.some((edge) => edge.source === 'foundry'
    && edge.target === 'grotto' && edge.type === 'door'));
  assert.ok(graph.edges.some((edge) => edge.source === 'grotto'
    && edge.target === 'foundry' && edge.type === 'transition' && edge.label.includes('Western bulkhead')));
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
    ['switch', { x: 11, y: 6 }]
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
});

test('editor renders every supported entity collection on the room canvas', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const scene = project.scenes[0];
  const level = normalizeLevelData(scene.level);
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

  for (const label of ['EXIT', scene.entryPoints[0].name, '+', 'UP', 'EN', 'SW', 'LOCK']) {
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
  assert.equal(project.scenes.length, 6);
  assert.equal(project.scenes[0].controller.type, 'platformer');
  assert.equal(project.scenes[1].controller.type, 'platformer');
  assert.ok(project.scenes[0].level.entities.enemies.length > 0);
  assert.ok(project.scenes[0].level.entities.pickups.length > 0);
  assert.ok(project.scenes[0].level.entities.doors.length > 0);
  assert.deepEqual(project.scenes.slice(2).map((scene) => scene.id), [
    'gym-movement', 'gym-double-jump', 'gym-combat', 'gym-checkpoint'
  ]);
  assert.ok(project.scenes.slice(2).every((scene) => scene.level.entities.checkpoints.length > 0));
  assert.equal(project.scenes.find((scene) => scene.id === 'gym-double-jump')
    .level.entities.doors.find((door) => door.id === 'gym-double-jump-east-door').requiresAbility, 'doubleJump');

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

test('room map reveals only visited rooms and tracks connections', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  assert.deepEqual(engine.getRoomMap().rooms.map((room) => room.id), ['grotto']);
  assert.equal(engine.toggleMap(), true);
  assert.equal(engine.mapVisible, true);

  engine.loadScene('gym-movement', 'start');
  const map = engine.getRoomMap();
  assert.deepEqual(map.rooms.map((room) => room.id), ['grotto', 'gym-movement']);
  assert.ok(map.rooms.find((room) => room.id === 'gym-movement').isCurrent);
  assert.ok(map.connections.some((edge) => edge.source === 'grotto' && edge.target === 'gym-movement'));
  const restored = new Engine();
  restored.loadGameData(getSampleProjectData());
  restored.loadSaveData(engine.createSaveData());
  assert.ok(restored.getRoomMap().rooms.some((room) => room.id === 'gym-movement'));
  engine.destroy();
  restored.destroy();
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
  assert.equal(engine.pickups.length, 0);
  assert.equal(engine.runtimeSaveData.worldFlags['pickup:grotto:grotto-heart'], true);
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

test('enemy behaviors and combat settings are validated', () => {
  const invalidBehavior = getSampleProjectData();
  invalidBehavior.scenes[1].level.entities.enemies[1].behavior = 'teleport';
  assert.throws(() => normalizeProjectData(invalidBehavior), /behavior must be patrol, flyer, or shooter/);

  const invalidRange = getSampleProjectData();
  invalidRange.scenes[1].level.entities.enemies[2].attackRange = 0;
  assert.throws(() => normalizeProjectData(invalidRange), /attackRange must be a positive number/);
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
  assert.equal(engine.projectData.scenes.length, 6);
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

test('checkpoint and coyote-time data reject invalid references and settings', () => {
  const project = getSampleProjectData();
  const invalidCheckpoint = createRuntimeSaveData(project);
  invalidCheckpoint.checkpoint.checkpointId = 'missing-checkpoint';
  assert.throws(() => normalizeRuntimeSaveData(invalidCheckpoint, project), /unknown checkpoint/);
  assert.throws(() => normalizeRuntimeSaveData({ ...invalidCheckpoint, checkpoint: 'bad' }, project), /must be an object/);

  const legacySave = createRuntimeSaveData(project);
  delete legacySave.checkpoint;
  delete legacySave.visitedScenes;
  const migratedSave = normalizeRuntimeSaveData(legacySave, project);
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
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('grotto', 'start');
  engine.isRunning = true;
  engine.state = 'running';
  engine.controller.velocityY = 180;
  engine.controller.input.right = true;
  engine.pause();
  assert.equal(engine.state, 'paused');
  assert.equal(engine.controller.velocityY, 180);
  assert.equal(engine.controller.input.right, false);
  engine.destroy();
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