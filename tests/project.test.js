import test from 'node:test';
import assert from 'node:assert/strict';
import { getSampleGameData } from '../shared/sampleGameData.js';
import { normalizeLevelData, validateLevelData } from '../shared/levelSchema.js';

globalThis.window = new EventTarget();
globalThis.HTMLElement = class HTMLElement {};

const { default: Engine } = await import('../engine/engine.js');

test('legacy sample data validates and normalizes to schema version 1', () => {
  const sample = getSampleGameData();
  assert.deepEqual(validateLevelData(sample), []);
  assert.equal(normalizeLevelData(sample).schemaVersion, 1);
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