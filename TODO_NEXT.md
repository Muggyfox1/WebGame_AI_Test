# Active Work Queue

## Current State

- Versioned project/scene data with legacy-level migration, stable IDs, start-scene selection, and entry points.
- Editor scene creation/duplication/rename/delete, start-scene selection, entry-point editing, goal-transition authoring, object inspection, validation, undo/redo, import/export, and playtest handoff.
- A purpose-built side-scrolling metroidvania runtime: gravity, collisions, buffered jump, facing, projectiles, patrol enemies, contact damage, knockback, invulnerability, health/death recovery, and health pickups.
- Collectible missile launcher and Double Jump upgrades that unlock weapon and movement abilities.
- Two connected sample rooms with validated breakable doors, persistent enemy/pickup/switch/door/ability state, health and position saves, and automated traversal/combat/puzzle tests.
- A retained top-down controller and legacy overlap-trigger transitions for backward compatibility.

## Completed: Metroidvania Vertical Slice

1. Reconfigure the default project as two side-scrolling rooms with original sample content.
2. Implement and validate room enemies, health pickups, collectible combat upgrades, projectile-activated puzzle switches, and ability-gated doors.
3. Keep killed enemies, collected pickups/upgrades, activated switches, opened doors, health, and room position in runtime saves.
4. Support moving through an opened door into its configured room entry point.
5. Keep existing editor scene workflows, selected-entry playtests, legacy levels, and overlap transitions working.
6. Cover movement, damage, firing, enemy defeat, healing, upgrade progression, switch puzzles, door destruction, room travel, and save/restore in automated tests.

## Next: Metroidvania Systems

1. Add checkpoints and respawn rules distinct from room entrances.
2. Add a traversal ability and ability-gated doors with bidirectional backtracking.
3. Add a room map and visited-room state.
4. Expand the editor with validated placement and inspection for gameplay entities.
5. Add bosses, upgrades, and a complete persistent progression loop only after the room/ability/save contracts are tested.

## Later

- Evaluate additional controllers and top-down adventure features separately; metroidvania is the primary runtime direction.
- Add tile layers, camera scrolling, asset workflows, animation/audio, accessibility, and content diagnostics as the playable world expands.

## Guardrails

- Keep authored project data separate from mutable runtime save data.
- Keep the retained top-down controller independent from the metroidvania platformer runtime.
- Validate imported project data and preserve legacy single-level JSON support.
- Add tests for each scene, transition, and save behavior before expanding content systems.
