# Proposal: Continue Expanding the Editor and Engine

## Purpose

This proposal tracks the next foundation work after the initial editor/runtime milestone. The broader target is now documented in [game-roadmap.md](game-roadmap.md): a reusable tilemap platform for both top-down action-adventures and side-scrolling metroidvanias.

## Current Implementation

- `shared/levelSchema.js` provides a shared schema v1 normalizer and validator. Unversioned legacy levels are accepted; unsupported explicit versions, malformed numeric data, and out-of-bounds objects are rejected.
- `shared/projectSchema.js` wraps legacy levels in a project, validates stable scene IDs and entry points, and defines runtime save data separately from authored content.
- The editor supports scaled-canvas pointer painting/erasing, player and goal placement, undo/redo, browser draft recovery, project JSON import/download, clipboard copy, and playtesting the current project in the engine. It preserves imported scenes while editing the configured start scene.
- The engine loads sample, legacy level, or project data, starts at the configured scene, and exposes scene loading by ID and entry point. It also has ready/running/paused/complete states, restart and pause controls, a keyboard top-down controller, bounded frame deltas, and axis-separated collision movement.
- Eleven Node regression tests cover legacy migration, project/scene loading, editor project preservation, save-data references, ID validation, invalid-load preservation, wall sliding, and completion behavior.

## Remaining Foundation Work

### 1. Strengthen the Level and Project Model

- Add persistent runtime save/load behavior. Current runtime save structures are validated but are not yet persisted; future schema migrations need fixtures from current editor exports.
- Add explicit entity IDs and an extensible type/property registry before scenes contain more than the current player, goal, and obstacles.

**Exit criteria:** runtime save data can be persisted and restored independently, and stable entity IDs support edits and references across scenes.

### 2. Finish the Core Authoring Workflow

- Replace the JSON-only inspector with selection and typed property editing for existing objects; expose their position, dimensions, appearance, and behavior settings.
- Add scene selection and navigation so projects with multiple scenes can be authored in the editor, not only preserved and loaded by the engine.
- Add confirmation and dirty-state feedback for replacing or modifying a draft; browser recovery already stores the full project.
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

Project/scene identity and format boundaries are now in place. Add editor property inspection next, then build two small vertical slices that test the different movement and camera models. Use the detailed feature checklists and phase acceptance criteria in [game-roadmap.md](game-roadmap.md) to guide those slices. Add enemies, switches, inventory, bosses, and richer asset workflows only when a vertical slice requires them, so the shared runtime grows from tested use cases rather than speculative abstractions.
