# Active Work Queue

## Current foundation

- Versioned project/scene data, stable IDs, legacy-level migration, and a retained top-down controller.
- Platformer runtime with collision, buffered jumping, coyote time, variable jump height, combat, projectiles, and persistent ability progression.
- Checkpoint activation/respawn, save/restore of checkpoint and visited-room state, and a visited-room map overlay.
- Six connected sample rooms: the Grotto/Foundry adventure plus Coyote-Time, Double-Jump, Combat, and Checkpoint gyms.
- Automated coverage for checkpoints, room discovery, gym access/gates, movement timing, combat, puzzle state, and save restoration.
- Full phased backlog and test targets in [`FEATURE_ROADMAP.md`](FEATURE_ROADMAP.md).

## Next implementation priorities

1. **Room-scale platforming:** acceleration/air control, one-way platforms, and moving platforms. Test physics boundaries, collision, and deterministic movement.
2. **World traversal:** camera scrolling/locks, map markers/reveal rules, and bidirectional ability-gate contracts. Test each through multi-room travel and save/restore.
3. **Progression:** reusable movement upgrades, weapon selection, capacity upgrades, and explicit persistence/reset-on-death rules. Test availability and save migration.
4. **Encounters:** reusable enemy states, drops, status effects, minibosses, and a phase-based boss. Test deterministic state transitions and persistent rewards.
5. **Editor parity:** author checkpoints, hazards, interactions, and collision layers with validation and playtest coverage.
6. **Player experience and polish:** remappable keyboard/gamepad input, accessibility/settings, UI/audio, asset diagnostics, and performance budgets.

## Guardrails

- Keep authored project data separate from mutable runtime save data.
- Preserve the top-down controller and unversioned legacy-level support.
- Validate imported project data and reject invalid references explicitly.
- Every roadmap item must land with its documented automated test before being marked complete.
- Grow the sample project as a playable test fixture; gym rooms should exercise mechanics without blocking the main adventure route.
