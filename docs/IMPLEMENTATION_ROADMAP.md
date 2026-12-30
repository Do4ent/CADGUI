# BendCore CAD Pro — staged implementation roadmap

Seven of eight roadmap packages have passed acceptance for their documented scope (87.5%). All ten reuse milestones have passed (100%). P1-07 remains open. These counts track deliveries. The [Project Completion Specification](PROJECT_COMPLETION_SPEC.md) separately estimates product maturity by weighted capability and records its assessment date.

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

### P1-06 — Feature history and property editing [VERIFIED FOR DOCUMENTED SCOPE]
- Linked extrusion, revolution, sketch cuts, fusion, body intersection and body subtraction share atomic source/BRep rebuild and scene Undo/Redo. Independent extrusions and revolutions can be repositioned relative to each other. Native schema 30 stores mixed root order, while documents without a stored preference rebuild extrusions before revolutions. See the [body boolean implementation](implementation/BODY_BOOLEAN_PLAN.md) and [unified history PR](https://github.com/Do4ent/CADGUI/pull/44).
- Schema 31 adds an optional order across all five feature kinds. Graphlib tracks producers and consumers. TinyQueue prioritizes ready operations by the saved order. A unified reset restores the stored group preferences. Older documents retain their previous dispatch sequence.
- The history panel can suppress and resume a leaf operation or a closed dependent branch. Branch commands preserve result identity and presentation, and reject a branch containing an already suppressed operation. Grouped suppression is stored in native schema 14. See [PR #51](https://github.com/Do4ent/CADGUI/pull/51).
- Adjacent independent cuts, fusions, and body boolean operations can exchange rebuild positions. They can share inputs or use separate bodies. Dependent or suppressed operations cannot exchange places. Undo/Redo and native schema 28 preserve the order. The reset command restores type and dependency priority using the current per-type arrays and rejects a reset that would change the relative position of a suppressed operation. A move can place an operation immediately before or after a selected target in a single rebuild, while preserving dependency order and the position of suppressed operations. Schema 31 also supports interleaving independent root and derived operations. General naming of arbitrary topology remains open.
- OCCT WASM 5.27 supplies indexed mesh-to-face mapping for planar assembly picks. Loading a 5.15 document preserves its BREP bytes and updates the kernel version and saved workspace fingerprint. Indices remain local to the inspected shape. The Boolean inspector replays one fusion, body subtraction or intersection and requires an exact match to the stored output BREP. Indexed OCCT history maps both operands’ faces and edges to unchanged, modified, split, merged, deleted or unconfirmed results. For direct extrusion inputs it derives semantic cap, polygon wall and unique adjacent-face edge keys. Numeric positions alone cannot identify elements across rebuilds. Chain inspection follows named extrusion faces and edges through the selected Boolean ancestors. It validates each intermediate BREP, retains all confirmed split targets and flags missing evidence. The inspector is read-only. Sketch rebuilds now use this history to update planar assembly mates when an extrusion cap or polygon wall has one verified continuation in both snapshots. Relative poses and snapshot digests change in the same undo step as the geometry. Split supports require explicit selection from verified planar continuations for each affected mate. Cancellation discards all staged changes. Merged, ambiguous, lost and unsupported faces block the edit. Sketch cuts replay the same region tool and signed placement used during rebuild, including cuts anchored to extrusion caps. Surviving target faces and edges retain their names through mixed chains. A blind pocket floor has a separate key based on the cut and cutter sketch. The kernel identifies the signed end plane of the tool before mapping its face through indexed history. Depth changes preserve planar mates on the floor. A missing floor or replaced sketch blocks the rebind. Straight cutter segments now identify planar walls on outer and inner contours by sketch, endpoint and mixed-segment IDs. The mapping checks the untrimmed tool center and normal before following OCCT history. Unique wall-to-wall and wall-to-floor edges use the pair of supporting face keys and follow indexed history through downstream operations. Opening edges are identified from indexed adjacency on the Boolean result. A blind rectangular pocket has four floor edges, four corners and four opening edges. Through cuts distinguish both rims. Curved cutter walls remain outside this path. Linked edge modifiers can consume unambiguous named edges.
- Direct polygon extrusions expose outer rim and corner keys using indexed OCCT edge-to-face adjacency. Schema 35 permits a linked fillet or chamfer on the extrusion itself. The inspector and rebuild share the same pair-of-faces naming rule as Boolean inputs. A changed BREP or non-unique pair blocks the edit. Multiple modifiers of one source share its inspection within a rebuild.
- The history inspector resolves initial and terminal planar caps of a source-linked sketch extrusion from its operation ID and cap role. It rechecks both signed supports against the current OCCT BREP after rebuild and reports missing or ambiguous caps.
- For closed polygon sketches, the inspector also resolves planar outer walls by extrusion ID, sketch ID and the unordered pair of adjacent point IDs. It uses solved coordinates and the current OCCT face catalog. Missing or ambiguous matches are reported. This inspection does not store a selected wall or use it as a cut support.
- Sketch cuts can use either named cap of a linked extrusion on the same sketch plane. Native schema 29 stores the operation ID and cap role. Rebuild resolves the current cap, preserves the cutter’s in-plane position, and applies the requested inward depth.
- Operation history, editable properties, dependency awareness, reliable undo/redo.
- Exit: state persists and remains consistent across reload and editing. Acceptance covers the supported history graph and named planar references. The native OCCT tests change edge indices, reverse depth and cycle profile vertices. They reject duplicate adjacency and stale snapshots. Browser tests cover split support selection, native reopen, Undo/Redo, stale workspace recovery and import of a 5.15 BREP with its original bytes. Curved cutter walls, arbitrary topology and modifier chaining remain outside this scope.

- Named-edge fillets and symmetric chamfers use OCCT on a single solid. Schema 32 links each terminal result to its source and edge key. History supports size edits, removal and undo. Rebuild and reopen require one unambiguous continuation. Chained modifiers remain open.
- Single-opening shells use OCCT intersection joins and a named start or end cap of an extrusion. Schema 33 records the cap role, thickness and offset direction. History supports editing, undo and removal. Rebuild resolves the opening again when the profile or signed depth changes. The result is terminal. Multiple openings and side-wall selection remain outside this command.
- Schema 34 adds signed draft on one named outer polygon wall. The selected neutral cap fixes the cross-section. Positive angles remove material toward the opposite end. History supports angle and cap edits, undo and removal. Rebuild uses a fresh face catalog for both references and rejects invalid geometry before committing. The result is terminal.

### P1-07 — Workspaces
- [Workspace command plan](WORKSPACE_COMMAND_PLAN.md) lists the proposed sequence, existing entry points and acceptance checks.
- Schema 37 stores editable single-bend sheet parameters. [FreeCAD reference measurements](../tests/sheet-metal/README.md) cover four angles, ANSI K calibration, flat length and DXF bend placement. The kernel also builds an equal-angle two-bend Z-profile and exports its rectangular blank with two bend marks. The Z-profile dialog previews both marks and supports edits. FreeCAD verified the 90° Z-profile blank, both bend centers and formed volume. General unfolding remains open.
- Schema 51 adds [open circular loft and sweep surfaces](reuse/SURFACES.md), parametric length trimming, cylindrical extensions, seam checks and single-shell STEP exchange.
- Schema 50 adds ordered strips with 1–16 parallel signed bends, a persistent folded or flat state and DXF bend marks. The [mixed FreeCAD case](../tests/sheet-metal/README.md#ordered-strip) checks all three bend positions, the flat size and formed volume. Existing single-bend and Z-profile recipes retain their original commands and schemas.
- Schema 36 stores exact tube parameters with BREP. [Single bends and concentric reducers](reuse/TUBES.md) support editing and open reducer skin export. The kernel supports signed planar tube routes. The route dialog edits individual bends and previews the true-width planar path, cut length and volume. The dialog reports the closest nonadjacent sections and dimensions their outside gap in the preview. Contact and violations of the configured minimum are highlighted and blocked before sweeping. Freeform surface editing remains open.
- Select the nearest pair from the clearance dimension or the keyboard-accessible button. Jump to the inlet, arc radius or following straight length. Insert before a bend or move it up and down as a unit with its outgoing straight.
- Documents with Z-profiles or planar tube routes use schema 48. A positive tube clearance requirement raises the document to schema 49. Both recipes are checked against the exact saved BREP during import and recovery. Documents without any extended recipe retain schema 47.
- Editable DXF exchange covers planar circles and arcs, straight dimensions and plain text grids. Compatible export retains static graphics. Native BOM links stay on their original sheet.
- Existing sliders can take a replacement direction from a planar or cylindrical leader face by list or viewport. The original zero pose and bounds survive the edit. A face supplies a direction snapshot even when no new mate pair is available.
- Slider creation and editing support reversing a principal axis, custom vector or direction captured from a plane or cylinder. An edit can be cancelled, undone or redone in one step. Preview and confirmation use the same signed direction. Offset, limits and zero pose stay fixed.
- Slider creation also accepts an analytic cylinder on the leader by diameter or viewport pick. Its axis supplies a direction only. The follower keeps its lateral offset and relative orientation. The existing schema 47 vector stores the direction.
- Slider creation can capture the outward normal of a planar leader face from the exact face list or a viewport pick. The highlighted face supplies a direction only. Its position does not change the zero pose. The direction is stored as a schema 47 vector.
- Schema 47 adds a driven slider with signed travel on a principal or custom leader-local axis. Preview, edit, save, reopen and detach preserve the captured relative orientation. Optional limits include both endpoints. Chromium covers rotated subassemblies and the Ansatz prismatic fixture checks oblique travel.
- Schema 46 extends angular limits to driven hinges on principal, custom and cylinder-derived axes. Create, edit and reopen preserve the interval. Equal bounds hold the angle. Existing hinges keep their full range.
- Schema 45 adds optional angular limits to coaxial mates with a captured rotation axis and pivot. Angular and axial limits can be set or removed independently. Equal angles fix rotation. Older records remain unrestricted in angle unless the user adds limits.
- Schema 44 stores optional axial travel limits on coaxial mates with a captured axis. Creation, editing and import enforce the inclusive interval. A single undo restores the offset, angle and limits. Existing records open without limits.
- Schema 43 adds an editable angle to new coaxial mates. The leader cylinder supplies the point and direction. One undo restores both angle and offset. Older records retain their original degrees of control. Free dragging remains open.
- Schema 42 adds a signed axial offset to new coaxial mates. The original leader axis and zero transform are stored separately from the offset. Creation and editing preview the follower origin. Schema 41 mates retain their locked pose without an inferred axis.
- Schema 41 records a locked coaxial mate between occurrences, including across parent groups. The solver aligns the selected cylinder axes and preserves the axial position of the follower cylinder midpoint. Geometry edits do not refresh this snapshot. Free sliding and spinning remain open.
- Schema 40 adds a signed, nonzero direction vector for a driven hinge. Creation and editing share the same validation and preview. X, Y and Z remain available.
- Hinge creation and editing support reversing a principal, custom or face-derived axis without moving its pivot or changing the angle and limits. An oblique axis through an offset point is checked against an opposite drive in Ansatz.
- A hinge can use the selected planar face’s area centroid as its pivot during creation and editing. Signed offsets in leader-local X, Y and Z follow the selected centroid across face changes. Reversing the normal leaves the point unchanged. Both the offsets and final coordinates must lie within ±1,000,000 mm. Editing one coordinate keeps the other two. Confirmation stores a numeric snapshot.
- Hinge creation and editing can use a planar leader face normal through a separately entered point. The list and viewport use the same OCCT face. Reversing the direction retains the pivot, limits and zero pose.
- Driven hinge creation and editing can capture the axis of an analytic cylinder on the leader. An edit replaces the point and direction together, retaining the zero transform, angle and limits. The diameter list and viewport use the same BREP face index and highlight the selected occurrence. Geometry changes after confirmation do not update the stored point or direction. Associative axis references remain open.
- Schema 39 lets users place the hinge axis through a point in the leader frame, edit the point without resetting the zero pose and preview the result. Schema 38 hinges still rotate about the origin.
- Schema 38 adds a driven hinge about a leader-local principal axis with a live coordinate preview, zero-pose capture, angle edits and pose-preserving detach across parent groups. Free joints and closed chains remain open.
- Fixed mates preview translation and relative orientation in the leader frame. The [Ansatz comparison](../tests/ansatz/README.md) exercises rigid poses, driven hinges, loops and conflicts in a browser worker. The application retains the native placement resolver.
- Linear sketch edits identify conflicting and redundant constraints. The [PlaneGCS worker comparison](../tests/planegcs/README.md) covers native document reopen, directed angles, fixed-arc tangency, equal lengths and movable arc radii. The editor identifies direct dimension conflicts and [contradictions involving projected lengths, equality chains, implicit arc radii, triangles, longer closed chains, angle cycles and tangency](reuse/SKETCH_CONFLICTS.md). General nonlinear conflict isolation remains open.
- Sketch UI, assembly relations UI, drawing layouts/annotations UI, sheet metal and tube workflow scaffolds.
- Exit: every enabled command has a working interaction or is clearly marked unavailable.

### P1-08 — Usability and scale [VERIFIED FOR DOCUMENTED SCOPE]
- [Workspace recovery](reuse/WORKSPACE_RECOVERY.md) covers large multi-tab BREP snapshots, migration from localStorage, a separate backup generation, explicit archive and resume, quota failure and interrupted transactions.
- [Large model checks](../tests/scale/README.md) cover shared indirect mesh indexes, clipped assembly picks and accessible history navigation across 10,000 rows.
- Customizable Ribbon, feedback/status, error recovery, keyboard navigation, large-tree rendering.
- Acceptance covers the Ribbon editor and keyboard focus, recovery status and alert controls, and keyboard navigation with ARIA positions. The Chromium budgets require fewer than 100 mounted rows in a sparse 10,000-node history and under 64 bytes of index buffers per triangle for a 64-occurrence picking fixture. Wall-clock timings are observations on the measured host. Full accessibility certification and arbitrary model sizes remain outside this scope.

### Continuous — Quality gates
- Static tests, functional tests, browser E2E, theme/visual snapshots, invalid-data cases and CI artifacts.
- Update README and documentation after each completed package.

## Reuse-first implementation sequence

These ten milestones refine packages P1-06 through P1-08. P0-01 through P1-06 have passed acceptance within their documented scopes. Each milestone needs integration, tests and a reviewed delivery before its status can change to verified. A library probe alone does not count. See [component assessment and experiments](https://github.com/Do4ent/CADGUI/pull/121).

| Step | Package | Deliverable and first candidate | Acceptance evidence | Status |
| --- | --- | --- | --- | --- |
| 01 | P1-06 | Unified rebuild order using Graphlib and TinyQueue | Interleave independent roots and consumers, reject invalid moves, preserve suppression, Undo/Redo, legacy load and native reopen | [Verified #123](https://github.com/Do4ent/CADGUI/pull/123) |
| 02 | P1-06 | Persistent face and edge references using indexed OCCT history, evaluate occt-wasm 5.27 | Resolve edits and Boolean lineage, report splits, deletions and ambiguity, migrate existing BREP documents safely | Verified for named planar faces and unique edge pairs |
| 03 | P1-06 | Fillet, chamfer, shell and draft using OCCT modifiers | Select valid topology, edit dimensions, rebuild or roll back atomically, verify solids and reopen | Verified for single-edge and single-face commands |
| 04 | P1-07 | Advanced parametric sketch constraints using PlaneGCS | Compare signed dimensions, angles, tangency, degrees of freedom and conflict diagnostics with saved sketches | Verified for the [comparison and direct conflict diagnostics](../tests/planegcs/README.md) |
| 05 | P1-07 | Assembly constraint solver using Ansatz, with OndselSolver as a fallback | Browser worker, rigid mates, driven joints, loops, residuals, conflict handling and legacy placements | Verified for the [browser comparison](../tests/ansatz/README.md) |
| 06 | P1-07 | Extended drawing exchange using dxf-parser and DXF Writer | Round-trip curves, dimensions and supported tables against external fixtures, warn on omissions and preserve BOM semantics | Verified for the [supported DXF subset](../tests/fixtures/dxf/README.md) |
| 07 | P1-07 | Surface modeling and tubing using OCCT loft and sweep | Validate surfaces, section orientation, hollow tube volume, bend path and cut length after edits | Verified for [single bends and circular lofts](reuse/TUBES.md) |
| 08 | P1-07 | Sheet metal and flat patterns using FreeCAD SheetMetal reference parts and OCCT | Verify bend allowances, K-factor, bend marks, measured flat lengths and DXF output | Verified for single bends with a supplied ANSI K-factor |
| 09 | P1-08 | Large assemblies and history trees using three-mesh-bvh and TanStack Virtual | Compare clipped face picks, latency, memory and keyboard navigation on representative models and a 10,000-row tree | Verified for indexed exact meshes and a sparse history tree |
| 10 | P1-08 | Large document recovery using IndexedDB via idb | Recover multiple large BREP tabs, migrate old snapshots and survive quota errors or interrupted transactions | Verified for two BREP tabs and transactional recovery |

## Delivery rules
- Search existing code, installed APIs and upstream solutions before writing new algorithms. Record fit, license, tests and limitations. Reuse or adapt suitable components. Write only the missing parts from scratch when no suitable solution exists.

1. Implement one bounded feature set per commit/PR.
2. Run automated checks; record exact CI run and result.
3. Do not mark an item complete before verification.
4. Keep user data backward compatible; avoid silent destructive migrations.
