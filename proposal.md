# Proposal: Continue Expanding the Editor and Engine

## Purpose

This proposal tracks the next foundation work after the initial editor/runtime milestone. The broader target is now documented in [game-roadmap.md](game-roadmap.md): a reusable tilemap platform for both top-down action-adventures and side-scrolling metroidvanias.

## Current Implementation

- `shared/levelSchema.js` provides a shared schema v1 normalizer and validator. Unversioned legacy levels are accepted; unsupported explicit versions, malformed numeric data, and out-of-bounds objects are rejected.
- The editor supports scaled-canvas pointer painting/erasing, player and goal placement, undo/redo, browser draft recovery, JSON file import/download, clipboard copy, and playtesting the current level in the engine.
- The engine loads sample, imported, or editor playtest data; it has ready/running/paused/complete states, restart and pause controls, a keyboard top-down controller, bounded frame deltas, and axis-separated collision movement.
- Five Node regression tests cover schema compatibility/rejection, preserving a running scene on invalid load, wall sliding, and completion behavior.

## Remaining Foundation Work

### 1. Strengthen the Level and Project Model

- Keep scene data and runtime save data separate. Evolve from the current one-level JSON to a project containing stable scene IDs, player entry points, scene transitions, and project metadata.
- Define migration rules for future schema versions and test migration from current editor exports before changing the format.
- Reconcile the unused `shared/gameData.js` `GameData`/`LevelData` model with the canonical scene contract, or remove it once references and compatibility needs are confirmed.
- Add explicit entity IDs and an extensible type/property registry before scenes contain more than the current player, goal, and obstacles.

**Exit criteria:** multiple scenes can be represented and validated without mixing authored data with mutable play state, and current sample/editor JSON still loads.

### 2. Finish the Core Authoring Workflow

- Replace the JSON-only inspector with selection and typed property editing for existing objects; expose their position, dimensions, appearance, and behavior settings.
- Add confirmation/dirty-state feedback for replacing a draft, plus project-level save/recovery rather than a single-level draft.
- Improve editor tests for scaled pointer coordinates, drag strokes, undo/redo branching, import errors, and draft recovery.
- Add keyboard-accessible equivalents for canvas tools and verify layout and controls on narrow screens.
- Keep asset browsing deferred until the project has a tileset/sprite asset contract to inspect and manipulate.

**Exit criteria:** a creator can edit level properties through the UI, recover work safely, and rely on automated tests for core authoring actions.

### 3. Grow Runtime Boundaries Before Adding Mechanics

- Keep controllers replaceable: retain the current top-down keyboard controller and add a separately tuned platformer controller when the first side-scrolling slice begins.
- Separate scene management, simulation, collision, camera, rendering, event dispatch, and persistence into focused runtime components as each is needed.
- Add built-in, validated events/actions for interactions and transitions; do not evaluate arbitrary code from content files.
- Add shared tilemap layers, collision layers, trigger regions, camera bounds, and stable scene transitions before large enemy or puzzle feature sets.
- Expand regression tests around controller movement, event/action execution, scene transitions, and save/load boundaries.

**Exit criteria:** each controller and scene system can evolve without forcing unrelated editor and runtime changes, with integration tests for transitions and persisted state.

## Delivery Strategy

Implement project/scene identity and editor property inspection next, then build two small vertical slices that test the different movement and camera models. Use the detailed feature checklists and phase acceptance criteria in [game-roadmap.md](game-roadmap.md) to guide those slices. Add enemies, switches, inventory, bosses, and richer asset workflows only when a vertical slice requires them, so the shared runtime grows from tested use cases rather than speculative abstractions.
