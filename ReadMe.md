# Canvas Game Engine + Editor

This project now includes two applications in one page:

- **Game Engine**: renders a canvas game using a `gameData` object.
- **Project Editor**: edits or creates the `gameData` object with UI controls and JSON.

## Features

- Canvas-based rendering with a responsive game viewport.
- Player movement using arrow keys or WASD.
- Obstacle collision detection and a goal area.
- Editor controls for player speed, obstacle count, and goal position.
- JSON editor for direct level configuration.
- Load default data and randomize obstacle layouts.

## How to Use

1. Open `index.html` in a browser.
2. Use the left panel to play the level.
3. Use the right panel to adjust game data and click **Apply Changes**.
4. Edit the JSON directly for custom layouts or object properties.

## Game Data Object

The engine reads a structured object containing:

- `width`, `height`: canvas dimensions.
- `player`: spawn position, size, speed, and color.
- `goal`: target position and size.
- `obstacles`: array of blocking rectangles.
- `palette`: color settings.

This makes it easy to expand the editor and build new levels in the future.

## Development Notes

- The engine is intentionally decoupled from the editor logic.
- The editor updates the `gameData` object, and the engine renders it each frame.
- The current sample level provides a simple playable base for further extension.
