# Canvas Game Engine + Editor

This project contains a tile-based editor and canvas runtime backed by a shared, versioned level and project format. The editor can create or import a project, edit its configured start scene, autosave a browser draft, export project JSON, and open a playtest in the engine.

## Features

- Paint or erase walls with pointer strokes on a responsive tile grid.
- Place the player and goal, and undo or redo edits with the toolbar or Ctrl/Cmd+Z shortcuts.
- Create, duplicate, rename, delete, and switch scenes; select the project start scene.
- Add, edit, and delete scene entry points; link scene goals to destination entry points.
- Select objects by canvas or keyboard-accessible object list.
- Edit selected player, goal, and wall properties with bounds, collision, and tile-grid validation.
- Try the sample top-down labyrinth and side-scrolling platformer room, each with its own controller.
- Restore the latest editor draft from browser storage; import or download project JSON.
- Playtest the current editor project in a new engine tab.
- Load a sample, legacy level, or project in the engine; start at the configured scene and load scenes by ID.
- Trigger linked scene transitions and save/restore runtime progress, including the current scene and player position.
- Pause, resume, restart, and move with arrow keys or WASD.
- Keep runtime save data separate from authored project and scene data.

## Run

Serve the workspace over local HTTP so ES modules and browser storage work consistently, then open `index.html`. Choose **Open Editor** to author a level or **Open Engine** to play the sample scene.

## Level Format

`shared/projectSchema.js` defines project schema version 1. A project contains a stable `id`, `name`, `startSceneId`, and `scenes`. Each scene has a stable `id`, `name`, a level, and one or more entry points. `shared/levelSchema.js` defines the level schema version 1. Levels contain:

- `meta`: name, description, source, and author.
- `viewport`: canvas width and height in pixels.
- `player`: spawn position, size, speed, and color.
- `goal`: target position, size, and color.
- `obstacles`: blocking rectangles.
- `palette`: background, border, text, and wall colors.
- `tiles`: editor grid size and dimensions; optional for older engine-only levels.

Unversioned legacy level JSON is migrated into a one-scene project. Entry points define scene spawn positions. Projects can define overlap triggers with a built-in `changeScene` action; the editor currently authors these by linking a scene goal to a destination scene and entry point. Runtime saves are versioned and separate from project JSON; they retain current position, world flags, and per-scene state. Unsupported schema versions, duplicate IDs, invalid dimensions, out-of-bounds objects, and missing transition destinations are rejected. Top-down scenes use arrows/WASD; the platformer prototype uses left/right or A/D and jumps with Up/W/Space. The sample project is defined in [shared/sampleGameData.js](shared/sampleGameData.js).

## Checks

Run the regression suite with:

```sh
node --test tests/project.test.js
```

## Project Plans

- [Next implementation tasks](TODO_NEXT.md): current status and the immediate work queue.
- [Long-term game roadmap](game-roadmap.md): shared systems and feature tracks for top-down adventures and side-scrolling metroidvanias.

The engine currently has separate top-down and platformer movement controllers. Creating scenes in the editor, gameplay-triggered transitions, persistent saves, combat, enemies, switches, inventory, and other genre systems remain planned; see [TODO_NEXT.md](TODO_NEXT.md) and [game-roadmap.md](game-roadmap.md).
