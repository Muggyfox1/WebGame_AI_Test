# Active Work Queue

## Current State

- Versioned project/scene data with legacy-level migration, stable IDs, start-scene selection, and entry points.
- Editor scene switching, object selection, typed property editing, validation, undo/redo, project import/export, and playtest handoff.
- Separate top-down and platformer controllers, with two sample scenes and automated movement/round-trip tests.
- Runtime save data has a validated shape, but is not yet written or restored by the engine.

## Next: Author and Connect Scenes

1. Add editor actions to create, duplicate, rename, and delete scenes. Prevent deleting the project's start scene without choosing a replacement.
2. Allow editing the project's start scene and scene entry points in the UI; preserve IDs and validate bounds.
3. Add validated scene-transition links between source exits/triggers and destination scene entry points.
4. Add a built-in trigger/action that can request a transition. Keep scene loading separate from controller-specific movement.
5. Persist versioned runtime saves independently from project JSON: current scene, entry point, player position, and world/scene flags.
6. Define per-scene persistence and restart/respawn behavior, then test transitions, saves, unknown-scene recovery, and persistent versus reset state.

## Later

- Expand entity types and editor inspection after stable scene IDs and transitions are in place.
- Build top-down adventure and metroidvania vertical slices using the feature scope and acceptance criteria in [game-roadmap.md](game-roadmap.md).
- Add combat, enemies, switches, inventory, abilities, bosses, assets, and other systems when required by those slices.

## Guardrails

- Keep authored project data separate from mutable runtime save data.
- Keep top-down and platformer controllers independent.
- Validate imported project data and preserve legacy single-level JSON support.
- Add tests for each scene, transition, and save behavior before expanding content systems.
