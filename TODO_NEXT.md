# Next Work: Project and Scene Foundations

## Goal

Move from basic project loading to complete multi-scene authoring and play, without coupling top-down and platformer movement into one controller. Keep the current sample level and JSON workflow working during the transition.

**Current focus:** Step 3, movement-model prototypes.

## Tasks

1. **[Complete] Settle the data boundaries**
   - Separate project/scene content from versioned runtime save data.
   - Add stable project and scene IDs, a start scene, and validated scene entry points.
   - Retire the unused legacy `shared/gameData.js` model.
   - Migrate schema-v1 single-level data into a deterministic one-scene project.

2. **[Complete] Add an editor property inspector**
   - Add a scene list/selector so non-start scenes in imported projects can be previewed and edited without flattening the project.
   - Select the existing player, goal, or wall from the canvas.
   - Show typed editable properties for the selected object.
   - Validate bounds and numeric values, then update preview, undo/redo history, draft storage, and exported data together.
   - Keep keyboard-accessible selection and editing available.

3. **Prototype both movement models**
   - Create one compact top-down test scene using a dedicated top-down controller.
   - Create one compact side-scrolling test scene using a separate platformer controller and gravity/collision rules.
   - Reuse project, scene, tilemap, input-action, and asset infrastructure only where both prototypes need it.
   - Keep genre-specific movement, camera tuning, and physics independent.

4. **Verify project round-tripping**
   - Load both scenes in the editor, export the project, and load/playtest it in the engine.
   - Confirm scene IDs and spawn points survive export/import, and that legacy single-level JSON still migrates correctly.
   - Add regression tests for migrations, duplicate/missing IDs, inspector edits, and each controller's basic movement/collision behavior.

## Completion Criteria

- Existing sample levels still load without manual conversion.
- A project can contain and identify at least two scenes, with a configured start scene and entry points.
- The editor can select and edit current object properties and undo/redo those edits.
- Top-down and platforming prototypes run with separate controllers over the shared project format.
- Automated checks cover the data migration and the key behavior of both prototypes.

## Out of Scope for This Phase

Do not build full combat, enemies, switches, inventory, boss fights, or complete game content yet. Establish the project/scene and controller boundaries first; add those systems in the genre vertical slices described in [game-roadmap.md](game-roadmap.md).
