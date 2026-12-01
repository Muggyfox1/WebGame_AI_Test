# Emberfall 2D Metroidvania Engine

A browser-based, data-driven canvas engine for side-scrolling metroidvanias. The included **Emberfall: The Sunken Foundry** sample is a playable metroidvania slice with the Sunken Foundry adventure and a five-room gym branch. It includes platforming, enemy and phased-boss combat, player damage, health pickups, a collectible missile upgrade, relay-switch puzzles, breakable doors, checkpoints, room-map exploration, persistent room travel, and save/restore. A top-down controller and legacy level migration remain available for existing projects.

## Play

Serve the workspace over local HTTP, then open `engine/index.html` (or open `index.html` and choose **Open Engine**). The sample starts automatically.

The runtime is organized around native ES modules: `engine/app.js` owns page bootstrap and browser UI wiring, `engine/engine.js` coordinates the simulation, `engine/controllers/` owns movement rules, `engine/platform/` adapts browser input such as touch, and `engine/rendering/` contains canvas/view helpers including runtime drawing. The editor uses `editor/app.js` for page startup, `editor/editor.js` for project state and editing operations, and focused canvas/world-map renderer modules. Shared schemas and fixtures remain in `shared/` so authored data, editor playtests, and runtime saves keep the same contracts.

- **Move:** Arrow keys
- **Jump:** Space
- **Aim up:** Up arrow; press Fire to shoot straight up
- **Fire:** X or J
- **Charge shot:** hold V for at least 600 ms, then release
- **Melee:** Z
- **Switch weapon:** C after finding the Missile Launcher
- **Dash:** Shift after finding the Dash upgrade in the Gym
- **Ledge climb:** hold toward a wall while falling after finding Ledge Grab, then press Up or Space to climb
- **Interact:** E near a save or upgrade station
- **Terminals and signs:** face them and press E within their authored interaction range; the Ledge Climb Gym terminal explains the course.
- **Remap controls:** open **Keyboard controls** and focus an action's key field, then press the desired key; conflicts leave the existing mapping unchanged. Use **Save Progress** to persist the mapping.
- **Grapple:** hold G near a marked grapple point
- **Drop through platforms:** Down + Space
- **Pause / resume:** Pause button or Escape
- **Settings menu:** use the Settings button to open configuration panels; gameplay pauses while the menu is open and resumes when it closes.
- **Progress:** doors, defeated enemies, and collected pickups persist; use Save Progress and Load Progress for manual saves.
- **Map:** use the Map button to review rooms you have visited.
- **Progress:** use the Progress button to review unlocked abilities, world milestones, health capacity, and discovered rooms.
- **Notifications:** room discoveries, upgrades, and collectibles emit one-time notifications that can be dismissed without changing progression state.
- **Gamepad:** standard left-stick/D-pad movement, A jump, X fire, B melee, Y weapon switch, LB dash, RB grapple, and Start interact are supported.
- **Touch:** on phones and tablets, use the virtual joystick and the action buttons below the canvas. Touch controls use pointer capture and safe-area spacing and are hidden on fine-pointer desktop layouts.
- **Full screen:** use the **Full screen** button above the game canvas. On mobile, landscape orientation provides the most room for the canvas and touch controls; use **Exit full screen** or the browser back gesture to leave it.
- **Accessibility:** open **Accessibility** for reduced motion, reduced flashing, high-contrast HUD, and screen-shake toggles; save progress to retain the choices.
- **Difficulty:** open **Gameplay settings** to switch Easy / Normal / Hard damage scaling; save progress to persist it.
- **Aim assist:** enable **Gameplay settings → Aim assist** to direct shots toward the nearest visible enemy within the saved cone and range.
- **Audio:** open **Audio settings** to tune master/music/SFX volume and mute per bus; save progress to persist it.
- **Language:** use **Gameplay settings → Language** when a project provides localization tables; missing keys fall back to the configured fallback locale/default text.

In the first room, defeat the crawler and collect the missile launcher upgrade. Missiles deal double damage, apply burn, power the relay switch, and break the sealed bulkhead. Activate the relay, shoot the unlocked door twice, then walk through it to enter the Foundry. Defeating the Grotto crawler also reveals a hidden route to the Combat Range gym, shown on the map once discovered. Collect the Double Jump upgrade there to jump again while airborne. The other door in the Grotto leads to the gym: practice coyote-time jumps, one-way and moving platforms, collect Dash to reach the next course, try Double Jump routes, charged shots that slow enemies, ranged combat and the close-range melee dummy, and break the missile-gated wall. Approach the Alert Hunter to trigger its alert, pursuit, and attack states. The checkpoint course includes a Health Tank that raises max health by two and refills it, plus a Training Titan boss with phase changes and telegraphed attacks. The spike-test crawler demonstrates that hazards can damage enemies; hazards also damage the player. Checkpoints activate on contact and become the respawn point; collect floating hearts to recover. The canvas HUD shows health, room, abilities, selected weapon, door durability, and puzzle status.

The fifth gym, Ledge Climb, demonstrates the Ledge Grab upgrade, a sequence of reachable ledges, and a pushable block that activates a weight gate. Defeating the Checkpoint Gym Titan also opens a persistent shortcut back to the Grotto. The engine page also supports loading project/level JSON, editor playtests, restart, and manual save/restore.

## Editor

Open `editor/index.html` to create or import a project, edit its start scene and entry points, place and inspect room objects, undo/redo, and playtest the selected scene. Room tools place walls, the player, enemies, health pickups, upgrades, relay switches, doors, and interactable terminals/signs; the goal remains visible and selectable as a legacy room marker but is no longer a placement tool. In Select mode, click an object to select it and drag to reposition it on the tile grid. Select an interactable to edit its name, type, message, interaction range, and authored `actions`/`hints` JSON arrays. Playtest spawn can start from the selected entry point (default) or a selected checkpoint in the current room. Runtime terminal/sign actions support ordered `setWorldFlag`, `showMessage`, `openDoor`, `activateSwitch`, `changeScene`, `setObjective`, `startDialogue`, and `playAudioCue` operations with schema-validated IDs and scene/entry targets. Dialogues are data-authored per room with branching choices, validated action payloads, and save-backed node progress. Switches link to an available door, or create a linked door when needed. Select a door to edit its name, health, destination room, and destination entry point. The World Map tab displays room connections from doors and goal transitions, and lets you open a room by selecting its node. Drag room nodes to temporarily rearrange the map; use Reset layout to restore its default arrangement. Entry points, goal transitions, room settings, and project import/export are grouped under Settings instead of the Inspector.

## Project and Room Data

`shared/projectSchema.js` defines project schema version 1. A project has stable scene IDs, a start scene, and rooms with entry points. `shared/levelSchema.js` defines level schema version 1. A room includes:

- `viewport`, `tiles`, `player`, `obstacles`, and `palette`.
- `entities.enemies`: stable IDs, bounds, health, contact damage, and optional patrol, flyer, or stationary shooter behavior settings.
- `entities.pickups`: stable IDs and health pickup amounts.
- `entities.upgrades` and `upgradeStations`: collectible abilities and interact-to-activate ability/tutor stations.
- `entities.switches`: stable IDs, required ability IDs, and the door unlocked by a projectile hit.
- `entities.doors`: stable IDs, hit points, optional ability/switch requirements, and a destination scene and entry-point ID.
- `entities.checkpoints`: stable IDs, room positions, and optional player-facing names.
- `entities.oneWayPlatforms`, `slopes`, `pressurePlates`, `pushableObjects`, `movingPlatforms`, `hazards`, `zones`, `saveStations`, `upgradeStations`, `grapplePoints`, and `collectibles`: validated traversal, puzzle, environment, save, and progression entities.
- `entities.interactables`: signs and terminals with facing/range checks, optional world-flag locks, staged hints, and ordered built-in actions (`setWorldFlag`, `showMessage`, `openDoor`, `activateSwitch`, `changeScene`, `setObjective`, `startDialogue`, `playAudioCue`). Data actions are validated and never evaluated as code.

The platformer runtime provides gravity, collision, buffered/coyote-time jumping, variable jump height, configurable acceleration and air control, one-way platforms, slopes, conveyors and bounce surfaces, wall slide/jump, ability-gated dash and ledge climbing, grapple points, directional melee slashes, charged area shots that stun and affect only nearby unobstructed enemies, moving platforms, water/low-gravity zones, hazards, scrolling and encounter-locked cameras, facing, selectable pulse/missile weapons, patrolling and flying enemies, stationary ranged attackers, shielded enemies with ability weaknesses, enemy health drops, contact damage, knockback, temporary invulnerability, health/death recovery and capacity upgrades, checkpoints, save stations, visited-room mapping and markers, key/lore/world-flag collectibles, abilities, projectile-activated switches, and shootable room doors. Collectible upgrades unlock abilities: the missile launcher unlocks stronger missiles, enables matching relay switches and doors, and allows switching back to pulse shots; Double Jump grants one extra midair jump; Dash grants a timed horizontal burst; Health Tanks increase max health by two and refill it. Enemy defeats, pickup/drop collection, switch activation, opened doors, acquired abilities, selected weapon, health capacity, active checkpoints, map markers, and visited rooms persist in runtime saves, independently from authored room data. Entities may opt into `resetOnDeath` to clear their own defeat/collection/open state on death; an active checkpoint can also opt in to return respawn to the room entry.

Door destinations and room entities are validated when a project is loaded. Existing overlap-triggered `changeScene` transitions and unversioned legacy level JSON remain supported. The sample project is defined in [shared/sampleGameData.js](shared/sampleGameData.js).

## Checks

```sh
node --test tests/project.test.js
```

## GitHub Pages and PWA

The repository includes `.github/workflows/pages.yml` for deploying the launcher, engine, and editor to GitHub Pages. Enable GitHub Pages with **GitHub Actions** as the source; pushes to `main` deploy the static site. The app manifest and service worker make the local app shell installable and cache it for offline use after the first visit. Runtime progress and editor drafts remain in browser local storage; imported JSON files are still user-provided and are not deployment artifacts.

For local browser checks, serve the repository over HTTP:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. Service workers and module imports are not expected to work from `file://` URLs.

See [TODO_NEXT.md](TODO_NEXT.md) for the active work queue, [FEATURE_ROADMAP.md](FEATURE_ROADMAP.md) for phased features and required tests, and [game-roadmap.md](game-roadmap.md) for long-term engine scope.
