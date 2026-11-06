# Active Work Queue

## Current foundation

- Versioned project/scene data, stable IDs, legacy-level migration, and a retained top-down controller.
- Platformer runtime with collision, buffered jumping, coyote time, variable jump height, ledge grab/climb, combat, projectiles, and persistent ability progression.
- Configurable ground/air acceleration, one-way/drop-through platforms, wall slide/jump, Dash and Grapple abilities, bounded moving platforms, environmental zones, hazards, and camera scrolling.
- Interactable save stations, map markers/reveal rules, and persistent key/world-flag collectibles.
- Interact-to-activate upgrade stations with ability eligibility and persistent tutorial flags; per-entity death-reset policies.
- Weight-sensitive pressure plates and pushable blocks with collision-safe movement and linked door gates.
- Facing/range-aware signs and terminals with safe ordered flag/message/door/switch actions, plus editor placement and property controls.
- Persistent remappable keyboard controls and a save-backed progression overlay for abilities, milestones, health, and room discovery.
- Standard gamepad axes, D-pad, and action buttons in both controller modes, with disconnect/reconnect handling.
- Save-backed reduced-motion, reduced-flash, high-contrast HUD, screen-shake, and difficulty preferences; audio settings remain open.
- Configurable, persisted aim assistance for visible targets within an authored runtime cone/range.
- Checkpoint activation/respawn, save/restore of checkpoint and visited-room state, and a visited-room map overlay.
- Seven connected sample rooms: the Grotto/Foundry adventure plus Coyote-Time, Double-Jump, Combat, Checkpoint, and Ledge Climb gyms.
- Automated coverage for checkpoints, room discovery, gym access/gates, movement timing, combat, boss phases/telegraphs, puzzle state, and save restoration.
- Full phased backlog and test targets in [`FEATURE_ROADMAP.md`](FEATURE_ROADMAP.md).

## Next implementation priorities

1. **Room-scale platforming:** tune slopes against varied sizes and uneven collision seams. Test physics boundaries, collision, and deterministic movement.
2. **Progression rules:** typed milestone presentation and additional versioned save migrations. Test unlock states and save compatibility.
3. **Encounters and puzzles:** expand puzzle persistence/reset coverage across broader mechanism combinations and room-travel edge cases. Test deterministic transitions and persistence.
4. **Editor parity:** author puzzle sequences, visual event actions, and collision layers with validation and playtest coverage; checkpoint spawn playtests plus checkpoints/hazards and interactable action/hint payload editing now have inspector controls.
5. **Player experience:** continue polish of dialogue presentation and narrative UX hooks.
6. **Content pipeline and polish:** asset diagnostics, autosave/recovery, debug overlays, localization/audio, and performance budgets.

## Guardrails

- Keep authored project data separate from mutable runtime save data.
- Preserve the top-down controller and unversioned legacy-level support.
- Validate imported project data and reject invalid references explicitly.
- Every roadmap item must land with its documented automated test before being marked complete.
- Grow the sample project as a playable test fixture; gym rooms should exercise mechanics without blocking the main adventure route.
