# BendCore CAD Pro — staged implementation roadmap

Current whole-project completion, scope denominator and recalculation rules are recorded in [Project Completion Specification](PROJECT_COMPLETION_SPEC.md). The 2026-11-13 snapshot reports approximately 30% completion within a 25–40% confidence range.

Status: started 2026-11-02. Scope: a CAD prototype with a bounded Open CASCADE WASM exact-solid backend, separate legacy display components, and linear/nonlinear sketch constraints with polyline, circle and sector extrusion. The mixed line/arc stage supports connected contours; the inner-contour stage adds up to eight source-linked holes within one outer boundary, without nested islands. Source-linked revolutions add signed local U/V axes and angles; dependent cuts rebuild from their fresh results. This is not a complete parametric CAD system.

The foundational UI, document, drawing, 3D-note and exact-kernel deliveries have progressed beyond the initial prototype. See the delivery records and individual implementation documents for scope and commit-specific verification; older package statuses below are historical acceptance notes. The sketch stage is described in [sketch implementation](SKETCH_IMPLEMENTATION.md); its integration checks must pass before merge. See also [circular sketches](CURVED_SKETCH_IMPLEMENTATION.md) and [mixed line/arc sketches](MIXED_SKETCH_IMPLEMENTATION.md) for bounded capabilities and stage-specific verification gates. [Sketch holes](SKETCH_HOLES_IMPLEMENTATION.md) describes the inner-contour lifecycle and exact region checks.

## Approved UI design contract
- Sharp square corners throughout: border-radius: 0 for dialogs, controls, dropdowns and buttons.
- Compact, flat industrial appearance, 1px separators, consistent spacing; light and dark themes.
- Each parameter label has a meaningful, preferably multicolor SVG technical icon (16–20px), with a text label and accessible explanation. Use the same symbol for the same parameter across workspaces.
- Use a small semantic palette: geometry blue, angular operations orange, materials green, coordinate axes violet, preview cyan, errors red; combine 2–4 colors where helpful. Never rely on color alone.
- Standard dialogs: descriptive title, validated units and inputs, inline errors, Enter/Escape behavior, OK/Cancel and optional Apply. Non-modal panels for commands requiring viewport selection. Preview only where technically supported.
- The approved extrusion mockup is a visual reference, not proof of geometry functionality.

## Work packages and acceptance criteria

### P0-01 — CI baseline and regression stabilization [VERIFIED COMPLETE]
- Verified baseline `920fe95`: [successful CI 41439426314](https://github.com/Do4ent/CADGUI/actions/runs/41439426314).
- Repair failing browser tests and rerun CI.
- Exit: npm test, TypeScript/Vite build and browser tests pass on the same commit.

### P0-02 — Shared dialog and technical icon system [VERIFIED COMPLETE]
- PR #6 implements reusable dialogs, fields and technical icons for primitive commands. PR #96 verifies keyboard operation and captures reviewed normal and invalid dialog states in both themes. Browser assertions enforce a 4.5:1 minimum contrast ratio for normal and inline error text.
- Add reusable typed dialog, parameter field, icon mapping and form validation components.
- Apply square corners and consistent design tokens without disrupting existing docking/ribbon.
- Exit: accessible keyboard behavior, unit tests and visual snapshots in both themes.

### P0-03 — Document lifecycle [VERIFIED COMPLETE]
- [PR #8](https://github.com/Do4ent/CADGUI/pull/8) integrated tabs, schema validation and migration, dirty guards and recovery. Verified on main `e99e9a3` by [CI 47507884289](https://github.com/Do4ent/CADGUI/actions/runs/47507884289).
- New/open/save/export document, multiple document tabs, dirty-state warnings, explicit JSON schema versioning and migration.
- Exit: reopening preserves content; cancel protects unsaved changes; invalid files report errors.

### P0-04 — Selection and visibility [VERIFIED COMPLETE]
- PR #7 integrates multiselection and undoable set actions. The viewport toolbar provides window and crossing box selection for visible prototype components using their projected bounds. Shift adds hits and Ctrl/Cmd toggles them. Browser coverage exercises viewport/tree synchronization and grouped visibility undo.
- Exact BRep body/face selection remains a separate single-selection workflow.
- [PR #98](https://github.com/Do4ent/CADGUI/pull/98) completed the prototype viewport acceptance. Focused geometry, production build, all 84 local suites and [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47536261366) passed on `ca5c694` before merge.
- Ctrl/Shift multi-select, 3D/tree synchronization, box selection, isolate/show/hide on sets.
- Exit: deterministic selection and undoable visibility operations, including E2E tests.

### P0-05 — Parameterized prototype command workflows [VERIFIED COMPLETE]
- PR #6 adds validated create forms. PR #103 combines box, cylinder, and pipe editing for dimensions, position, and XYZ rotation. The pipe editor validates the inner radius against the outer diameter and saves both with the component.
- Delete and Duplicate show the affected prototype components before confirmation. Confirmed edits and bulk operations each use one scene Undo step. Chromium tests cover confirmation, cancellation, invalid parameters, Undo/Redo, and recovery after refresh.
- Create and edit show a fitted wireframe of the valid draft dimensions and orientation. The preview is local to the dialog. Exact CAD previews remain a separate capability.
- Exit verified by the focused Chromium acceptance for prototype commands, including draft preview without early document changes.

### P1-06 — Feature history and property editing [BOUNDED IMPLEMENTATION; ACCEPTANCE IN PROGRESS]
- Linked extrusion, revolution, sketch cuts, fusion, body intersection and body subtraction share atomic source/BRep rebuild and scene Undo/Redo. Independent extrusions and revolutions can be repositioned relative to each other. Native schema 30 stores mixed root order, while documents without a stored preference rebuild extrusions before revolutions. See the [body boolean implementation](implementation/BODY_BOOLEAN_PLAN.md) and [unified history PR](https://github.com/Do4ent/CADGUI/pull/44).
- Schema 31 adds an optional order across all five feature kinds. Graphlib tracks producers and consumers. TinyQueue prioritizes ready operations by the saved order. A unified reset restores the stored group preferences. Older documents retain their previous dispatch sequence.
- The history panel can suppress and resume a leaf operation or a closed dependent branch. Branch commands preserve result identity and presentation, and reject a branch containing an already suppressed operation. Grouped suppression is stored in native schema 14. See [PR #51](https://github.com/Do4ent/CADGUI/pull/51).
- Adjacent independent cuts, fusions, and body boolean operations can exchange rebuild positions. They can share inputs or use separate bodies. Dependent or suppressed operations cannot exchange places. Undo/Redo and native schema 28 preserve the order. The reset command restores type and dependency priority using the current per-type arrays and rejects a reset that would change the relative position of a suppressed operation. A move can place an operation immediately before or after a selected target in a single rebuild, while preserving dependency order and the position of suppressed operations. Interleaving root and derived operations and general persistent topological naming remain open.
- OCCT WASM 5.27 supplies indexed mesh-to-face mapping for planar assembly picks. Loading a 5.15 document preserves its BREP bytes and updates the kernel version and saved workspace fingerprint. Indices remain local to the inspected shape. Operation-spanning edge references and Boolean lineage are still open.
- The history inspector resolves initial and terminal planar caps of a source-linked sketch extrusion from its operation ID and cap role. It rechecks both signed supports against the current OCCT BREP after rebuild and reports missing or ambiguous caps.
- For closed polygon sketches, the inspector also resolves planar outer walls by extrusion ID, sketch ID and the unordered pair of adjacent point IDs. It uses solved coordinates and the current OCCT face catalog. Missing or ambiguous matches are reported. This inspection does not store a selected wall or use it as a cut support.
- Sketch cuts can use either named cap of a linked extrusion on the same sketch plane. Native schema 29 stores the operation ID and cap role. Rebuild resolves the current cap, preserves the cutter’s in-plane position, and applies the requested inward depth.
- Operation history, editable properties, dependency awareness, reliable undo/redo.
- Exit: state persists and remains consistent across reload and editing.

### P1-07 — Workspaces
- Sketch UI, assembly relations UI, drawing layouts/annotations UI, sheet metal and tube workflow scaffolds.
- Exit: every enabled command has a working interaction or is clearly marked unavailable.

### P1-08 — Usability and scale
- Customizable Ribbon, feedback/status, error recovery, keyboard navigation, large-tree rendering.
- Exit: accessibility checks and representative large-model performance budgets.

### Continuous — Quality gates
- Static tests, functional tests, browser E2E, theme/visual snapshots, invalid-data cases and CI artifacts.
- Update README and documentation after each completed package.

## Delivery rules
1. Implement one bounded feature set per commit/PR.
2. Run automated checks; record exact CI run and result.
3. Do not mark an item complete before verification.
4. Keep user data backward compatible; avoid silent destructive migrations.
