# Emberfall 2D Metroidvania Engine

A browser-based, data-driven canvas engine for side-scrolling metroidvanias. The included **Emberfall: The Sunken Foundry** sample is a playable metroidvania slice with the Sunken Foundry adventure and a four-room gym branch. It includes platforming, enemy combat, player damage, health pickups, a collectible missile upgrade, relay-switch puzzles, breakable doors, checkpoints, room-map exploration, persistent room travel, and save/restore. A top-down controller and legacy level migration remain available for existing projects.

## Play

Serve the workspace over local HTTP, then open `engine/index.html` (or open `index.html` and choose **Open Engine**). The sample starts automatically.

- **Move:** Arrow keys
- **Jump:** Space
- **Aim up:** Up arrow; press Fire to shoot straight up
- **Fire:** X or J
- **Pause / resume:** Pause button
- **Progress:** doors, defeated enemies, and collected pickups persist; use Save Progress and Load Progress for manual saves.
- **Map:** use the Map button to review rooms you have visited.

In the first room, defeat the crawler and collect the missile launcher upgrade. Missiles deal double damage, power the relay switch, and break the sealed bulkhead. Activate the relay, shoot the unlocked door twice, then walk through it to enter the Foundry. Collect the Double Jump upgrade there to jump again while airborne. The other door in the Grotto leads to the gym: practice coyote-time jumps, double-jump routes, combat, and checkpoint recovery. Checkpoints activate on contact and become the respawn point. Contact with enemies costs health; collect floating hearts to recover. The canvas HUD shows health, room, abilities, door durability, and puzzle status.

The engine page also supports loading project/level JSON, editor playtests, restart, and manual save/restore.

## Editor

Open `editor/index.html` to create or import a project, edit its start scene and entry points, place and inspect room objects, undo/redo, and playtest the selected scene. Room tools place walls, the player, enemies, health pickups, upgrades, relay switches, and doors; the goal remains visible and selectable as a legacy room marker but is no longer a placement tool. In Select mode, click an object to select it and drag to reposition it on the tile grid. Switches link to an available door, or create a linked door when needed. Select a door to edit its name, health, destination room, and destination entry point. The World Map tab displays room connections from doors and goal transitions, and lets you open a room by selecting its node. Drag room nodes to temporarily rearrange the map; use Reset layout to restore its default arrangement. Entry points, goal transitions, room settings, and project import/export are grouped under Settings instead of the Inspector.

## Project and Room Data

`shared/projectSchema.js` defines project schema version 1. A project has stable scene IDs, a start scene, and rooms with entry points. `shared/levelSchema.js` defines level schema version 1. A room includes:

- `viewport`, `tiles`, `player`, `obstacles`, and `palette`.
- `entities.enemies`: stable IDs, bounds, health, contact damage, and optional patrol, flyer, or stationary shooter behavior settings.
- `entities.pickups`: stable IDs and health pickup amounts.
- `entities.upgrades`: stable IDs, ability IDs, and collectible positions.
- `entities.switches`: stable IDs, required ability IDs, and the door unlocked by a projectile hit.
- `entities.doors`: stable IDs, hit points, optional ability/switch requirements, and a destination scene and entry-point ID.
- `entities.checkpoints`: stable IDs, room positions, and optional player-facing names.

The platformer runtime provides gravity, collision, buffered/coyote-time jumping, variable jump height, facing, projectiles, patrolling and flying enemies, stationary ranged attackers, contact damage, knockback, temporary invulnerability, health/death recovery, checkpoints, visited-room mapping, pickups, abilities, projectile-activated switches, and shootable room doors. Collectible upgrades unlock abilities: the missile launcher replaces pulse shots with stronger missiles and enables matching relay switches and doors, while Double Jump grants one extra midair jump. Enemy defeats, pickup collection, switch activation, opened doors, acquired abilities, the active checkpoint, and visited rooms persist in runtime saves, independently from authored room data.

Door destinations and room entities are validated when a project is loaded. Existing overlap-triggered `changeScene` transitions and unversioned legacy level JSON remain supported. The sample project is defined in [shared/sampleGameData.js](shared/sampleGameData.js).

## Checks

```sh
node --test tests/project.test.js
```

See [TODO_NEXT.md](TODO_NEXT.md) for the active work queue, [FEATURE_ROADMAP.md](FEATURE_ROADMAP.md) for phased features and required tests, and [game-roadmap.md](game-roadmap.md) for long-term engine scope.
