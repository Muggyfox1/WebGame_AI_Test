# Metroidvania Feature Roadmap

This roadmap grows the current browser-based, data-driven platformer into a small, authorable metroidvania. It is intentionally incremental: every feature has a concrete automated test target, and content features should be built only after the runtime/data contract they need is covered.

## Delivery order

1. **Movement and room traversal:** improve platforming, checkpoints, gates, map, camera, and backtracking.
2. **Progression and encounters:** add abilities, combat depth, puzzles, and bosses on top of stable room/save contracts.
3. **Player experience:** controls, UI, accessibility, audio, dialogue, and objectives.
4. **Authoring and polish:** build the editor workflows and asset/diagnostic tooling needed to ship larger worlds.

The current vertical slice has platformer movement, buffered jumps, coyote time, variable jump height, Double Jump, projectile combat, patrol/flying/shooter enemies, health, pickups, relay puzzles, breakable doors, persistent checkpoints and room travel, visited-room mapping, and six connected sample rooms. The four `Gym:` scenes provide movement, Double Jump, combat, and checkpoint exercises.

## Phase 1 — Movement and traversal

- [x] **Coyote time.** Test: a buffered jump succeeds inside the configured grace window after leaving a ledge and fails after it expires.
- [x] **Variable-height jump.** Test: releasing jump while rising reduces upward velocity; holding jump does not.
- [ ] **Acceleration, deceleration, and air control.** Test: ground and air movement use their configured rates and never bypass collision.
- [ ] **One-way platforms and drop-through.** Test: the player lands from above, passes upward through the platform, and drops through only on the configured input.
- [ ] **Wall slide and wall jump.** Test: downward speed is capped while pressing into a wall; a valid wall jump applies the expected horizontal and vertical impulse.
- [ ] **Dash / air dash.** Test: dash distance, cooldown, direction, and collision stopping are deterministic; a second dash is rejected until reset.
- [ ] **Ledge grab and climb.** Test: only a valid ledge can be grabbed, and climb resolves to a non-overlapping standing position.
- [ ] **Grapple points.** Test: grapple range/line-of-sight rules are enforced and releasing or hitting an obstruction ends the pull safely.
- [ ] **Swimming and water.** Test: entering/leaving water changes movement parameters and does not change them after a scene transition.
- [ ] **Moving platforms and elevators.** Test: platform motion is bounded and grounded players inherit its displacement without clipping.
- [ ] **Slopes, conveyors, and bounce surfaces.** Test: each configured surface resolves collision and applies only its intended movement effect.

## Phase 2 — World, checkpoints, camera, and mapping

- [x] **Checkpoints and respawn.** Test: touching a checkpoint updates the save contract, death restores its room/position and health, and loading a save restores that checkpoint.
- [x] **Visited-room map.** Test: only visited rooms are shown, the current room is marked, known connections are represented, and visit history survives save/restore.
- [ ] **Checkpoint/save stations.** Test: station interaction saves the correct player/world state and optional healing never exceeds max health.
- [ ] **Ability gates and bidirectional backtracking.** Test: an ability-gated exit rejects entry without the ability and both directions work after unlock without duplicating room state.
- [ ] **Larger rooms and scrolling camera.** Test: camera follows within room bounds, player coordinates remain world-space, and viewport edges do not expose out-of-room content.
- [ ] **Camera locks and room transitions.** Test: a locked camera remains fixed through an encounter and transitions neither duplicate animation loops nor skip the destination spawn.
- [ ] **Map reveal, markers, and unexplored rooms.** Test: discovery rules reveal only permitted nodes; markers and unexplored indicators round-trip through saves.
- [ ] **Hidden rooms and breakable walls.** Test: hidden exits remain undiscoverable until their trigger occurs, then persist consistently on revisits.
- [ ] **Environmental hazards.** Test: each hazard applies configured damage/cooldown and cannot damage through invulnerability or across unrelated rooms.
- [ ] **Water, heat, darkness, and low-gravity zones.** Test: zone entry/exit applies and clears its modifiers, including when the player dies or changes scenes inside a zone.

## Phase 3 — Abilities and progression

- [ ] **Traversal upgrades.** Test: each ability has a stable ID, grants only its specified movement action, and persists across room changes and save/restore.
- [ ] **Ability selection and weapon switching.** Test: selection changes the fired weapon, unavailable weapons cannot be selected, and selection survives restore.
- [ ] **Melee, charge, and area attacks.** Test: hitboxes, charge thresholds, cooldowns, damage, and collision boundaries produce deterministic results.
- [ ] **Health and energy capacity upgrades.** Test: capacity increases persist and current values follow the documented refill policy without exceeding the new maximum.
- [ ] **Keys, lore, and world flags.** Test: unique collectibles cannot be collected twice and their flags unlock only the intended data-authored gates.
- [ ] **Upgrade stations and tutorials.** Test: station eligibility and tutorial completion persist only after the player completes the required interaction.
- [ ] **Optional exploration upgrades.** Test: optional upgrades can be missed, found, and collected without blocking the critical route.
- [ ] **Progression screen.** Test: displayed abilities/milestones match normalized save data and remain correct after save migration.
- [ ] **Death persistence rules.** Test: persistent and reset-on-death flags follow per-feature policy, including checkpoints, pickups, enemies, and opened doors.

## Phase 4 — Combat, enemies, bosses, and puzzles

- [ ] **Reusable enemy states.** Test: idle, patrol, alert, pursue, attack, hurt, and defeated transitions occur only on valid state events.
- [ ] **Enemy variants and drops.** Test: each behavior respects its movement bounds and drops each configured item at most once.
- [ ] **Shielded enemies and weaknesses.** Test: invalid damage types are rejected; the declared weakness damages/stuns the enemy and produces clear state feedback.
- [ ] **Projectile variants and status effects.** Test: charged/area projectiles resolve each target once; stun, burn, and slow expire at their configured times.
- [ ] **Melee hitboxes and combat feedback.** Test: attack windows hit only overlapping targets and damage indicators/knockback report the applied damage.
- [ ] **Hazard-combat interactions.** Test: enemies and players respond to the same hazard according to explicit team/immune rules.
- [ ] **Boss phases and telegraphs.** Test: phase changes occur at configured thresholds, telegraphed attacks resolve after their warning, and boss defeat persists.
- [ ] **Miniboss rewards and shortcuts.** Test: reward and shortcut state are granted once and survive leaving/re-entering the encounter room.
- [ ] **Multi-target switches.** Test: activating a switch updates all and only its validated linked mechanisms.
- [ ] **Timed switches and sequences.** Test: timer expiry resets the intended state; a valid sequence succeeds and invalid ordering cannot bypass it.
- [ ] **Pressure plates and movable-object puzzles.** Test: plate state follows supported object/player weights and movement cannot push objects through solid geometry.
- [ ] **Interactable terminals, signs, and doors.** Test: interaction range, facing/target selection, and unavailable interaction feedback are consistent.
- [ ] **Puzzle hints.** Test: hints progress with puzzle state and never reveal later-stage information before configured conditions.
- [ ] **Built-in event/action vocabulary.** Test: validated actions execute in order, invalid references reject project loading, and arbitrary code in data is never evaluated.
- [ ] **Puzzle persistence and reset rules.** Test: each authored mechanism follows its persistent/reset policy through death, room travel, and reload.

## Phase 5 — Player experience

- [ ] **Remappable keyboard controls.** Test: rebinding changes actions, conflicting bindings are reported, and editable form fields do not trigger gameplay.
- [ ] **Gamepad support.** Test: button/axis mappings produce the same actions as keyboard input, including disconnect and reconnect.
- [ ] **Pause/settings menu.** Test: pause stops simulation and clears held input; resume restarts one loop and settings persist.
- [ ] **Accessibility options.** Test: screen shake, flash intensity, difficulty, and contrast options change their systems without altering save integrity.
- [ ] **Aim assist and projectile aiming.** Test: configured assist respects angle/range limits and never targets through walls.
- [ ] **Health, weapon, ability, and map UI.** Test: UI values match runtime state after collection, damage, switching, pause, and restore.
- [ ] **Objectives and discovery notifications.** Test: notifications fire once for their event and can be dismissed without changing progression flags.
- [ ] **Dialogue and NPC conversations.** Test: dialogue choices invoke only validated actions and conversation progress saves/restores.
- [ ] **Audio controls and gameplay sounds.** Test: volume/mute settings apply to each bus and gameplay events request the expected sound cue.
- [ ] **Localization-ready text.** Test: missing translations use the documented fallback and parameterized strings render safely.
- [ ] **Reduced motion and contrast.** Test: reduced-motion disables specified camera/animation effects and contrast themes meet configured color rules.

## Phase 6 — Editor and content pipeline

- [ ] **Tile painting, erase, fill, and layers.** Test: tools edit the intended layer, undo/redo restores exact tile data, and export/import preserves layers.
- [ ] **Collision layers and shapes.** Test: visual-only tiles do not collide, collision shapes resolve consistently, and invalid layer references fail validation.
- [ ] **Asset catalog and import.** Test: valid assets resolve by stable ID; unsupported/missing assets produce diagnostics and a safe rendering fallback.
- [ ] **Entity templates and instances.** Test: instances inherit defaults, permit validated overrides, and remain stable across template updates.
- [ ] **Checkpoint, hazard, and interaction authoring.** Test: editor placement creates valid bounded entities and engine playtest activates the authored behavior.
- [ ] **Visual event/action editor.** Test: saved actions pass the shared validator and invalid nodes report actionable scene/entity locations.
- [ ] **Scene graph and one-way links.** Test: graph edges reflect door/transition direction and graph edits preserve target IDs.
- [ ] **Camera and collision previews.** Test: previews match runtime bounds and do not mutate authored project data.
- [ ] **Debug overlays.** Test: entity IDs, collision shapes, triggers, and bounds align with runtime coordinates and do not alter simulation.
- [ ] **Autosave, unsaved warnings, and recovery.** Test: edits survive reload after autosave and an interrupted draft can be recovered without overwriting the last valid project.
- [ ] **Checkpoint playtests and selected entry points.** Test: playtest starts at the selected spawn/checkpoint and does not mutate the editor project.
- [ ] **Reachability/content diagnostics.** Test: unreachable rooms, invalid links, missing assets, and unsupported entity data are reported with stable references.

## Phase 7 — Polish and reliability

- [ ] **Sprite animation and state authoring.** Test: animation states transition on configured events and missing frames fail safely.
- [ ] **Parallax and foreground layers.** Test: configured scroll factors remain bounded and foreground ordering is deterministic.
- [ ] **Transitions, particles, and environment effects.** Test: effects clean up after completion, respect reduced-motion settings, and do not affect collision.
- [ ] **Save versioning and migration.** Test: every supported prior save migrates to the current schema; malformed/future saves return a clear error without partial state changes.
- [ ] **Performance budgets.** Test: representative maximum rooms/entities complete update/render work within a documented budget.
- [ ] **Keyboard, gamepad, and screen-size acceptance.** Test: deterministic browser acceptance covers supported input modes, narrow/wide viewports, and focus loss.
- [ ] **Malformed project and missing-asset diagnostics.** Test: invalid data is rejected with a field path and the previously loaded project remains intact.
- [ ] **Regression fixtures and compatibility.** Test: the retained top-down controller and unversioned legacy levels continue passing their existing migration/runtime fixtures.

## Test policy

Every checked roadmap item must land with its named unit/integration coverage in `tests/project.test.js` or a focused test module. Schema changes require both rejection tests and normalization/round-trip tests. Gameplay changes require deterministic runtime tests; sample-room additions require project validation, stable-ID checks, and a playable route test. Do not mark an item complete based only on visual inspection.
