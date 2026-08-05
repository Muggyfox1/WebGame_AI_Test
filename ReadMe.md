# Canvas Game Engine + Editor

This project now includes two applications in one page:

- **Game Engine**: renders a playable canvas game from a structured data object.
- **Project Editor**: provides a shell for editing or creating future game data.

## Features

- Canvas-based rendering with a responsive game viewport.
- Player movement using arrow keys or WASD.
- Obstacle collision detection and a goal area.
- A dedicated sample data module that can later be replaced by user-created data.
- A simple loader for JSON files and pasted JSON text so custom data can be swapped in easily.
- An editor workflow that can create a new tile-based level, preview it, and export its JSON.
- Navigation links from the editor and engine pages back to the main launcher page.

## How to Use

1. Open `index.html` in a browser.
2. Choose **Open Engine** to play the sample scene.
3. Use the **Load JSON** button to swap in a custom level file later.
4. Use **Load sample data** to reset to the starter scene.

## Game Data Object

The engine reads a structured object containing:

- `meta`: level name, description, and source information.
- `viewport`: canvas dimensions.
- `player`: spawn position, size, speed, and color.
- `goal`: target position and size.
- `obstacles`: array of blocking rectangles.
- `palette`: color settings.

The starter sample data is kept in [shared/sampleGameData.js](shared/sampleGameData.js) so it can be easily replaced later with user-generated content.

## Development Notes

- The engine is intentionally decoupled from the editor logic.
- The sample data is separated from the runtime code so future user data can plug into the same engine without changing the rendering logic.
- The current sample level provides a simple playable base for further extension.
