import test from 'node:test';
import assert from 'node:assert/strict';
import Editor from '../editor/editor.js';
import { getSampleGameData } from '../shared/sampleGameData.js';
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