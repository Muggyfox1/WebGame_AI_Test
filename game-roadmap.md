# Long-Term Game Roadmap

## Goal

Build a small, data-driven 2D engine whose primary target is a single-player side-scrolling metroidvania: platform physics, ability-gated exploration, connected rooms, upgrades, combat, mapping, backtracking, and persistent progression. The existing top-down controller and project format remain compatibility surfaces, not a second primary product target.

These are genre-level targets, not recreations of any particular commercial game. Use original art, names, characters, maps, and audio.

## Scope and Design Rules

- Target authored, single-player games that run locally in a modern browser. Defer multiplayer, online services, procedural worlds, and unrestricted user scripting.
- Share data, asset, tilemap, scene, save, and authoring systems where they genuinely fit.
- Keep movement, camera behavior, collision tuning, combat, and enemy behavior as replaceable gameplay systems. Top-down and platformer controllers must not be coupled to each other.
- Represent puzzle logic as validated data and built-in actions/events rather than evaluating arbitrary JavaScript from a level file.
- Keep authored content separate from runtime state. Saving progress must not rewrite the source level.
- Build vertical slices and validate the data model before investing in large content libraries.

## Target Feature Sets

### Shared Tilemap and Scene Features

- Multiple scenes/rooms with stable IDs, entry points, exits, and transitions; a project start scene and a connected-scene overview.
- Orthogonal tilemaps with configurable tile size, multiple visual layers, collision layers, tile properties, and tileset references.
- Separate collision geometry from visual tiles so a decorative tile need not block movement and collision shapes can be finer than a tile.
- Entity templates and instances for players, NPCs, enemies, pickups, doors, checkpoints, switches, hazards, and save points.
- Trigger regions and an event/action model supporting interactions such as `interact`, `enter`, `exit`, `defeat`, `collect`, `set flag`, `open door`, `play dialogue`, and `change scene`.
- A shared asset catalog for tilesets, sprites, animations, sounds, and music, with missing-asset diagnostics and safe fallbacks.
- Per-project input actions, remappable controls, pause/focus handling, and keyboard/gamepad abstraction. Gameplay-specific controllers implement a stable controller interface.
- Camera bounds, dead zones, room locking, screen/door transitions, and optional follow behavior per scene.
- Runtime save data for current scene and spawn point, health/resources, inventory, abilities, quest/world flags, and opened/cleared state.
- Debug overlays for collision shapes, entity IDs, triggers, scene boundaries, camera bounds, and runtime events.

### Top-Down Action-Adventure

- Eight-direction movement, configurable acceleration/speed, collision response, and optional grid-constrained movement.
- Interaction targeting for nearby characters, objects, doors, signs, chests, and mechanisms; clear prompts and interaction range rules.
- Combat foundations: facing direction, attack actions, hitboxes, invulnerability windows, knockback, health/damage, projectiles, and basic status effects.
- Reusable enemy behavior states such as idle, patrol, alert, pursue, attack, hurt, and defeated; per-enemy tuning and optional drops.
- NPC dialogue, branching choices, quest/world flags, and conversations that can trigger built-in actions.
- Inventory and equipment for keys, consumables, quest items, weapons, shields, and passive upgrades, with explicit limits and UI feedback.
- Exploration progression: locked doors, keys, switches, destructible obstacles, hidden/secret areas, collectibles, and return paths.
- Dungeon support: room connections, local puzzles, persistent mechanisms, checkpoints, maps, miniboss/boss encounters, and completion rewards.
- Overworld map and scene travel, including entrances/exits, spawn markers, and persistent state across scene changes.
- Player-facing UI for health/resources, selected equipment/items, dialogue, maps, inventory, pause/settings, and objective/quest feedback.

### Side-Scrolling Metroidvania

- A separate platformer controller with horizontal acceleration/deceleration, gravity, jumping, variable jump height, falling, and configurable air control.
- Reliable platform collision including one-way platforms, ladders or climb volumes if needed, slopes only if a concrete level requires them, and safe handling of narrow gaps.
- Jump buffering, coyote time, knockback, hurt recovery, and checkpoints, all individually configurable rather than mandatory physics assumptions.
- Horizontal and vertical camera follow, room bounds, camera locks, transitions, and optional scripted camera targets for boss rooms.
- Exploration across connected rooms with doors/exits, map coordinates, visited-room tracking, and optional map reveal rules.
- Ability and upgrade progression such as movement abilities, traversal tools, weapons, health/resource capacity, and passive upgrades. Gates declare the required ability or world flag as data.
- Backtracking support: gates can be checked consistently when entering from either direction; previously explored rooms and opened paths remain persistent.
- Combat with melee/ranged actions, projectiles, enemy states, damage rules, hazards, boss phases, and readable attack feedback.
- Pickups, upgrade stations, checkpoints/save points, respawn rules, and persistent versus reset-on-death state.
- Player-facing UI for health/resources, equipment/ability selection, the room map, upgrade discovery, pause/settings, and save feedback.

## Implementation Phases

### Phase 0: Validate the Two Movement Models (Complete)

- Extend the current schema in a backward-compatible way; add project and scene IDs before storing multiple scenes.
- Write small playable prototypes using the same tilemap and scene format: one top-down room and one platforming room.
- Compare controller, collision, camera, transition, and save requirements before choosing shared abstractions.
- Define the project/scene/save boundaries and migration strategy; the unused legacy `shared/gameData.js` model has been retired.

**Exit criteria:** both prototypes load from validated data, use distinct controllers, and share only the infrastructure that is actually common.

### Phase 1: Shared Runtime Foundations (Core Scene and Save Flow Complete)

- Separate scene loading, input actions, player controllers, simulation, collision, camera, rendering, event dispatch, and persistence into testable modules.
- Add scene transitions and stable entity IDs; keep level authoring data immutable during play.
- Add tilemap layers, tileset/tile properties, collision layers, trigger regions, and a small built-in event/action vocabulary.
- Add project-wide save data and safe save versioning/migration.

The current implementation includes stable project/scene IDs, entry points, per-scene controllers, overlap-triggered scene changes, and versioned runtime save/restore. The broader event/action system, tilemap layers, collision layers, camera, and entity-ID registry remain future work.

**Exit criteria:** a project can transition between two scenes and preserve world/player state; both movement prototypes still pass runtime tests.

### Phase 2: Editor as a World-Building Tool

- Add project/scene navigation, scene creation/duplication, spawn points, and transition links.
- Add tileset import/selection, paint/erase/fill tools, multiple layers, collision editing, and entity placement/selection/inspection.
- Add entity templates, trigger volumes, and a visual event/action editor with validation and readable error locations.
- Add multi-scene playtest, restart-from-checkpoint, debug overlays, undo/redo across tile and entity edits, and project export/import.
- Add unsaved-change indicators and autosave/recovery for the entire project, not only one scene.

**Exit criteria:** a creator can build and test a small connected world without directly editing JSON.

### Phase 3: Top-Down Adventure Vertical Slice

- Deliver one small overworld connected to a dungeon with a player, NPC dialogue, one item, one locked path, a switch puzzle, several enemy behaviors, a boss, and a save/checkpoint loop.
- Implement its required UI, combat feedback, scene transitions, and persistent quest/world flags.
- Use this slice to validate the editor's scene graph, event actions, entity templates, and save model.

**Exit criteria:** a fresh player can complete the adventure loop, leave and re-enter scenes, save, reload, and observe the correct persistent puzzle and progression state.

### Phase 4: Platformer/Metroidvania Vertical Slice (Playable Foundation)

- Implement platform movement, jumping, projectile combat, patrol enemies, health/damage, healing pickups, breakable doors, and validated travel between two connected rooms.
- Persist opened doors, defeated enemies, collected pickups, health, room, and player position independently from authored data.
- Add configurable coyote time and variable-height jumps; validate grace-window and jump-release behavior in controller tests.
- Add configurable ground/air acceleration, one-way/drop-through platforms, wall slide/jump, ability-gated Dash, bounded moving platforms, and contact hazards; test collision bounds and each movement/state rule.
- Add grapple points with range/line-of-sight/release tests, camera scrolling, water/low-gravity zones, save stations, map markers, and persistent key gates.
- Add selectable pulse/missile weapons with ability gating and save persistence; cover unavailable selection, projectile output, and restore behavior.
- Add Health Tanks with a documented +2 maximum-health and full-refill policy, persisted through the runtime save; test invalid amounts and restore behavior.
- Current metroidvania slice now includes the weapon/health upgrades alongside Double Jump, Dash, grapple traversal, room mapping, and the checkpoint gym; continue expanding the remaining traversal, combat, authoring, and accessibility systems.
- Add close-range directional melee with a fixed swing window, cooldown, obstacle occlusion, and one hit per input press; the combat gym includes a melee dummy to test it.
- Add data-authored camera lock zones with validated camera bounds, runtime release on exit, and a combat-gym encounter; test both lock/follow behavior and invalid anchors.
- Add data-authored conveyor and bounce surfaces to the movement gym with typed validation and deterministic tests for carrying, launch velocity, and invalid speeds.
- Add charged shots with a 600 ms minimum hold and visible progress feedback; test under-threshold rejection, charged damage, and projectile shape.
- Add data-authored health drops to enemies; test stable drop IDs, one-time pickup persistence, and correct regeneration/omission after revisiting rooms.
- Add charged-shot stun with deterministic behavior suppression and recovery after 700 ms; test shooter behavior before, during, and after the effect.
- Add shielded enemies with ability weaknesses, visible shields, invalid-hit feedback, and data validation; test rejection and matching-weapon damage in the combat gym.
- Add charged-area blast resolution with radius and obstacle occlusion; test nearby/far targets and blocked line of sight.
- Add flag-revealed hidden doors that block movement and projectiles until revealed, then integrate them with map discovery; test reveal, traversal, and invalid data.
- Add data-authored bosses with threshold-based phases, telegraphed attacks, melee/ranged damage, and defeat flags; test warning timing, phase transitions, validation, and save/restore in the Checkpoint Gym.
- Add missile-gated breakable walls with collision, health, path release, and persistent destruction; test rejected weapons, repeated hits, room collision before/after, and save/restore in the Combat Gym.
- Add shared player/enemy hazard resolution with data-authored enemy hazard immunity; test damage cooldown, immunity validation, and the spike-test enemy in the Checkpoint Gym.
- Add multi-target relay switches while preserving the legacy single-door field; test target validation and that every linked gated door unlocks only after activation.
- Add timed relay switches with non-persistent activation and deterministic expiry; test temporary door unlock, timer reset, and invalid durations.
- Add ordered relay sequences with validated contiguous order, mistake resets, final-step door gates, and saved partial progress; test correct/incorrect order and restore.
- Add floating combat damage indicators and bounded enemy knockback; test displayed damage values, expiry timing, and collision-safe knockback.
- Add an opt-in hunter AI with idle/alert/pursue/attack plus shared hurt/stunned/defeated transitions; test alert timing, wall visibility, bounded pursuit, attack cooldown, and data validation in the Combat Gym.
- Add missile burn and charged-pulse slow statuses with visible effects, periodic damage, movement scaling, and timers; test hit application, ticking, and expiry.
- Verify optional upgrades do not gate critical exits; test skipping, leaving/revisiting, and collecting the Health Tank in the Checkpoint Gym.
- Add checkpoint entities and respawn state, plus a visited-room map; test checkpoint activation/death/save-restore and map discovery/save-restore.
- The sample now includes four connected gym rooms for movement, Double Jump, combat, and checkpoint practice; test room references, route access, and ability-gate enforcement.
- Next: add ledge traversal and slopes, optional/station-based progression, miniboss rewards/shortcuts, and editor authoring for the newly added runtime entities; continue with accessibility and content-pipeline work.

**Exit criteria:** the playable foundation remains covered by integration tests; the full phase remains open until camera/map expansion, additional abilities, backtracking, and boss progression are implemented.

### Phase 5: Complete Content Workflows and Hardening

- Expand validated built-in actions and entity behaviors only as real game content requires them.
- Add asset pipeline improvements, animation tooling, audio controls, accessibility settings, localization-ready text data, and performance budgets.
- Add project migration tools, backup/restore, content diagnostics, and regression fixtures for the metroidvania runtime and retained legacy controller.
- Profile larger maps and entity counts; add chunking or caching only where measurements show it is needed.

**Exit criteria:** both feature sets can be authored and shipped as complete small games with documented formats, stable saves, and repeatable builds.

## Quality Gates

- Unit tests: schema validation/migration, controller movement, collision shapes, combat entities, door destinations, scene transitions, and save serialization.
- Integration tests: editor export to engine load; multi-room travel; persistent versus reset state; legacy movement compatibility.
- Deterministic test fixtures for enemy states, puzzle conditions, and boss phases; avoid time-sensitive tests where possible.
- Manual acceptance on keyboard and gamepad, narrow and wide screens, browser refresh/reload, malformed project data, missing assets, and interrupted saves.
- Performance checks at representative tilemap sizes and entity counts before adding optimization layers.

## Delivery Strategy

Do not attempt to implement every listed mechanic in one release. Grow the metroidvania from its playable two-room foundation, and use concrete content needs to decide which systems belong in the engine and which stay game-specific. Keep legacy top-down behavior covered while prioritizing side-scrolling exploration and progression.

See [`FEATURE_ROADMAP.md`](FEATURE_ROADMAP.md) for the prioritized backlog and a test target for every feature.
