# Metroidvania Feature Roadmap

This roadmap grows the current browser-based, data-driven platformer into a small, authorable metroidvania. It is intentionally incremental: every feature has a concrete automated test target, and content features should be built only after the runtime/data contract they need is covered.

## Delivery order

1. **Movement and room traversal:** improve platforming, checkpoints, gates, map, camera, and backtracking.
2. **Progression and encounters:** add abilities, combat depth, puzzles, and bosses on top of stable room/save contracts.
3. **Player experience:** controls, UI, accessibility, audio, dialogue, and objectives.
4. **Authoring and polish:** build the editor workflows and asset/diagnostic tooling needed to ship larger worlds.

The current vertical slice has platformer movement, buffered jumps, coyote time, variable jump height, Double Jump, Dash, Ledge Grab, grapple points, selectable pulse/missile weapons, health-capacity upgrades, patrol/flying/shooter enemies, phased bosses with telegraphed attacks, breakable doors and missile walls, relay puzzles, environmental zones and hazards that affect enemies, persistent checkpoints and room travel, visited-room mapping, and seven connected sample rooms. The five `Gym:` scenes provide movement, Double Jump, combat, checkpoint/Health Tank/boss, and ledge-climb exercises.

## Phase 1 — Movement and traversal

- [x] **Coyote time.** Test: a buffered jump succeeds inside the configured grace window after leaving a ledge and fails after it expires.
- [x] **Variable-height jump.** Test: releasing jump while rising reduces upward velocity; holding jump does not.
- [x] **Acceleration, deceleration, and air control.** Test: ground and air movement use their configured rates and never bypass collision.
- [x] **One-way platforms and drop-through.** Test: descending collision is blocked from above and ignored while ascending or dropping through.
- [x] **Wall slide and wall jump.** Test: downward speed is capped while pressing into a wall; a valid wall jump applies the expected horizontal and vertical impulse.
- [x] **Dash.** Test: dash is ability-gated, moves at configured speed, stops at collision, and respects cooldown.
- [x] **Ledge grab and climb.** Test: ledge grab is ability-gated, rejects unreachable or obstructed landings, and climb resolves to a non-overlapping supported position; the Ledge Climb Gym grants the upgrade.
- [x] **Grapple points.** Test: nearest-point range/line-of-sight rules are enforced and releasing or hitting an obstruction ends the pull safely.
- [x] **Water and low-gravity zones.** Test: entering/leaving zones changes movement parameters and clears modifiers after scene changes.
- [x] **Moving platforms and elevators.** Test: horizontal/vertical motion stays bounded, carries grounded players, and collides as solid geometry.
- [x] **Conveyors and bounce surfaces.** Test: gym conveyors carry grounded players, bounce pads launch on landing, and invalid surface data is rejected.
- [x] **Slopes.** Test: validated rising-left/right ramps resolve stable uphill and downhill grounded movement and collision; the Movement Gym contains a sample ramp.

## Phase 2 — World, checkpoints, camera, and mapping

- [x] **Checkpoints and respawn.** Test: touching a checkpoint updates the save contract, death restores its room/position and health, and loading a save restores that checkpoint.
- [x] **Visited-room map.** Test: adjacent rooms appear as unexplored until visited, markers round-trip, and visit history survives save/restore.
- [x] **Checkpoint/save stations.** Test: checkpoint/station activation updates respawn state; station healing and persistence are covered.
- [x] **Ability gates and backtracking.** Test: ability/flag gates reject missing requirements and unlocked paths persist across room travel.
- [x] **Larger rooms and scrolling camera.** Test: camera follows within room bounds and clamps view dimensions while player coordinates remain world-space.
- [x] **Camera locks and room transitions.** Test: the combat-gym camera remains fixed inside its encounter zone, resumes following outside it, stays within camera bounds, and transitions retain one animation loop.
- [x] **Map reveal, markers, and unexplored rooms.** Test: connected rooms are visible as unexplored, visited rooms accept markers, and markers round-trip through saves.
- [x] **Hidden rooms and secret doors.** Test: hidden exits remain blocked and absent from the map until their reveal flag is set, then appear and transition normally.
- [x] **Breakable walls.** Test: missile-gated wall durability, collision blocking/release, invalid health, and destruction persistence across save/restore are deterministic; the Combat Gym includes a Missile Wall.
- [x] **Environmental hazards.** Test: spikes apply configured damage and respect the shared invulnerability window.
- [x] **Water and low-gravity zones.** Test: zone entry/exit applies and clears movement modifiers, including after scene changes.

## Phase 3 — Abilities and progression

- [x] **Traversal upgrades.** Test: Double Jump and Dash remain ability-gated, grant only their movement action, and persist across room changes and save/restore.
- [x] **Ability selection and weapon switching.** Test: weapon switching is gated by the Missile Launcher, selects the projectile type, and persists through save/restore.
- [x] **Directional melee slash.** Test: melee respects range, facing, walls, input edge, and cooldown; the sample combat gym includes a melee dummy.
- [x] **Charged shots.** Test: shots under 600 ms are rejected; a charged shot gets stronger projectile damage and a visible charge meter.
- [x] **Charged area attacks.** Test: charged blasts damage only targets inside the radius and unobstructed by walls.
- [x] **Health capacity upgrades.** Test: collecting a Health Tank increases maximum health, refills to the new cap, and persists through save/restore.
- [x] **Keys and world flags.** Test: unique keys set persistent flags and unlock only the intended data-authored gates.
- [x] **Upgrade stations and tutorials.** Test: stations grant abilities only through eligible interaction, and tutorial/world flags persist after completion; the Ledge Climb Gym teaches the control.
- [x] **Optional exploration upgrades.** Test: the Checkpoint Gym Health Tank can be skipped while its exit remains available, then collected on a return visit.
- [x] **Progression screen.** Test: displayed abilities/milestones, health, and visited-room totals match normalized save data; the overlay is mutually exclusive with the room map and remains correct when older saves lack settings.
- [x] **Death persistence rules.** Test: only entities authored with `resetOnDeath` reset across enemies/drops, pickups, doors, switches, bosses, breakable walls, and active checkpoints; unspecified progress remains persistent.

## Phase 4 — Combat, enemies, bosses, and puzzles

- [x] **Reusable enemy states.** Test: idle/patrol, alert, pursue, attack, hurt, stunned, and defeated states transition through validated events; the Combat Gym includes an alert/pursuit hunter.
- [x] **Enemy variants and drops.** Test: enemy behaviors respect movement bounds, authored health drops collect once, and defeated enemies/drops remain resolved on revisits.
- [x] **Shielded enemies and weaknesses.** Test: shielded targets reject mismatched attacks with feedback and take damage from their declared ability weakness.
- [x] **Stun status effect.** Test: charged shots stun enemies, stop their behavior during the effect, and allow it to resume after expiry.
- [ ] **Projectile variants and remaining status effects.** Missile burn, charged-missile rupture, and charged-pulse slow are implemented and timed; additional projectile variants remain. Tests verify area resolution, status damage, movement scaling, and expiry.
- [x] **Combat feedback.** Test: player/enemy indicators show applied damage, expire on schedule, and enemy knockback is bounded by walls and speed limits.
- [x] **Hazard-combat interactions.** Test: enemies take hazard damage at the shared hurt interval, typed immunity is validated, and the Checkpoint Gym includes a spike-test crawler.
- [x] **Boss phases and telegraphs.** Test: phase changes occur at configured thresholds, telegraphed attacks resolve after their warning, and boss defeat persists through save/restore; the Checkpoint Gym includes a Training Titan.
- [x] **Miniboss rewards and shortcuts.** Test: validated boss reward flags open a matching shortcut once and survive room travel/save restore; the Checkpoint Gym Titan demonstrates the route.
- [x] **Multi-target switches.** Test: a switch validates all linked door IDs, blocks each gated door until activation, then unlocks all linked doors; legacy single-door switches remain supported.
- [x] **Timed switches and sequences.** Test: timed relays reset after expiry; sequences require contiguous ordered activation, reset on errors, and preserve partial progress through save/restore.
- [x] **Pressure plates and movable-object puzzles.** Test: plates sum player/enemy/object weights, linked doors remain gated until activation, and pushable blocks stop at solid geometry; the Ledge Climb Gym has a weight-block course.
- [x] **Interactable terminals, signs, and doors.** Terminals/signs use facing, configurable range, nearest-target selection, world-flag locks, staged hints, and safe ordered actions including `setWorldFlag`, `showMessage`, `openDoor`, and `activateSwitch`. Test: actions persist deterministically, references validate against scene entities, and arbitrary code is rejected.
- [x] **Puzzle hints.** Interactables select the latest hint whose required world flags are all set; tests verify staged clues, hidden later stages, and invalid hint data rejection.
- [x] **Built-in event/action vocabulary.** Interactables now accept ordered flag/message/door/switch/scene-change/objective/dialogue/audio actions with in-room and cross-scene reference validation. Test: validated actions execute in order, objective/dialogue/audio hooks mutate deterministic runtime state, invalid references reject project loading, and arbitrary code in data is never evaluated.
- [ ] **Puzzle persistence and reset rules.** Partial: switch timers/sequences and interactable-triggered door flags now follow authored persistence/reset rules (including `resetOnDeath`) through death, reload, and added room-travel/save edge coverage for timed and sequence relays. Remaining: broader mechanism matrix.

## Phase 5 — Player experience

- [x] **Remappable keyboard controls.** Test: platformer/top-down rebinding changes actions, conflicts are reported without changing bindings, editable fields do not trigger gameplay, and mappings persist in saves.
- [x] **Gamepad support.** Test: standard axes/D-pad and buttons produce movement, jump, fire, and grapple actions in both controllers; disconnect clears held input and reconnect resumes input.
- [x] **Pause/settings menu.** Dedicated settings menu now pauses active gameplay while open and resumes only when it opened from a running state; pause/resume still clears held input and keeps velocity/loop behavior deterministic. Test: pause stops simulation and clears held input; resume restarts one loop; opening/closing settings pauses/resumes only when appropriate; settings persist.
- [x] **Accessibility options.** Reduced motion disables moving darkness lighting, reduced flashes prevents invulnerability blinking, high contrast switches the HUD palette, and screen-shake + difficulty settings validate, apply at runtime, and persist in saves. Test: all options change their systems without altering save integrity.
- [x] **Aim assist and projectile aiming.** Test: saved assist settings configure angle/range, aim toward the nearest in-cone enemy/boss, and reject targets outside range/cone or behind obstacles/closed doors; disabled mode preserves straight shots.
- [x] **Health, weapon, ability, and map UI.** Test: `getHudSnapshot()` reflects weapon/ability unlocks, health updates, map visibility, pause state, and save-restore parity after collection, damage, switching, pause, and restore.
- [x] **Objectives and discovery notifications.** Runtime now emits one-time room/ability/collectible notifications, supports dismissal, and persists seen/dismissed state through saves. Test: notifications fire once for their event and can be dismissed without changing progression flags.
- [x] **Dialogue and NPC conversations.** Data-authored room dialogues now provide branching choices that run only validated built-in actions and persist conversation node progress in saves/restores. Test: dialogue choices invoke only validated actions and conversation progress saves/restores.
- [x] **Audio controls and gameplay sounds.** Runtime now validates/persists master/music/sfx bus settings, filters audible cues through bus mute/volume, and records requested gameplay cues for deterministic assertions. Test: volume/mute settings apply to each bus and gameplay events request the expected sound cue.
- [x] **Localization-ready text.** Save-backed locale selection now resolves translated keys with locale → fallbackLocale → defaultLocale fallback and safe parameter interpolation. Test: missing translations use the documented fallback and parameterized strings render safely.
- [x] **Reduced motion and contrast.** Accessibility snapshot coverage now verifies reduced-motion animation suppression and deterministic high-contrast HUD palette rules while preserving save integrity. Test: reduced-motion disables specified camera/animation effects and contrast themes meet configured color rules.

## Phase 6 — Editor and content pipeline

- [ ] **Tile painting, erase, fill, and layers.** Test: tools edit the intended layer, undo/redo restores exact tile data, and export/import preserves layers.
- [ ] **Collision layers and shapes.** Test: visual-only tiles do not collide, collision shapes resolve consistently, and invalid layer references fail validation.
- [ ] **Asset catalog and import.** Test: valid assets resolve by stable ID; unsupported/missing assets produce diagnostics and a safe rendering fallback.
- [ ] **Entity templates and instances.** Test: instances inherit defaults, permit validated overrides, and remain stable across template updates.
- [ ] **Checkpoint, hazard, and interaction authoring.** Partial: the editor places and edits checkpoints, spikes/laser/heat hazards, switches/doors, and sign/terminal interactables (including authored action/hint JSON arrays); remaining work is broader puzzle/sequence authoring parity. Test: editor placement creates valid bounded entities and engine playtest activates the authored behavior.
- [ ] **Visual event/action editor.** Test: saved actions pass the shared validator and invalid nodes report actionable scene/entity locations.
- [ ] **Scene graph and one-way links.** Test: graph edges reflect door/transition direction and graph edits preserve target IDs.
- [ ] **Camera and collision previews.** Test: previews match runtime bounds and do not mutate authored project data.
- [ ] **Debug overlays.** Test: entity IDs, collision shapes, triggers, and bounds align with runtime coordinates and do not alter simulation.
- [ ] **Autosave, unsaved warnings, and recovery.** Test: edits survive reload after autosave and an interrupted draft can be recovered without overwriting the last valid project.
- [x] **Checkpoint playtests and selected entry points.** Editor playtests now start from the selected room entry by default or a selected checkpoint spawn, while preserving authored project data. Test: playtest starts at the selected spawn/checkpoint and does not mutate the editor project.
- [ ] **Reachability/content diagnostics.** Test: unreachable rooms, invalid links, missing assets, and unsupported entity data are reported with stable references.

## Phase 7 — Polish and reliability

- [ ] **Sprite animation and state authoring.** Test: animation states transition on configured events and missing frames fail safely.
- [ ] **Parallax and foreground layers.** Test: configured scroll factors remain bounded and foreground ordering is deterministic.
- [ ] **Transitions, particles, and environment effects.** Test: effects clean up after completion, respect reduced-motion settings, and do not affect collision.
- [x] **Save versioning and migration.** Unversioned legacy saves migrate to save schema v1; invalid and future versions fail explicitly, while existing normalization supplies defaults for optional legacy fields.
- [ ] **Performance budgets.** Test: representative maximum rooms/entities complete update/render work within a documented budget.
- [ ] **Keyboard, gamepad, and screen-size acceptance.** Test: deterministic browser acceptance covers supported input modes, narrow/wide viewports, and focus loss.
- [ ] **Malformed project and missing-asset diagnostics.** Test: invalid data is rejected with a field path and the previously loaded project remains intact.
- [ ] **Regression fixtures and compatibility.** Test: the retained top-down controller and unversioned legacy levels continue passing their existing migration/runtime fixtures.

## Test policy

Every checked roadmap item must land with its named unit/integration coverage in `tests/project.test.js` or a focused test module. Schema changes require both rejection tests and normalization/round-trip tests. Gameplay changes require deterministic runtime tests; sample-room additions require project validation, stable-ID checks, and a playable route test. Do not mark an item complete based only on visual inspection.
