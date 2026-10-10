# Active Work Queue

## Current State

- Versioned project/scene data with legacy-level migration, stable IDs, start-scene selection, and entry points.
- Editor scene creation/duplication/rename/delete, start-scene selection, entry-point editing, goal-transition authoring, object inspection, validation, undo/redo, import/export, and playtest handoff.
- Separate top-down and platformer controllers, with two sample scenes and automated movement/round-trip tests.
- Runtime scene transitions and versioned save/restore for position, world flags, and per-scene state.

## Completed: Author and Connect Scenes

1. Create, duplicate, rename, and delete scenes; protect the final scene and require a replacement start scene before deleting the current start.
2. Edit the project start scene and scene entry points with stable IDs and bounds/collision checks.
3. Add validated overlap triggers with a built-in `changeScene` action targeting an existing scene and entry point.
4. Save and restore runtime position, scene/entry point, world flags, and per-scene state independently from authored project data.
5. Reset both controller modes consistently and cover scene travel, save round-trips, unknown destinations, and collision edges in tests.

## Next: Genre Vertical Slices

1. Build a small top-down overworld-to-dungeon loop using scene transitions, dialogue/interactions, a key/locked route, and one simple enemy encounter.
2. Build a connected platformer route with a checkpoint, one traversal upgrade, one gated route, and backtracking.
3. Add only the editor tools and runtime actions each slice needs; update [game-roadmap.md](game-roadmap.md) as feature boundaries are proven.
4. Keep both slices in automated integration tests so shared changes do not break either movement model.

## Later

- Expand entity types and editor inspection after stable scene IDs and transitions are in place.
- Build top-down adventure and metroidvania vertical slices using the feature scope and acceptance criteria in [game-roadmap.md](game-roadmap.md).
- Expand to full combat, enemies, switches, inventory, abilities, bosses, and asset authoring as the slices grow.

## Guardrails

- Keep authored project data separate from mutable runtime save data.
- Keep top-down and platformer controllers independent.
- Validate imported project data and preserve legacy single-level JSON support.
- Add tests for each scene, transition, and save behavior before expanding content systems.
