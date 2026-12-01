# Copilot instructions

## Project shape

Emberfall is a dependency-free browser game and room editor written as native JavaScript ES modules. `index.html` is a launcher; the two applications are `editor/index.html` and `engine/index.html`. Serve the repository over HTTP when running either page (for example, `python3 -m http.server 8000` from the repository root).

- `editor/app.js` bootstraps the editor page; `editor/editor.js` owns editor state, canvas gestures, project/scene editing, undo/redo, and import/export; `editor/canvasRenderer.js` and `editor/worldGraphRenderer.js` own canvas/world-map drawing. The editor edits project data, validates changes, saves drafts in local storage, and hands playtests to the engine through the `editor-playtest-level` local-storage key.
- `engine/app.js` bootstraps the engine page and browser controls; `engine/engine.js` owns scene loading, the animation loop, collision and movement, entity simulation, room transitions, and runtime saves; `engine/rendering/runtimeRenderer.js` owns runtime canvas drawing. `engine/index.html` provides the static browser controls and loads sample, imported, or editor playtest data.
- `engine/controllers/` contains the interchangeable top-down and platformer input/movement controllers. Keep controller-specific movement behavior in the controller; the engine coordinates shared runtime behavior.
- `shared/levelSchema.js` validates and normalizes individual room/level data. `shared/projectSchema.js` handles versioned multi-scene projects, legacy single-level migration, cross-scene references, and runtime-save data. `shared/sampleGameData.js` supplies fresh copies of test and demo fixtures.

Authored project/level data and runtime progress are separate contracts. Scene state, acquired abilities, and persistent world flags belong in runtime-save data, not in the authored room definitions. Scene doors and overlap transitions reference stable scene and entry-point IDs.

## Data and code conventions

- Keep browser code as native ES modules with relative imports; there is no bundler or package-based build step.
- The version-1 level and project schemas are shared by editor, engine, imports, and tests. Update the schema validation/normalization and its tests when changing a data contract. Validators return arrays of error messages; normalizers reject invalid project data with an error.
- Preserve stable IDs for projects, scenes, entry points, and entities. Validate references when projects are loaded; do not silently redirect missing targets.
- The editor applies edits to its project/level model and validates before accepting them. Keep editor interactions and engine loading aligned with the same shared data contracts.
- Sample fixture getters return deep copies; use them when a test needs mutable sample data.

## Build, test, and lint

There is no configured build or lint command. Tests use Node's built-in test runner and need no package install:

```sh
node --test tests/project.test.js
```

Run one test (or a group of tests) by matching its test-name text:

```sh
node --test --test-name-pattern="platformer controller" tests/project.test.js
```

The tests exercise schemas, the editor, and the engine in Node. Browser behavior can be checked by serving the repository over HTTP and opening the editor or engine page.
