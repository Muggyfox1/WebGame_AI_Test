# Canvas Game Engine + Editor

This project contains a tile-based level editor and a canvas runtime that consume the same level format. The editor can create and revise a level, save a browser draft, export JSON, and open a playtest in the engine.

## Features

- Paint or erase walls with pointer strokes on a responsive tile grid.
- Place the player and goal, and undo or redo edits with the toolbar or Ctrl/Cmd+Z shortcuts.
- Restore the latest editor draft from browser storage; import or download level JSON.
- Playtest the current editor level in a new engine tab.
- Load a sample or custom JSON in the engine; pause, resume, restart, and move with arrow keys or WASD.
- Validate and normalize legacy level JSON through a shared, versioned contract.

## Run

Serve the workspace over local HTTP so ES modules and browser storage work consistently, then open `index.html`. Choose **Open Editor** to author a level or **Open Engine** to play the sample scene.

## Level Format

`shared/levelSchema.js` defines and validates schema version 1. Levels contain:

- `meta`: name, description, source, and author.
- `viewport`: canvas width and height in pixels.
- `player`: spawn position, size, speed, and color.
- `goal`: target position, size, and color.
- `obstacles`: blocking rectangles.
- `palette`: background, border, text, and wall colors.
- `tiles`: editor grid size and dimensions; optional for older engine-only levels.

Unversioned legacy level JSON is normalized to version 1. Unsupported explicit schema versions, invalid dimensions, and out-of-bounds objects are rejected with a visible error. The sample level is defined in [shared/sampleGameData.js](shared/sampleGameData.js).

## Checks

Run the focused regression suite with:

```sh
node --test tests/project.test.js
```

## Project Plans

- [Editor and engine proposal](proposal.md): current implementation status and the next foundation work.
- [Long-term game roadmap](game-roadmap.md): shared systems and feature tracks for top-down adventures and side-scrolling metroidvanias.

The engine currently has one keyboard top-down controller and one scene per loaded level. Additional controllers, enemies, switches, and multiple scenes remain planned work; they should extend the runtime and level contract instead of being folded into wall data.
