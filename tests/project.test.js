import test from 'node:test';
import assert from 'node:assert/strict';
import Editor, { applyObjectProperties } from '../editor/editor.js';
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

test('sample project defines distinct top-down and platformer scenes', () => {
  const project = normalizeProjectData(getSampleProjectData());
  assert.equal(project.scenes.length, 2);
  assert.equal(project.scenes[0].controller.type, 'topDown');
  assert.equal(project.scenes[1].controller.type, 'platformer');
  assert.ok(project.scenes[1].level.obstacles.some((obstacle) => obstacle.y === 320));

  const engine = new Engine();
  engine.loadGameData(project);
  assert.equal(engine.controllerMode, 'topDown');
  engine.loadScene('platformer', 'start');
  assert.equal(engine.controllerMode, 'platformer');
  engine.destroy();
});

test('goal overlap triggers a validated transition to the linked scene entry point', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.playerPosition = { x: 620, y: 318 };
  engine.movePlayer(0);
  assert.equal(engine.currentSceneId, 'platformer');
  assert.equal(engine.currentEntryPointId, 'start');
  assert.deepEqual(engine.playerPosition, { x: 32, y: 264 });
  assert.equal(engine.runtimeSaveData.sceneStates['top-down'].playerPosition.x, 620);
  engine.destroy();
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
  engine.loadScene('platformer', 'start');
  engine.playerPosition = { x: 160, y: 180 };
  engine.runtimeSaveData.worldFlags.doorOpened = true;
  const saved = engine.saveToStorage(storage);
  assert.deepEqual(saved.playerPosition, { x: 160, y: 180 });
  assert.equal(saved.worldFlags.doorOpened, true);
  assert.ok(saved.sceneStates['top-down']);

  const restoredEngine = new Engine();
  restoredEngine.loadGameData(project);
  const restored = restoredEngine.loadFromStorage(storage);
  assert.equal(restoredEngine.currentSceneId, 'platformer');
  assert.deepEqual(restoredEngine.playerPosition, { x: 160, y: 180 });
  assert.equal(restoredEngine.runtimeSaveData.worldFlags.doorOpened, true);
  engine.destroy();
  restoredEngine.destroy();
});

test('transition validation rejects unknown destination scenes and entry points', () => {
  const unknownScene = getSampleProjectData();
  unknownScene.scenes[0].transitions[0].action.sceneId = 'missing';
  assert.throws(() => normalizeProjectData(unknownScene), /targets a scene that does not exist/);
  const unknownEntry = getSampleProjectData();
  unknownEntry.scenes[0].transitions[0].action.entryPointId = 'missing';
  assert.throws(() => normalizeProjectData(unknownEntry), /targets an entry point that does not exist/);
  const selfTransition = getSampleProjectData();
  selfTransition.scenes[0].transitions[0].action.sceneId = 'top-down';
  assert.throws(() => normalizeProjectData(selfTransition), /cannot transition back into its own scene/);
});

test('sample project round-trips through editor data and engine scene loading', () => {
  const project = normalizeProjectData(getSampleProjectData());
  const platformerScene = project.scenes.find((scene) => scene.id === 'platformer');
  const editor = Object.create(Editor.prototype);
  editor.currentProject = project;
  editor.currentSceneId = platformerScene.id;
  editor.currentEntryPointId = 'start';
  editor.currentLevel = normalizeLevelData(platformerScene.level);
  editor.currentLevel.player.x = 64;

  const exportedProject = editor.getProjectData();
  assert.equal(exportedProject.startSceneId, 'top-down');
  const playtestProject = editor.getPlaytestProjectData();
  assert.equal(playtestProject.startSceneId, 'platformer');
  const engine = new Engine();
  engine.loadGameData(playtestProject);
  assert.equal(engine.currentSceneId, 'platformer');
  assert.equal(engine.controllerMode, 'platformer');
  assert.equal(engine.playerPosition.x, 64);
  assert.equal(engine.projectData.scenes.length, 2);
  engine.destroy();
});

test('platformer controller falls onto platforms and can jump', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('platformer', 'start');
  for (let frame = 0; frame < 20; frame += 1) engine.movePlayer(50);

  const floorY = 320 - engine.gameData.player.size;
  assert.ok(Math.abs(engine.playerPosition.y - floorY) < 0.01);
  assert.equal(engine.controller.isGrounded, true);

  engine.controller.queueJump();
  engine.movePlayer(50);
  assert.ok(engine.playerPosition.y < floorY);
  assert.ok(engine.controller.velocityY < 0);
  engine.destroy();
});

test('restarting a platformer resets vertical movement state', () => {
  const engine = new Engine();
  engine.loadGameData(getSampleProjectData());
  engine.loadScene('platformer', 'start');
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
  engine.loadScene('platformer', 'start');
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
    editor.currentSceneId = 'top-down';
    editor.currentEntryPointId = 'start';
    editor.currentLevel = level;
    editor.currentLevel.tiles = { size: 24, width: 30, height: 18 };
    editor.canvas = null;
    editor.context = null;
    editor.jsonOutput = null;
    editor.statusEl = elements.get('scene-status');
    editor.selectedObject = null;
    editor.history = [];
    editor.historyIndex = -1;
    editor.buildLevelFromForm = () => normalizeLevelData(level);

    editor.deleteScene();
    assert.equal(editor.currentProject.scenes.some((scene) => scene.id === 'top-down'), true);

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
    editor.currentSceneId = 'top-down';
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
    elements.get('entry-point-y').value = '240';
    elements.get('entry-point-direction').value = 'left';
    editor.applyEntryPoint();
    const entryPoint = editor.getCurrentScene().entryPoints.find((item) => item.id === editor.currentEntryPointId);
    assert.equal(entryPoint.name, 'North Gate');
    assert.equal(entryPoint.x, 200);
    assert.equal(entryPoint.y, 240);
    assert.equal(entryPoint.direction, 'left');

    elements.get('entry-point-x').value = '204';
    elements.get('entry-point-y').value = '240';
    editor.currentLevel.obstacles = [{ x: 192, y: 240, width: 24, height: 24 }];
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
    ['object-selector', makeElement()],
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