# Autonomous delivery checkpoint

Updated 2026-11-22. Verify branches, commits, and CI before resuming.

## Verified baseline

- Main `d241cee` includes exact-body occurrences and fixed mates through [PR #56](https://github.com/Do4ent/CADGUI/pull/56). It passed 70 local check suites, the production build, and [main CI](https://github.com/Do4ent/CADGUI/actions/runs/45005148769).
- [PR #57](https://github.com/Do4ent/CADGUI/pull/57) records the shipped assembly and modeling-history workflows. Merged as `3491fdc` after [successful CI](https://github.com/Do4ent/CADGUI/actions/runs/45005710735).

## Nested subassemblies

- [PR #58](https://github.com/Do4ent/CADGUI/pull/58), branch `feat/nested-subassemblies`, worktree `/tmp/wt-nested`, passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45006236429) at `b6b8575` and merged as `2708f8e`.
- The stage adds named groups, local transforms and occurrence paths in native schema v17. Reparenting preserves the world transform. Fixed mates apply to root occurrences. The viewport uses world transforms and the local values are retained in the document.
- Independent review checked cyclic and missing parents, identifier collisions, migration, history, viewport wiring and 1,000 rotated reparenting scenarios. The PR passed 70 local suites, the production build and 11 focused Chromium tests.

## Fixed mates inside subassemblies

- [PR #59](https://github.com/Do4ent/CADGUI/pull/59), branch `feat/nested-fixed-mates`, worktree `/tmp/wt-nested-fixed-mates`, head `1b03800`. It passed [full CI](https://github.com/Do4ent/CADGUI/actions/runs/45008262772) and merged as `7503e7e`.
- The mate solver supports same-parent occurrences. Relative transforms remain local to the shared parent and move with the whole subassembly. Native schema v18 distinguishes documents with nested mates.
- The production build, 70 local suites and 12 focused Chromium tests passed. Independent checks exercised 128 rotated nested chains, no-jump attachment, source removal and invalid cross-parent endpoints.

## Fixed mates across subassemblies

- [PR #60](https://github.com/Do4ent/CADGUI/pull/60), branch `feat/cross-parent-fixed-mates`, worktree `/tmp/wt-cross-fixed-mates`, head `41475d5`. It passed [full CI](https://github.com/Do4ent/CADGUI/actions/runs/45027156645) and merged as `1d6804c`.
- Cross-parent mates store the leader-relative rigid transform and solve the follower in world coordinates. Detach or leader removal converts that solved pose to the follower’s own parent frame. Native schema v19 adds cross-parent endpoints.
- All 70 local suites, the production build and 13 focused Chromium tests passed. The document suite covered schema v18 compatibility, boundary detach and prune, and atomic rejection. Independent checks passed 128 rotated chains with parent motion and cycle rejection.

## Distance mates and product completion

- [PR #61](https://github.com/Do4ent/CADGUI/pull/61) at `eeac1ef` updates the v1 product completion ledger. The same nine packages and weights yield 41.25%, published as approximately 40% (35–45%). It passed [same-head CI](https://github.com/Do4ent/CADGUI/actions/runs/45030354838) and merged as `e86ee40`.
- [PR #62](https://github.com/Do4ent/CADGUI/pull/62), branch `feat/distance-mate`, worktree `/tmp/wt-distance-mate`, head `28ac6f3`. It passed [full CI](https://github.com/Do4ent/CADGUI/actions/runs/45030357398) and merged as `58e130c`.
- The new mate drives distance between occurrence origins along the captured bearing and maintains relative orientation. It supports edit, detach, Undo and schema v20 persistence. The assembly maturity tier remains 50% while broader geometric mates and BOM are pending.
- 70 local suites, the production build, 14 focused Chromium tests, 128 independent mixed distance/fixed chains, and all 224 PR browser tests passed.

## Angular mates

- [PR #63](https://github.com/Do4ent/CADGUI/pull/63), branch `feat/angular-mate`, worktree `/tmp/wt-angle-mate`, head `80bac51`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45037427069) and merged as `0b25f93`.
- Set a signed heading within ±180° about the leader’s local +Z using the projected follower +X. Heading changes retain the captured tilt and roll and the leader-local offset. Singular projections are rejected. Native schema v21 preserves the mate.
- Focused solver and document tests and 128 independent cross-parent angular/distance chains passed. The production build, all 70 local suites and 15 focused Chromium tests passed. The overall readiness estimate remains 41.25%, published as about 40%.

## Snapshot-bound planar face references

- [PR #64](https://github.com/Do4ent/CADGUI/pull/64), branch `feat/planar-face-references`, worktree `/tmp/wt-planar-reference`, head `ceb41e9`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45039987435) and merged as `5ab73b4`.
- OCCT returns exact planar surface descriptors. Occurrence references use the source ID, exact snapshot SHA-256 and native face ordinal. Geometry changes mark a reference stale. This foundation has no native schema change and requires a later assembly command to consume the references.
- Kernel checks covered exact box and cylinder geometry, worker provenance and allocation cleanup. Independent review covered rotated face normals and cross-module reference resolution. All 71 local suites, the production build and 13 focused Chromium tests passed. The overall readiness estimate remains approximately 40%.

## Exact planar coincidence mates

- [PR #65](https://github.com/Do4ent/CADGUI/pull/65), branch `feat/planar-coincidence-mates`, worktree `/tmp/wt-planar-mate`, head `c387600`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45059965110) and merged as `570dacf`.
- Exact OCCT face catalogs drive opposite-normal, zero-gap alignment. The solver keeps the in-plane translation of the follower origin and uses the shortest rotation. Schema v22 persists refs and a solved relative pose. Explicit native import verifies the stored face ordinals and pose against OCCT. Workspace recovery checks BRep identity and structure synchronously.
- 128 local rotation samples plus parallel/antiparallel limits passed. Independent review passed 8,192 varied orientations. All 72 local suites, the production build and 16 focused Chromium tests passed. Overall readiness remains approximately 40%.

## Viewport planar face picking

- [PR #66](https://github.com/Do4ent/CADGUI/pull/66), branch `feat/viewport-plane-picking`, worktree `/tmp/wt-viewport-plane-picking`, head `2529eb0`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45062735152) and merged as `36002b1`.
- The mate dialog enters an explicit picking mode. Same-snapshot OCCT native face ordinals are mapped onto rendered mesh ranges, rejecting ambiguous hashes, curved faces and stale occurrence identities. Exact catalog selection is available. Native schema is unchanged.
- Kernel checks passed 1,097 assertions, including creation and inspect paths, planar versus curved geometry and collision rejection. The production build, all 72 local suites, and six focused Chromium tests passed. Overall readiness remains approximately 40%.

## Planar mate draft face highlighting

- [PR #67](https://github.com/Do4ent/CADGUI/pull/67), branch `feat/planar-face-highlights`, worktree `/tmp/wt-planar-highlight`, head `fd9ef3c`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/45182982085) and merged as `6496c3a`.
- The leader and follower faces are distinguished in blue and orange while configuring a planar mate. Exact native face ranges are bound to each occurrence and BRep snapshot, follow viewport clipping, and do not receive raycast hits. Stored documents are unchanged.
- Exact range unit checks passed. The full 72-suite local test run, production build, and seven focused Chromium tests passed. Overall readiness remains approximately 40%.

## Assembly bill of materials

- [PR #68](https://github.com/Do4ent/CADGUI/pull/68) passed [full CI](https://github.com/Do4ent/CADGUI/actions/runs/45186686319) at `4ffc690` and merged as `fb857ff`.
- The assembly workspace aggregates occurrences by source body ID, shows counts per nested placement, and exports CSV. Core and browser tests cover nesting, identical names, CSV quoting, deletion, and Undo. Product readiness remains approximately 40% under the v1 maturity rubric.

## Assembly BOM on a drawing sheet

- [PR #69](https://github.com/Do4ent/CADGUI/pull/69), branch `feat/assembly-bom-drawing`, worktree `/tmp/wt-bom-drawing`, head `6cce638`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46122218488) and merged as `958351d`.
- The drawing command inserts an editable snapshot on the active sheet. It uses the drawing table schema and history, preserves grouped quantities and placements, distinguishes duplicate names, and warns when the table exceeds the sheet.
- All 74 local suites and the production build passed on 637f4ba, identical product code to the final test-only head. Four focused Chromium tests passed with the final E2E scenario. Product readiness remains approximately 40%.

## Drawing positions linked to an assembly BOM

- [PR #70](https://github.com/Do4ent/CADGUI/pull/70), branch `feat/bom-position-balloon-delivery`, worktree `/tmp/wt-bom-balloons-resume`, head `acf9dab`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46172848253) and merged as `e827adc`.
- A position balloon refers to the BOM table and source body row on its own sheet. Native schema v23 stores the link. It is independent of the balloon pose and resolves to `?` if the source table is deleted. DXF exports the resolved current number as static text.
- Production build, focused model and DXF tests, and the new Chromium workflow passed. Overall product readiness remains approximately 40%.

## Refreshing drawing BOM snapshots

- [PR #71](https://github.com/Do4ent/CADGUI/pull/71), branch `feat/refresh-drawing-bom`, worktree `/tmp/wt-refresh-drawing-bom`, head `896000e`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46176995238) and merged as `0f59feb`.
- Explicit refresh preserves table identity, placement, format and the relative order of retained parts. It regenerates cells after confirmation and updates the positions resolved from surviving source IDs. Empty snapshots are valid and removed links show `?`. Refresh is one drawing history operation.
- Core tests and the initial targeted Chromium suite passed. The exact head passed the build, 76 local suites and four focused Chromium tests. Product readiness remains approximately 40%.

## Orthographic assembly drawing views

- [PR #72](https://github.com/Do4ent/CADGUI/pull/72), branch `feat/assembly-orthographic-view`, worktree `/tmp/wt-assembly-orthographic`, head `bd69a98`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46260591767) and merged as `321a12a`.
- Front, top and right projections use tessellated OCCT edges from actual occurrence geometry and solved world placements. Native schema v24 persists a view snapshot, orientation, scale, and source document identity. Explicit refresh updates the selected view from the active assembly and participates in drawing Undo.
- Pure projection checks, 78 local suites, the production build and four targeted Chromium tests passed. Hidden-line removal and face fills are outside this first drawing view delivery. Overall product readiness remains approximately 40%.

## Removing hidden edges from assembly drawing views

- [PR #73](https://github.com/Do4ent/CADGUI/pull/73), branch `feat/assembly-view-hidden-edges`, worktree `/tmp/wt-assembly-hidden`, head `8c77756`. It passed [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46297736249) and merged as `8a9d3d2`.
- The optional mode removes the covered intervals of projected edges using tessellated triangle depth. It retains equal-depth edges, fails explicitly on complexity overflow, keeps the legacy all-edges default, and persists the selection in schema v25.
- Pure and actual OCCT tests covered partial/complete overlap, foreground outlines and far-depth translation invariance. All 79 local suites, production build and four focused Chromium tests passed. Product readiness remains approximately 40%.

## Dashed hidden edges in assembly views

- [PR #74](https://github.com/Do4ent/CADGUI/pull/74), branch `feat/assembly-view-dashed-hidden-edges`, updated head `59ac3b3`, worktree `/tmp/wt-pr74-read`. The original [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/46301903211) failed in browser acceptance on `c5a440d`.
- Reproduced the browser failure on the original production build. Dashed output included a whole rear segment underneath partially visible collinear solid coverage. The updated head subtracts visible coverage from hidden intervals. The original browser assertion is unchanged.
- Production build, all 80 local check suites, three targeted Chromium tests, and exact OCCT and DXF checks passed on the updated head. The complete workflow was dispatched for the fixed head in [CI run 46931160032](https://github.com/Do4ent/CADGUI/actions/runs/46931160032). It passed and PR #74 merged as `9aa8da8`. Overall product readiness remains approximately 40%.

## Assembly view edge dimensions

- [PR #75](https://github.com/Do4ent/CADGUI/pull/75), branch `feat/assembly-drawing-edge-dimension`, worktree `/tmp/wt-assembly-dimension`, head `7981846`.
- A drawing dimension refers to the view, projection direction and a unique pair of unscaled projected endpoints. It resolves the segment after reopen or an unchanged refresh. Dragging, scale and rotation preserve the measurement. Removed or changed segments become visibly unresolved. The value is the projected model length, with drawing placement calculated in paper units.
- Native schema v27, rotated and scaled geometry, and DXF tests passed in focused checks. Production build, 81 local suites and targeted Chromium passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/46934309745) passed and PR #75 merged as `2bbe9f8`. Overall product readiness remains approximately 40%.

## Relinking assembly edge dimensions

- [PR #76](https://github.com/Do4ent/CADGUI/pull/76), branch `feat/relink-assembly-edge-dimension`, worktree `/tmp/wt-assembly-dim-relink`, head `61cc9b5`.
- Relink an existing assembly edge dimension by choosing a new visible edge on its own sheet. The edit retains the dimension ID, formatting and signed offset; it updates the source and broken-label fallback position. Cancelling leaves the drawing unchanged. No native schema bump.
- Focused native tests, all 82 local suites, production build and three Chromium tests passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/46936602052) passed on the exact head and PR #76 merged as `110a8b5`. Overall product readiness remains approximately 40%.


## Actionable drawing diagnostics for assembly edge dimensions

- [PR #77](https://github.com/Do4ent/CADGUI/pull/77), branch `feat/actionable-assembly-edge-diagnostics`, worktree `/tmp/wt-assembly-edge-diagnostics`, head `61a6253`.
- The drawing report identifies a broken edge dimension and its sheet. The operator can select the dimension or start relinking from the report, including on an inactive sheet. A successful relink clears the issue. All 83 local suites, the production build and all three targeted Chromium scenarios passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/46948727664) passed on the exact head. PR #77 merged as `6a1b9e3`. Overall product readiness remains approximately 40%.


## Live assembly edge dimension diagnostics

- Started from `6a1b9e3`. Implementation branch `feat/live-assembly-edge-diagnostics` in `/tmp/wt-live-assembly-edge-diagnostics`. Browser tests branch `qa/live-assembly-edge-diagnostics` in `/tmp/wt-live-edge-diagnostics-qa`.
- [PR #78](https://github.com/Do4ent/CADGUI/pull/78), head `12ecbd9`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47028084980) passed on the exact head. PR #78 merged as `ebffd07`. All 83 local suites, the production build and three targeted Chromium scenarios passed on this head.
- After running the drawing check once, discover lost edge references on future edits, update the existing report as links resolve, and verify Undo and Redo with an initially clean report. Integrate both worktrees, run build and acceptance, then require full PR CI.


## Live diagnostics for broken BOM positions

- Started from `ebffd07`, with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47030316084). Implementation branch `feat/live-bom-position-diagnostics` in `/tmp/wt-live-bom-position-diagnostics`. Independent browser acceptance in `/tmp/wt-live-bom-position-qa`.
- [PR #79](https://github.com/Do4ent/CADGUI/pull/79), head `7ae2b8e`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47034224158) passed on the exact head. PR #79 merged as `816aec5`. All 83 local suites, the production build and four targeted Chromium scenarios passed on this head.
- After checking the drawing, identify missing BOM position sources and open the affected balloon on its owning sheet. Verify discovery, restoration via Undo and navigation from another sheet. Integrate and require full PR CI before merging.


## Relinking BOM positions from drawing diagnostics

- Started from `816aec5`. Implementation in `/tmp/wt-relink-bom-position` on `feat/relink-bom-position`; independent browser acceptance in `/tmp/wt-relink-bom-position-qa` on `qa/relink-bom-position`.
- [PR #80](https://github.com/Do4ent/CADGUI/pull/80), head `a810520`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47037814757) passed on the exact head. PR #80 merged as `12c97a5`. All 83 local suites, the production build and four targeted Chromium scenarios passed on this head.
- Choose another row from an eligible BOM table on the affected balloon's own sheet. Preserve the annotation identity, style, and leader. Verify failure guards, cancel and Undo before merge.


## Relinking selected BOM positions from the drawing sheet

- Started from `12c97a5`, verified by [main CI](https://github.com/Do4ent/CADGUI/actions/runs/47040030235).
- [PR #81](https://github.com/Do4ent/CADGUI/pull/81), head `6b9624a`, branch `feat/direct-bom-position-relink` in `/tmp/wt-direct-bom-position-relink`; QA in `/tmp/wt-direct-bom-relink-qa`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47070141042) started. [Initial CI](https://github.com/Do4ent/CADGUI/actions/runs/47069782818) failed on the old head. The initial browser test showed a toolbar wrap clipping the placement point; the compact icon control retains the accessible command name. All 83 local suites, the production build and five targeted Chromium scenarios passed on this head.
- [CI on the compact-toolbar fix](https://github.com/Do4ent/CADGUI/actions/runs/47070141042) stopped at the 25-minute job limit, during browser tests at 96% completion. Workflow-only head `1ee7556` raises the limit to 35 minutes with the same test suite. [Final full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47074374167) passed on the exact head. PR #81 merged as `4551fef`.
- Offer the existing BOM row picker for a single selected unlocked balloon, including a resolved balloon. Verify scoped row selection, cancel, same-row no-op, saved references and Undo/Redo in independent browser acceptance.


## Selecting BOM balloons by table row

- Started from `4551fef` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47078149478).
- [PR #82](https://github.com/Do4ent/CADGUI/pull/82), head `d42a669`, branch `feat/select-bom-row-balloons` in `/tmp/wt-select-bom-row-balloons`; QA in `/tmp/wt-select-bom-row-balloons-qa`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47100562567) passed on the exact head. PR #82 merged as `a410ae2`. Production build, 83 local suites, and three targeted Chromium scenarios passed. The first two CI runs were superseded by test-only fixture fixes.
- With one BOM table selected, open the row picker and select visible balloons linked to that table and source row on the current sheet. Verify distinct tables, empty matches and drawing history in browser acceptance.


## Finding a source BOM row from its drawing balloon

- Started from `a410ae2` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47104481896).
- [PR #83](https://github.com/Do4ent/CADGUI/pull/83), head `10eedee`, branch `feat/go-to-bom-position-source` in `/tmp/wt-go-to-bom-position-source`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47123046325) passed on the exact head. PR #83 merged as `35c4e81`. Production build, 83 local suites and three targeted Chromium scenarios passed.
- For a selected balloon, locate its exact source table and part row by saved IDs. Verify distinct tables, unavailable links, and selection-only navigation in browser acceptance.


## Selecting all resolved positions of a drawing BOM table

- Started from `35c4e81` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47126377406).
- [PR #84](https://github.com/Do4ent/CADGUI/pull/84), head `e383bb2`, branch `feat/select-all-bom-table-positions` in `/tmp/wt-select-all-bom-table-positions`, QA in `/tmp/wt-select-all-bom-balloons-qa`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47154897548) passed on the exact head. PR #84 merged as `121d430`. Production build, 83 local suites, and three targeted Chromium scenarios passed. The updated case with a literal source ID of all also passed.
- Extend the existing selection picker to all rows of the selected table. Verify visible resolved links, exclusion of other tables and broken or hidden positions, and no Undo transaction.


## Checking drawing BOM marker coverage

- Started from `121d430` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47159141470).
- [PR #85](https://github.com/Do4ent/CADGUI/pull/85), head `92ae925`, implementation in `/tmp/wt-bom-position-coverage`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47192636371) failed on five existing BOM placement scenarios. Move the coverage command away from the toolbar and rerun all five before merge. Production build, 83 local suites, three targeted Chromium scenarios and keyboard scrolling with 60 rows passed.
- Final head `564044b` moves the command to the left toolbox, preserving toolbar height. [Full PR CI retry](https://github.com/Do4ent/CADGUI/actions/runs/47196297447) passed on the exact head. PR #85 merged as `86a2bda`. Exact production build, 83 suites and all six targeted Playwright Chromium tests passed (including the five regressions).
- For a selected BOM table, list each saved row and count its visible linked positions. Verify zero counts, hidden and broken positions, distinct tables, and no drawing history change.


## Exporting drawing BOM marker coverage to CSV

- Started from `86a2bda` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47199514972).
- [PR #86](https://github.com/Do4ent/CADGUI/pull/86), head `db8631a`. Production build, all 83 local suites and four Playwright Chromium scenarios passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47274755986) passed on the exact head. PR #86 merged as `cd679d8`.
- Export the displayed saved table cells and visible marker counts as UTF-8 CSV without editing the drawing. Verify quotes, commas, multiline cells and zero counts in Chromium.


## Filtering BOM coverage to rows with zero visible markers

- Started from `cd679d8`, merged after [green PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47274755986).
- [PR #87](https://github.com/Do4ent/CADGUI/pull/87), head `092e3d9`. Build, 83 local suites and four Chromium tests passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47279076642) passed on the exact head. PR #87 merged as `98e4b1b`.
- Add a zero-count filter to the read-only drawing coverage report. Verify default reset, filtered CSV parity and no changes to drawing data or Undo.


## Placing a BOM balloon directly from its coverage row

- Started from `98e4b1b` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47281560235).
- [PR #88](https://github.com/Do4ent/CADGUI/pull/88), head `e8c28f9`. Exact build, 83 local suites, and five bundled Chromium scenarios passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47300261103) passed on the exact head. PR #88 merged as `a767f2e`.
- Start the existing paper placement flow from an exact saved row in coverage. Verify cancellation, one Undo on placement, filtered counts and unchanged CSV columns.


## Selecting linked balloons from a coverage row

- Started from `a767f2e` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47303215813).
- [PR #89](https://github.com/Do4ent/CADGUI/pull/89), head `0c166c0`. Production build, 83 local suites, and five bundled Chromium tests passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47335995300) passed on the exact head. PR #89 merged as `b7ffa35`.
- Select the exact visible markers counted in a saved BOM row directly from coverage. Verify eligibility, focus, zero-count controls, and unchanged document history and CSV data.


## Sorting drawing BOM coverage by visible position count

- Started from `b7ffa35`, merged after [green PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47335995300).
- [PR #90](https://github.com/Do4ent/CADGUI/pull/90), head `ab877a2`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47342000870) passed on the exact head after explicitly labeling the sort control and updating the test locator. PR #90 merged as `bfad6a5`. Exact production build, 83 local suites and four bundled Chromium scenarios passed.
- Add ascending and descending count sorting while preserving saved order for ties. Verify default order, filtered CSV ordering, and unchanged drawing data and history.


## Searching drawing BOM coverage rows

- Started from `bfad6a5`, merged after [green PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47342000870).
- [PR #91](https://github.com/Do4ent/CADGUI/pull/91), head `4378df3`. Production build, 83 local suites, and four bundled Chromium scenarios passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47346149190) passed on the exact head. PR #91 merged as `d3904a0`.
- Add search by saved position and part name. Verify case and whitespace handling, sort/filter composition, CSV parity and no history change.
- Delivery summaries state the completed feature's section and count the numbered roadmap packages separately from the weighted maturity score. Continuous QA is ongoing and excluded from the numbered package count.


## Selecting markers for all shown BOM coverage rows

- Started from `d3904a0` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47350245986).
- [PR #92](https://github.com/Do4ent/CADGUI/pull/92) head `731d627` passed the production build, all 83 local suites and [full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47375800708). Merged as `fbfd7f4`.
- Select visible marker entities for the exact table and the rows shown after search and filter. Verify zero-result guarding, keyboard focus and no drawing-history mutation.


## Filtering drawing BOM coverage to rows with multiple visible positions

- Started from `fbfd7f4` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47406123138).
- [PR #93](https://github.com/Do4ent/CADGUI/pull/93), head `fb5977f`. Production build, 83 local suites, and four bundled Chromium scenarios passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47408926563) passed on the exact head. PR #93 merged as `62bb6af`.
- Add a filter for at least two visible markers per saved row. Verify mutual exclusion with the zero marker filter, CSV parity, and unchanged drawing data and Undo.


## Placing balloons for shown BOM rows without visible positions

- Started from `62bb6af` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47412991906).
- [PR #94](https://github.com/Do4ent/CADGUI/pull/94), head `a18769d`. Production build, 83 local suites, four targeted Chromium scenarios and final mid-queue Undo check passed. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47423335721) attempt 1 failed on the existing final native JSON download assertion (248 browser scenarios passed). Attempt 2 passed on the same head. PR #94 merged as `3327823`.
- Queue eligible rows in the displayed order and place one marker per paper click. Verify same-table links, separate Undo steps and cancellation of remaining placements.


## Skipping a row during sequential BOM placement

- Started from `3327823`, merged after successful PR CI. The subsequent [main CI](https://github.com/Do4ent/CADGUI/actions/runs/47429773255) failed during the browser step and its retry hit the same native JSON download timeout.
- [PR #95](https://github.com/Do4ent/CADGUI/pull/95), head `a038bac`. [Full PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47504916512) failed on the native JSON download timeout after 248 browser tests passed. Exact build, 83 local suites and four bundled Chromium scenarios passed.
- Fixed head `1dc4366` defers revocation of the native JSON blob URL to allow the browser to start downloading. [Full PR CI retry](https://github.com/Do4ent/CADGUI/actions/runs/47506298045) passed on the exact head. PR #95 merged as `e99e9a3`. Exact build, 83 local suites and 12 bundled Chromium checks passed, including four repeats of the coverage save case.
- Skip a queued row without editing the drawing, continue to the next row and terminate after skipping the last. Verify focus, mixed skip/place Undo and no-op history.


## Closing partially accepted roadmap packages

- Started from `e99e9a3` after [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47507884289).
- P0-02: complete both-theme visual acceptance for shared dialogs. P0-04: implement and accept viewport drag-box selection. P0-05: verify actual documented edit/transform workflows and address remaining gaps.
- Parallel PRs under review: [P0-02 dialog themes #96](https://github.com/Do4ent/CADGUI/pull/96), [P0-03 documents #100](https://github.com/Do4ent/CADGUI/pull/100), [P0-04 3D selection #98](https://github.com/Do4ent/CADGUI/pull/98), [P0-05 confirmed edits #97](https://github.com/Do4ent/CADGUI/pull/97) and [persistent pipe bore #99](https://github.com/Do4ent/CADGUI/pull/99). Prototype rotation is being implemented on an isolated branch based on the edit work. Resolve shared main.tsx edits in integration order and rerun affected CI.
- P0-04 runtime [PR #98](https://github.com/Do4ent/CADGUI/pull/98) passed 84 local suites, build and [full CI](https://github.com/Do4ent/CADGUI/actions/runs/47536261366), then merged as `54d70d4`. Closure-only roadmap [PR #101](https://github.com/Do4ent/CADGUI/pull/101) awaits [CI](https://github.com/Do4ent/CADGUI/actions/runs/47570896618).
- P0-02 updated PR #96 head `39f5802` improves dark-theme inline error contrast from 2.69:1 to 5.59:1 (light is 4.73:1) and records reviewed screenshots. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/47571083910) running.
- P0-05 PR #97 head `ef3b513` updates the property edit acceptance after replacing inline size edits. [CI](https://github.com/Do4ent/CADGUI/actions/runs/47571088849) running. PR #99 rebased over merged viewport support as `977334e`; [CI](https://github.com/Do4ent/CADGUI/actions/runs/47570905022) running. Isolated XYZ rotation at `710a3da`, stacked on PR #97.
- P0-03 PR #100 original CI passed the changed import test and failed two preexisting drawing scenarios (edge repair and native download). Same-head retry is active. The failures are being investigated independently, without weakening those tests.
- P0-02, P0-03 and P0-04 are verified complete on main `a6c8d5b`; [PR #96](https://github.com/Do4ent/CADGUI/pull/96), [PR #100](https://github.com/Do4ent/CADGUI/pull/100), and [PR #101](https://github.com/Do4ent/CADGUI/pull/101) merged after successful exact-head CI. Four of eight numbered packages are closed including P0-01.
- P0-05 continues in PRs #97 (edit/translation), #99 (pipe bore) and stacked draft #102 (XYZ rotation). Prior rotation CI passed. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/47573431690) and the last PR #99 CI both reported native JSON download timeout in the previously existing BOM coverage scenario. Investigate independently of P0-05 code, preserve the acceptance checks, and integrate only after green CI.
- Audit P0-03 document lifecycle and P1-06 feature history against the current tree. Keep shared entrypoint edits in distinct regions. Require full CI on each integrated head before marking a roadmap package closed.
- P1-06 bounded sibling reorder Chromium acceptance passed on `a6c8d5b` (Cancel, rebuild order, Undo/Redo, reopen and analytic volume). General reorder and persistent topological naming remain open. P0-05 combined [draft PR #103](https://github.com/Do4ent/CADGUI/pull/103) includes edit, pipe and rotation; confirmed duplicate and delete are being integrated.


- Hosted instrumentation [run 47612072695](https://github.com/Do4ent/CADGUI/actions/runs/47612072695) traced a trusted save click and actual detached anchor click, followed by no browser download event. [PR #105](https://github.com/Do4ent/CADGUI/pull/105) attaches the link to the DOM until cleanup. Tests keep the same download assertions.
- Combined [PR #103](https://github.com/Do4ent/CADGUI/pull/103) head `256821b` includes the save fix and both confirmation commits; [full CI](https://github.com/Do4ent/CADGUI/actions/runs/47637854135) started. Initial combined CI passed 254 browser cases and failed only the native download. An isolated prototype dialog preview is being developed to cover the remaining preview workflow. Exact CAD previews remain a separate capability.
- Prototype preview [PR #106](https://github.com/Do4ent/CADGUI/pull/106) head `884aece` passed production build and all three Playwright 1.65.3 cases. Integrating into #103 for a combined gate. P1-06 [PR #107](https://github.com/Do4ent/CADGUI/pull/107) head `ae8ffe6` adds adjacent independent reorder across disjoint inputs; production build and 93 OCCT checks passed, [full CI](https://github.com/Do4ent/CADGUI/actions/runs/47638186155) pending.
- Final combined head `58625e9` includes the validated prototype preview and scoped P0-05 roadmap closure. Build and 85 suites passed. [Final CI](https://github.com/Do4ent/CADGUI/actions/runs/47638403762) passed all 258 Chromium cases; it merged as `5a62841`. P0-05 is verified complete (5 of 8 numbered packages closed). Native save is included in #103. Merge only that head after the full check is green.


## Mixed-type adjacent feature history reorder

- Main `d3135a9` includes [PR #107](https://github.com/Do4ent/CADGUI/pull/107), which allows adjacent safe reordering across independent inputs within one derived operation type. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/47638186155) and [main CI](https://github.com/Do4ent/CADGUI/actions/runs/47640449547) passed.
- [PR #108](https://github.com/Do4ent/CADGUI/pull/108) at `b7723a4`. Production build, native 28 and 116 exact OCCT checks, 85 local suites and all three targeted Chromium cases passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/47666607290) attempt 1 passed 259 Chromium tests including mixed reorder, with the old BOM native JSON download timeout as the only failure. Attempt 2 is running.
- Run independent implementation and Chromium acceptance for persisted cross-type adjacent order. Preserve legacy default, graph dependencies, suppression, deletion and Undo. Keep P1-06 open while broader order/topology remains.
- Native JSON stability experiment [PR #109](https://github.com/Do4ent/CADGUI/pull/109), head `286b76b`, bounds the handoff lifetime and pending URL count. Existing download assertions stay intact. [Candidate CI](https://github.com/Do4ent/CADGUI/actions/runs/47668913362) and [instrumented baseline](https://github.com/Do4ent/CADGUI/actions/runs/47668945194) run independently.
- Chromium 1255 reproduced the built-in 10-download burst limit with attached links and a 60-second Blob lifetime. The scenario failed at download 21. [PR #110](https://github.com/Do4ent/CADGUI/pull/110) adds test pacing without changing assertions. Cherry-picked into #108 as `f329b18` with [full CI](https://github.com/Do4ent/CADGUI/actions/runs/47669380715) passed on the exact head. PR #108 merged as `6110662`. The 60-second product experiment is superseded.


## Resetting custom derived operation order

- Started from `6110662` with [green main CI](https://github.com/Do4ent/CADGUI/actions/runs/47672072962). PR #108 has merged and its revised browser test keeps the download assertions while respecting Chromium's burst rate.
- Reset the mixed-type rebuild preference to the current standard topological schedule. Verify Cancel, actual rebuild, single undo, schema roundtrip and suppression guards.

- [PR #111](https://github.com/Do4ent/CADGUI/pull/111) at `ca5f63c` includes the reset and Chromium coverage. Production build and 141 focused OCCT assertions passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/47752197929) gates the merge. P1-06 remains open for general reorder and persistent topological naming.


## Anchored derived operation moves

- [Reset PR #111](https://github.com/Do4ent/CADGUI/pull/111) initial [CI](https://github.com/Do4ent/CADGUI/actions/runs/47752197929) passed 260 browser tests, with one failure in drawing report dimension relink. QA isolated the wait for the user-visible paper placement prompt. PR #111 head `33a94df` adds the wait. [New full CI](https://github.com/Do4ent/CADGUI/actions/runs/48967345888) gates the merge.
- [Anchored move PR #112](https://github.com/Do4ent/CADGUI/pull/112) at `a3852d7` stacks on #111. Numbered target positions distinguish same-kind operations. Production build, 85 local suites, 170 focused OCCT checks, and 2 targeted Chromium scenarios passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/48967551084) passed on this reviewed head. PR #111 still gates the retarget to main. Local delivery shell monitors PR #111 and retargets #112 once the exact reviewed CI runs pass. If the machine restarts, verify both PRs and their checks directly before resuming the gate.
- After #111 merges, update #112 to main and rerun full CI against the resulting head. Resume via `git fetch origin feat/reset-derived-order feat/anchored-derived-order`. Five of eight roadmap packages are verified complete. P1-06 remains open for other feature families and persistent topological naming.

## Stable extrusion cap references

- [PR #113](https://github.com/Do4ent/CADGUI/pull/113) at `1c97d6e` adds an inspector and stable initial/terminal cap keys for linked sketch extrusions. Native OCCT and exact Playwright 1.65.3/Chromium 1255 acceptance passed. The browser check rebuilt signed depth from 4 to −7 mm, reopened native JSON, resolved both roles, and checked a volume of 42 mm³. Initial CI failed because the SSR harness imported the browser worker module. Head `38e63e8` adds the SSR worker stub, with 86 local check suites passing. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/48968358316) is pending.
- General persistent naming and downstream feature consumers remain open. The cap resolver derives identity from the operation ID and the pair of oriented supports. Exact body schema has no independent provenance for same-ID replacements with coincident supports. After #111 and #112, update the cap branch against current main and require green CI.

## Chief engineer skill and cap-supported cuts

- PR #111 merged at `22a4620`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/48967345888) and [main CI](https://github.com/Do4ent/CADGUI/actions/runs/48969640942) passed.
- PR #112 now targets main at `b21d0d1`, with identical reviewed content and a [new full run](https://github.com/Do4ent/CADGUI/actions/runs/48976183084). PR #113 at `70df063` includes that reviewed order work, resolves the roadmap conflict, and has [combined CI](https://github.com/Do4ent/CADGUI/actions/runs/48976457901). Require successful exact heads and merge #112 before #113.
- [PR #114](https://github.com/Do4ent/CADGUI/pull/114) records the CADGUI engineering skill at `041ae0f` and links it from AGENTS.md. GPT-6.2 Sol was used for explicitly launched specialists. GPT-6.3 Sol was absent from the model catalog. [Skill CI](https://github.com/Do4ent/CADGUI/actions/runs/48976557547) is pending.
- [PR #115](https://github.com/Do4ent/CADGUI/pull/115) at `d86c100` stacks on #113 and implements schema 29 named sketch cut supports. The cap is resolved on fresh extrusion geometry, with tangential position retained and positive depth directed inward. Real OCCT verified cavity floors at +8, +12 and −12 mm. Production build and all 87 local suites passed. Chromium verified named end-cap cuts through a signed depth reversal and native reopen. [Hosted CI](https://github.com/Do4ent/CADGUI/actions/runs/48976518870) is pending.
- Resume using `git fetch origin main feat/anchored-derived-order feat/named-extrusion-caps feat/cap-supported-cut docs/cadgui-engineering-skill`. Verify live branch and PR states because temporary worktrees and watchers may disappear after environment restart. Five of eight roadmap packages are complete.

## Cold workspace recovery for named cap cuts

- PR #112 merged at `37295dc` after [green exact-head CI](https://github.com/Do4ent/CADGUI/actions/runs/48976183084). The chief engineer skill PR #114 merged at `24bda94` after [green exact-head CI](https://github.com/Do4ent/CADGUI/actions/runs/48976557547).
- PR #113 merges the `main` revisions, preserving the anchored order and cap descriptions in the roadmap. Current head `7bec6cc`; [full CI](https://github.com/Do4ent/CADGUI/actions/runs/48978800555) gates its merge. [PR #115 stacked CI](https://github.com/Do4ent/CADGUI/actions/runs/48976518870) passed. Update the cap cut branch to main after #113 merges and rerun the gate.
- [PR #116](https://github.com/Do4ent/CADGUI/pull/116) at `45bbeef` stacks on #115 and rebuilds named cap cuts during local workspace recovery. Initial reproduction showed a stale OCCT volume of 393.7168 mm³ where the authoritative sketch required 693.7168 mm³. The corrected production preview regenerated the geometry and persisted it. A rebuild failure keeps both storage generations intact and pauses autosave. [Hosted CI](https://github.com/Do4ent/CADGUI/actions/runs/48979066410) is pending.
- Resume by fetching `main`, `feat/named-extrusion-caps`, `feat/cap-supported-cut`, and `feat/cap-cut-workspace-recovery`. Verify live PR heads and CI runs before using local watchers. Five of eight roadmap packages remain verified complete.

## Handoff on integrated main

- PR #113 merged as `c90f0c2` after [green CI](https://github.com/Do4ent/CADGUI/actions/runs/48978800555). [Main check](https://github.com/Do4ent/CADGUI/actions/runs/48997961958) started.
- PR #115 now targets main at `c63c977`, with [full CI](https://github.com/Do4ent/CADGUI/actions/runs/48997999444). PR #116 targets main at `fcd59b0` and includes that head. Its [full CI](https://github.com/Do4ent/CADGUI/actions/runs/48998027158) passed all 266 Chromium scenarios and it awaits #115. The tested product and E2E files match prior reviewed branches.
- Recovery verification passed: 87 local suites, production build and both targeted Chromium cases, including exact byte preservation of primary and backup on kernel failure. Production build and 11 combined Chromium cases (cap cuts, stale cache rebuild, workspace recovery and resume) passed on exact head `fcd59b0`. [Previous stacked CI](https://github.com/Do4ent/CADGUI/actions/runs/48979066410) passed. Merge #115 and then #116 only after green checks on these exact heads and confirmation that the prospective #116 merge tree matches the tested tree.

## Reordering root feature families

- [PR #117](https://github.com/Do4ent/CADGUI/pull/117) at `e6e9e1a` references the integrated #116 tree. Adds adjacent and anchored same-family moves for linked extrusions and revolutions, stored in the existing native feature arrays. Suppressed positions are protected, and derived ordering remains separate. Native OCCT acceptance passed, including downstream cut volumes and JSON roundtrip. Initial hosted CI exposed an ambiguous single-type-parameter arrow in the SketchPanel SSR loader. Fixed on `fe36a78`. Production build, all 88 local suites, and both anchored move Chromium cases passed. The two production builds are byte-identical across the syntax fix. [Exact hosted CI](https://github.com/Do4ent/CADGUI/actions/runs/48999229695) is in progress.
- Merge #115 and #116 after their exact runs pass, then confirm that the prospective #117 merge tree equals the tested tree before merging #117. Main at the start of this stage was `c90f0c2`. P1-06 remains open. Five of eight packages are verified complete.

## Mixed extrusion and revolution rebuild order

- PR #115, #116, and #117 merged as `4ec6802`, `1940300`, and `7b7e966` after exact-head CI success. The current delivery starts from `7b7e966`.
- [PR #118](https://github.com/Do4ent/CADGUI/pull/118) at `703c518` enables cross-kind root ordering with a native schema 30 optional permutation. Documents without the key keep their previous order. Root operations still precede derived operations. Includes stored order normalization on new or deleted roots, user reset, and suppression guards.
- Integrated OCCT and schema validation passed, including volume, downstream inputs, native roundtrip, legacy loading and malformed permutation rejection. Chromium passed mixed moves, save/reopen, append and reset. The first hosted runs exposed incomplete imports in isolated VM test loaders. Both cut graph and suppression modules now receive the real root-order helper in those loaders. [Replacement hosted CI](https://github.com/Do4ent/CADGUI/actions/runs/49003745276) started. P1-06 remains open for root/derived interleaving and general persistent topological naming. Five of eight packages are verified complete.

## P1-06 — Polygon extrusion side inspection

- PR #118 merged at `c2eb8b9` after CI 49003745276. Main CI 49005562537 also passed.
- Branch `feat/extrusion-side-faces`, [PR #119](https://github.com/Do4ent/CADGUI/pull/119), head `550695abc17a96e7ddea3ffa91ffaaf6842afc88`. Polygon walls resolve by extrusion, sketch and adjacent point IDs. The inspector does not persist its selection or support cuts on walls.
- Local npm test passed all 88 suites, npm run build passed, and both test_named_extrusion_caps.py and test_extrusion_cap_cut.py passed (3 Chromium cases). Native OCCT checks include both depth signs on all three sketch planes, constraint edits, reordered points, reopen and ambiguous matches.
- [CI 49067253358](https://github.com/Do4ent/CADGUI/actions/runs/49067253358) passed on the verified head targeting c2eb8b9. Merged as aee1697. Check the post-merge run with `gh run view 49069454891`. P1-06 remains open for general topology references and interleaving independent root and derived features. Five of eight packages are verified complete.

## Component reuse assessment

- [PR #121](https://github.com/Do4ent/CADGUI/pull/121), `docs/cad-reuse-assessment` at `e36106d` against `aee1697`. Four isolated probes passed (ordering, DXF, modifiers, lineage). No production dependencies changed. Verify `gh run view 49071055216` before merge.
- Chief engineer rule [PR #120](https://github.com/Do4ent/CADGUI/pull/120) at `6d665af` has a separate CI run 49070222985. Check head and base independently. Next engineering item is stable history scheduling across all operation families. Five of eight packages remain verified.

## December 13 — Reuse-first sequence and P1-06

- #120 merged at e2460db and #121 at cfa3e4b after the exact PR checks above passed.
- #122 `docs/reuse-first-plan` at 74f337c records ten ordered milestones in the current eight packages and the reuse-first rule. Check CI 49071951731.
- #123 `feat/unified-history` at 8b0960d schedules independent roots and consumers in schema 31. npm test (89 suites), npm run build and three Chromium cases passed locally. Check CI 49072216373.
- #124 `feat/indexed-occt-faces` at d9f7120 starts milestone 02 with indexed planar picking and compatible OCCT 5.15 to 5.27 recovery. npm test (90 suites), npm run build and five Chromium cases passed locally. CI 49072961340 targets the feature branch. Retarget to main after #123, verify the new base and check CI before merging. General persistent edge and Boolean lineage remain open.

## December 13 — Main delivery and cross-version check

- #122 merged as 410d525 after successful CI 49071951731. #123 merged as 0ca8423 after successful CI 49072216373. Milestone 01 of ten verified. P1-06 remains open. Five out of eight packages complete.
- #124 was retargeted to main at 0ca8423. The current head `683bf87` retains the tested source, dependency pins and tests from d9f7120. Check `gh run view 49074527070` before merging. An additional local Chromium check generated a native 10 × 20 × 30 mm box and saved tab with the real 5.15 build, then restored it in 5.27 with both clean and modified variants. Both preserved BREP, body ID, expected tab status and volume of 6000 mm³.

## Verified indexed face delivery

- #124 at 683bf87 passed [CI 49074527070](https://github.com/Do4ent/CADGUI/actions/runs/49074527070) against main 0ca8423. Merged as c299880 with identical tree. Main #123 also passed 49074477728. Inspect the new post-merge check using `gh run view 49076863046`.
- Continue P1-06 milestone 02 with durable source edge keys and explicit split, merge and deletion behavior across Boolean rebuilds. Keep OCCT face positions scoped to their original snapshot. One of ten milestones verified, five of eight packages closed.

## December 13 — Single-operation topology inspection

- Main c299880 passed CI 49076863046. Branch `feat/boolean-topology` at a7f907f, [PR #125](https://github.com/Do4ent/CADGUI/pull/125), [CI 49099788499](https://github.com/Do4ent/CADGUI/actions/runs/49099788499). CI passed against main c299880. Squash merged as 4729976 with identical tree. Check post-merge CI with `gh run view 49102388091`.
- The production build and 90 locally discovered suites passed. The added malformed-history suite passed separately. Both Chromium cases in test_boolean_topology.py passed. Native OCCT checks include merged origins, split results, deleted and unchanged elements, replay mismatch and handle cleanup.
- P1-06 milestone 02 is partial. Inspection covers a single fusion, intersection or body subtraction. Extrusion walls use point pairs and uniquely named adjacent faces identify edges. No automatic downstream rebinding. Remaining work includes carrying keys along multi-step histories and diagnosing ambiguous or lost continuations. Five of eight packages and one of ten milestones verified.

## December 13 — Multi-step Boolean inspection

- Main 4729976 passed CI 49102388091. Branch `feat/boolean-chain` at 079f718ff42e381794723ae85506ce7089c56d9a, [PR #126](https://github.com/Do4ent/CADGUI/pull/126), [CI 49108658114](https://github.com/Do4ent/CADGUI/actions/runs/49108658114). Full PR CI passed against 4729976. Squash merged as 86058cb with identical tree. Check post-merge CI with `gh run view 49110403717`.
- Production build, all 92 local suites and three focused Chromium cases passed. Two cuts split a named wall and edge into three targets each, with stable source keys after native reopen. Native tests cover dimensional rebuilds, partial history and stale intermediate geometry.
- P1-06 milestone 02 remains partial. Read-only tracing covers named extrusions through linked body Booleans. Next, check downstream planar mate references across rebuilds. Require a unique verified planar continuation and explicit selection for ambiguous splits. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Rebuild planar assembly mates

- Main 86058cb passed CI 49110403717. Branch `feat/rebind-main` at dbe2d040981aab9d261de1687ae7874393c0b431, [PR #127](https://github.com/Do4ent/CADGUI/pull/127), [CI 49121539320](https://github.com/Do4ent/CADGUI/actions/runs/49121539320). Full PR CI passed against 86058cb. Squash merged as 267fa57 with identical tree. Check post-merge CI with `gh run view 49123609497`.
- Production build, all 93 local suites and both focused Chromium cases passed. Verified native ordinal changes, unique Boolean continuation, split rejection across multiple mates, follower placement, undo, redo, reopen and rejection of tampered files.
- P1-06 milestone 02 remains partial. Rebuilds can update uniquely named planar extrusion and Boolean faces. An ambiguous edit rolls back. Next, support explicit replacement of a split reference without detaching the mate. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Interactive split support selection

- Base 267fa57. Branch `feat/split-main` at c538c2ad94e596c6cc21f3f90f8cbcf8bf1bb152, [PR #128](https://github.com/Do4ent/CADGUI/pull/128), [CI 49124290170](https://github.com/Do4ent/CADGUI/actions/runs/49124290170). PR CI and base CI 49123609497 passed. Squash merged as cafa9b3 with identical tree. Check post-merge CI with `gh run view 49127309953`.
- Production build, 93 local suites and three Chromium cases passed. Verified selection by planar center, cancel and retry, digest update, undo, automatic mate rebuild and import validation. Native tests cover independent choices for two attachments to one split cap, cancellation of the second choice and hidden merge evidence.
- P1-06 milestone 02 remains partial. Verified split continuations are selectable. Merged, missing and unverified sources block the edit. Next, extend reference tracking across sketch cuts. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Sketch cut history and planar mate rebuild

- Base cafa9b3. Branch `feat/cutref-main` at e29c94a0cb77582d13f04d60efdc96941112490e, [PR #129](https://github.com/Do4ent/CADGUI/pull/129), [CI 49128249933](https://github.com/Do4ent/CADGUI/actions/runs/49128249933). PR CI passed. Squash merged as 065721d with identical tree. Post-merge CI 49129985474.
- Production build, 93 local suites and three Chromium cases passed. Verified a preserved cap on a blind pocket, inspection of named source faces and edges, assembly placement, undo, reopening and mixed history. Native tests reject stale intermediate geometry and avoid assigning source names to pocket floors.
- P1-06 milestone 02 remains partial. Next, identify newly generated pocket floors separately from inherited target surfaces and test their behavior after depth changes. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Blind pocket floor references

- Branch `feat/pocket-floor` at a4af260a0ad14776bec9157cdb2e78069840aad0, [PR #130](https://github.com/Do4ent/CADGUI/pull/130), [CI 49130026195](https://github.com/Do4ent/CADGUI/actions/runs/49130026195). Full PR CI passed against 065721d. Squash merged as 6db2198 with identical tree. Check post-merge CI with `gh run view 49131952162`.
- Production build, 93 local suites and three Chromium cases passed on tree 48ad1f2, verified identical after moving the changes onto main 065721d. Checked floor and surrounding plate separately, depth change from 2 to 3 mm, mate placement, undo and reopening. Native tests cover a through cut, subsequent subtraction, signed placement and a replacement sketch.
- P1-06 milestone 02 remains partial. Next, extend cut naming to planar walls using stable cutter segment identities. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Planar cut wall references

- Branch `feat/wall-main` at ff279a09a41ca99a24e5c25ceb69623a3c9c61d6, [PR #131](https://github.com/Do4ent/CADGUI/pull/131), [CI 49132744648](https://github.com/Do4ent/CADGUI/actions/runs/49132744648). PR CI passed. Squash merged as 91cbac7 with identical tree. Post-merge CI 49135806994 passed.
- Production build, 93 local check suites and three Chromium cases passed. The right wall and follower move from X=5 to X=7 mm, undo restores the original, and reopening preserves the change. Native tests cover three planes, inner contours, mixed and sector profiles, signed depth, subsequent subtraction and failure on a lost endpoint or wall.
- P1-06 milestone 02 remains partial. Next, name edges at the intersections of verified pocket walls and floors. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Stable edges on pocket floors, corners and openings

- Branch `feat/pocket-edge-history` at ade2f7053f80fe242ef76125e355c0bbc62513a7, [PR #132](https://github.com/Do4ent/CADGUI/pull/132), [CI 49135845945](https://github.com/Do4ent/CADGUI/actions/runs/49135845945). PR CI passed against 91cbac7. Squash merged as b32d615 with identical tree. Check post-merge CI with `gh run view 49138378826`. The added OCCT test verifies fillet and chamfer volumes on a named rim edge of the extracted solid. No modifier UI yet.
- Production build, all 93 local suites and six Chromium cases passed. The inspector distinguishes the opening and floor edges of a named wall through cutter edits and native reopen. The native suite checks all twelve edge names on blind and through rectangular cuts and follows surviving names through another body subtraction.
- P1-06 milestone 02 remains partial. Next, connect verified edge references to an explicit downstream edge selection. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Engineering skill and edge modifier commands

- [PR #133](https://github.com/Do4ent/CADGUI/pull/133) on `docs/astra-sol-orchestration` at 6f6c43a4d059733a9453a5dabf05091f1b0ec198 updates the existing skill. Metadata, model routing and AGENTS link verified. CI 49138837449 passed. Squash merged as f7c8e48 with identical tree. Post-merge run 49141489459. Astra coordinated two Sol reviews of the command integration.
- Branch `feat/bevel-main` at 5d2751131e00bd8a7698b1c4a4098f058c7f30ad on b32d615 passed production build, 93 check suites and five Chromium cases. Both OCCT modifiers use an unambiguous edge of a single solid. Verified cancel, edit invalidation, volume, source preservation, undo and native reopen. Product files verified identical on `feat/named-edge-modifiers` at 8e358490710749d6c4b3df62eb403f67c046ff78. [PR #134](https://github.com/Do4ent/CADGUI/pull/134). CI 49141532028 passed against f7c8e48. Squash merged as 7b08674 with identical tree. Check post-merge CI with `gh run view 49143686307`.
- P1-06 milestones 02 and 03 remain partial. Outputs are independent bodies. Next, add linked history, editable parameters and rebuild handling. Five of eight packages and one of ten reuse milestones verified.

## December 13 — Linked edge modifiers

- [PR #135](https://github.com/Do4ent/CADGUI/pull/135) on `feat/linked-main` at `89b990846ba98896fe6bf8f2fd7de9e8b1d959eb` against `7b08674`. [CI](https://github.com/Do4ent/CADGUI/actions/runs/49161746976) passed 94 suites, production build and 280 Chromium tests. Squash commit `a3c5b21` on main has the identical tree. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/49164190936) launched.
- Schema 32 adds terminal fillet and chamfer features, parameter edits and deletion. OCCT rollback and both Chromium edit/reopen scenarios passed. Older independent outputs stay independent.
- P1-06 milestones 02 and 03 remain partial. Five of eight packages and one of ten reuse milestones verified. Remaining work includes shell, draft and chained modifiers.

- All five focused Chromium cases passed on the final build. An earlier concurrent rebuild replaced a lazy chunk during the mate test. Keep preview output stable during browser runs.
- Installed occt-wasm 5.27 shell probe passed for a 20 × 12 × 8 mm box opened at +Z. Intersection joins and +1 mm inward yielded 660 mm³, −1 mm outward yielded 852 mm³. Both survived BREP round trips. This was an API probe only.

## December 14 — Single-opening extrusion shells

- Main `a3c5b21` passed post-merge CI 49164190936. [PR #136](https://github.com/Do4ent/CADGUI/pull/136) on `feat/shell-main` at `332d3f5379dac913dab2523368cbbe01152afe79` adds named-cap shells, thickness and direction editing, schema 33, atomic rebuild and deletion. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/49217568155) passed the production build, 95 suites and 281 Chromium tests. Merged as `deb13fe` with identical tree. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/49220224074) passed.
- Local production build, 95 suites and five focused Chromium cases passed. Review fixes cover default cut targets and hidden sources during sibling suppression. Shells support one cap and remain terminal. P1-06 milestones 02 and 03 remain partial. Five of eight packages and one of ten reuse milestones verified.
- A draft API probe on a translated 10 × 20 × 30 mm prism passed both ±5° angles and both neutral caps with BREP and STEP round trips. Use a side face from the current BREP, plus an explicit neutral plane and pull vector.

## December 14 — Signed draft on a named polygon wall

- [PR #137](https://github.com/Do4ent/CADGUI/pull/137) on `feat/linked-draft` at `f17b3f9a0bf2c7e08e16a7608f32eeb901b3df35` against `deb13fe`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/49220399136) passed 96 suites, production build and 282 Chromium tests. Merged as `6e9c5d7` with identical tree. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/49222992094) passed.
- Schema 34 links one wall to its polygon edge and neutral cap. Positive angles remove material toward the far end. Production build, 96 suites and six targeted Chromium cases passed locally, including reopen, angle and neutral-cap edits, undo, upstream rebuild and removal. Signed-depth and atomic rejection cases passed on OCCT.
- P1-06 milestone 03 verified for fillet, chamfer, shell and draft. Verified totals are five of eight packages and two of ten reuse milestones. Scope is one edge or one face per terminal operation. Multiple faces, arbitrary neutral planes and modifier chaining are separate extensions.

## P1-06 acceptance and direct extrusion edges

- [PR #138](https://github.com/Do4ent/CADGUI/pull/138) on `feat/direct-edges` at `9a5c609b4f527fd12ca414bc92f11eef3c2e3a2a` passed [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/49225468520). Squashed on main as `aad2ead` with identical tree. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/49277031447) passed.
- Schema 35 supports linked fillet and chamfer on direct polygon extrusions. Verified indexed edge rebinding, ambiguity rejection, Undo/Redo, stale workspace repair and byte-preserving import of an OCCT 5.15 box. A duplicate React key found in Chromium was corrected. Production build and 96 suites passed locally.
- P1-06 and milestone 02 accepted for the documented scope. Six of eight roadmap packages and three of ten reuse milestones verified. The weighted product assessment is independent.

## P1-07 · Sketch constraints, milestone 04

- [PR #139](https://github.com/Do4ent/CADGUI/pull/139) on `feat/planegcs-comparison` at `a4f54237de94318e47130c605b17a4b9b0292d8f` against `aad2ead`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50483255185) passed including Chromium. Squash commit `7e8626f3d6b1ac45e43c51d3e7c29493fbc5123a` on main has the same tree. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/50485912940) passed.
- Production build, 98 repository suites and 13 focused Chromium cases passed locally. Linear conflicts identify dimensions by ID and whole-constraint redundancy is visible in the editor. PlaneGCS 1.3.0 runs in a comparison worker only. No schema change.
- Six of eight packages and three of ten reuse milestones verified. Milestone 04 remains open for movable arcs, equal lengths and nonlinear conflict diagnostics.

## P1-07 · Direct dimension conflicts and movable arcs

- [PR #140](https://github.com/Do4ent/CADGUI/pull/140) on `feat/solver-arcs` at `099db75cb851e47e5de2b906426da06e820c3315` against `7e8626f`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50497291874) passed. Squash commit `d91ab680e11bfcca2dbfe9e919c057fcb9ac3aaa` matches the tested tree. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/50499287355) started.
- Review, production build, 99 local suites and 18 targeted Chromium cases passed. The native editor identifies direct distance and angle conflicts. The comparison worker uses PlaneGCS equal_length for segments and mixed arc radii. General nonlinear conflict isolation remains outside this scope.
- Step 04 verified within the comparison scope. Six of eight packages and four of ten reuse milestones verified.

## P1-07 · Fixed mate preview and assembly solver comparison

- [PR #141](https://github.com/Do4ent/CADGUI/pull/141) on `feat/assembly-solver-check` at `5b711f236f5c63fccaea8634779d249ef4378f7a` against `d91ab68`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50499953636) passed. Squash commit `9744d162d93b53a39fb6080c0e191cb38886d209` matches the tested tree. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/50501885431) passed.
- Review, production build, 99 suites and 25 local Chromium cases passed. Fixed mates preview offsets in the leader frame. Seven Ansatz worker checks cover rigid and legacy placement, hinges, a closed triangle and conflicting distance IDs. The runtime keeps native placements.
- Step 05 verified within the browser comparison scope. Six of eight packages and five of ten reuse milestones verified.

## P1-07 · DXF exchange

- [PR #142](https://github.com/Do4ent/CADGUI/pull/142) on `feat/dxf-curves` at `2dd0f9ebacfd719a620c5aede543d6deff09b2fd` against `9744d16`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50516788662) passed. Squash commit `b2b152b5c541f0e18704040da6e5234e34bfc649` matches the tested tree. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/50519255898) passed.
- Production build, 103 suites and two focused Chromium scenarios passed locally. Independent ezdxf 1.4.4 checks found no remaining measurement or table count errors in the fixtures. Editable exchange supports planar circles and arcs, straight dimensions and plain grids. Native BOM links stay on their original sheet.
- Step 06 verified for the documented DXF subset. Six of eight packages and six of ten reuse milestones verified.

## P1-07 · Tubes and lofted surfaces

- [PR #143](https://github.com/Do4ent/CADGUI/pull/143) on `feat/occt-tube` at `b92f52b4811cb42e5e51a99a05078121574df7ea` against `b2b152b`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50540976215) passed. Squash commit `46968bcb08c2b58d7166d2694c599b5c5b363a14` matches the tested tree. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/50543011049) started.
- Review, production build, 106 suites and four focused Chromium cases passed locally. Schema 36 stores parameters for one planar tube bend and a concentric reducer. Verified analytic properties, STEP surface readback, history, JSON and workspace mismatch guards. No multi-bend routing or general surface editor.
- Step 07 verified for the documented single-bend and loft scope. Six of eight packages and seven of ten reuse milestones verified.
- Main CI [50543011049](https://github.com/Do4ent/CADGUI/actions/runs/50543011049) passed on 46968bc.

## P1-07 · Single-bend sheet metal and flat patterns

- [PR #144](https://github.com/Do4ent/CADGUI/pull/144) on `feat/sheet-metal` at `862277411744349219ba0f310496c48c2da37e58` against `46968bc`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50607198569) passed.
- Reviewed persistence, geometry and browser downloads. Local production build, 109 suites, four Chromium cases and the expanded invalid JSON scenario passed. FreeCAD SheetMetal unfolded four exported STEP solids. Parsed DXF and computed dimensions agree within 1e-6 mm.
- Schema 37 supports editable one-bend parts with a supplied ANSI K-factor. Automatic material calibration, reliefs and multi-bend parts remain open.
- Merged as `01a1db19c9fc3e00744092cc25125fef259e7bd0` with the same tree as the verified PR. Six of eight packages and eight of ten reuse milestones accepted.
- Main CI [50609498919](https://github.com/Do4ent/CADGUI/actions/runs/50609498919) passed on 01a1db1.

## P1-08 · Large models

- [PR #145](https://github.com/Do4ent/CADGUI/pull/145) on `feat/m09-scale` at `71a8817915720a20dabf484dfb65775eefff92d9` against `01a1db1`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50612217330) passed with 314 Chromium cases.
- Reviewed 38bd727 and ffae048. Local production build, 110 suites and 10 focused Chromium cases passed. All 64 clipped picks match native results. The 10,000-row tree initially mounts 15 rows. See tests/scale/README.md for measurements.
- BVH construction is synchronous. Large dependency lists in the inspector remain unwindowed.
- Merged as `4a6c7f3da302616da2d949b12f41c7cc6f3f6fb1` with the same tree as the verified PR. Six of eight packages and nine of ten reuse milestones accepted.
- Main CI [50615072372](https://github.com/Do4ent/CADGUI/actions/runs/50615072372) passed on 4a6c7f3.

## P1-08 · Transactional large workspace recovery

- [PR #146](https://github.com/Do4ent/CADGUI/pull/146) on `feat/m10-recovery` at `33c65542af7f48b2697970e9cbede7aec6798cda` against `4a6c7f3`. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/50685512665) failed in the damaged item regression after 317 passes.
- Updated browser readiness checks and verified both legacy startup paths locally on `231da226fc27101866012737d32487ba26a99ec7`. [Retry](https://github.com/Do4ent/CADGUI/actions/runs/50687859547) passed 318 cases and failed one early UI assertion.
- Updated post-reload assertions and shortcuts on `f4ec85e49e9549b4861c1a719bb46b0398d23388`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50689890578) passed all 319 Chromium cases. 47 focused post-reload scenarios passed locally.
- Local build and 112 suites passed. 13 focused recovery scenarios passed and 7 final checks passed including reruns. Revised OCCT fixture from 300 solids per object to four 75-solid compounds per tab to respect the native limit. Adjusted tree counts for the four objects. Verified interrupted transaction rollback and explicit resume.
- The migration marker can fail under local quota exhaustion. IndexedDB still loads first. Independent JSON backups remain advisable.
- Merged as `a069a81800b9b3cc2bf1efc4be0c833953170ba6` with the same tree as the verified PR. P1-08 accepted for its documented scope. Seven of eight packages and all ten reuse milestones accepted.
- Main CI [50691710077](https://github.com/Do4ent/CADGUI/actions/runs/50691710077) passed on a069a81.

## P1-07 · Nonlinear sketch diagnostics

- [PR #147](https://github.com/Do4ent/CADGUI/pull/147) at `5dfb7221041c9712a3405d8b208be9ef33994e7f` on `feat/p107-conflict` against `a069a81`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50726837574) passed all 323 Chromium cases.
- Local production build, 114 Node suites and 31 Chromium scenarios passed. Reviewed 401310b and 67efd30. Four new browser cases preserve the linked extrusion after draft cancellation.
- Covers projections, equality chains, triangle bounds, directed angle cycles and tangency. General nonlinear isolation remains open.
- Merged as `3fa0ae61604b6df4fa3c79b8f4b1cbef6dd381fa` with the verified tree. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.

## P1-07 · Driven assembly hinge

- [PR #148](https://github.com/Do4ent/CADGUI/pull/148) at `00492a13a7e521cbdbc30ee0f6a77920be073ef2` on `feat/joint-stage` against `3fa0ae6`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50732858537) passed all 324 Chromium cases. Prior main CI 50730727298 passed.
- Reviewed 6a2c18f and 35238cd plus the integrated changes. Local production build and 116 suites passed. Six Chromium mate cases plus eight final checks including the repeated hinge case and Ansatz passed. Corrected TypeScript narrowing in the validator and preview.
- Schema 38 stores leader-local driven hinge angle and axis with captured zero pose. Arbitrary pivots, free motion and cyclic linkages remain open.
- Merged as `77147310bdebbf9f0b2c60a8ea271e08511663b1` with the verified tree. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.

## P1-07 · Shifted hinge axis

- [Main CI after #148](https://github.com/Do4ent/CADGUI/actions/runs/50736943654) passed.
- [PR #149](https://github.com/Do4ent/CADGUI/pull/149) at `ef60bfbf4c6718810749e27dc7d8df450879182e` on `feat/pivot-stage` against `7714731`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50794803192).
- Reviewed 92d5424 and 024ceed. Production build, 116 local suites, two cross-parent hinge cases and eight Ansatz checks passed.
- Schema 39 adds a leader-local axis point with live preview and editing. Axis direction is still local X, Y or Z. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 16 targeted Chromium checks and 326 hosted browser tests passed. Merged as `ab23f871410f676f0a86697c6258615d0eac5954` with the verified tree.

## P1-07 · Custom hinge direction

- [Main CI after #149](https://github.com/Do4ent/CADGUI/actions/runs/50798453528) passed.
- [PR #150](https://github.com/Do4ent/CADGUI/pull/150) at `f174ce80122501cc00d81f69da89ef9857815b5a` on `feat/vector-stage` against `ab23f87`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50819574266).
- Reviewed d598fe3 and f9c83e2. Production build, 116 local suites, nine Chromium assembly cases and nine Ansatz checks passed.
- Schema 40 adds leader-local direction vectors to driven hinges. Principal axis presets remain compatible. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 328 hosted browser tests passed. Merged as `084a3fb79177a41c5795738aece1d2f5a0e8e2be` with the verified tree.

## P1-07 · Capture hinge axes from cylinders

- [Main CI after #150](https://github.com/Do4ent/CADGUI/actions/runs/50825623072) passed.
- [PR #151](https://github.com/Do4ent/CADGUI/pull/151) at `14e42a837cee8fec352d5a1ce8056f15ba86330d` on `feat/cyl-stage` against `084a3fb`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50845024074).
- Reviewed 6d2b845 and d19ca1a. Production build, 116 local suites, 3,846 expanded kernel checks and six Chromium assembly cases passed.
- Pick a cylinder in 3D or by diameter. Schema 40 stores the numeric axis without a live link to the face. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 329 hosted browser tests passed. Merged as `9698b5f7a6924f354fc716090479bf7b8f82b79c` with the verified tree.

## P1-07 · Locked coaxial assembly mate

- [Main CI after #151](https://github.com/Do4ent/CADGUI/actions/runs/50851415850) passed.
- [PR #152](https://github.com/Do4ent/CADGUI/pull/152) at `47082a0aa459a598631218e7e3187a8556a3c9e1` on `feat/coax-stage` against `9698b5f`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50866429424).
- The first run exceeded 35 minutes at 98% of the Chromium suite. Raised the timeout to 50 minutes and reran all checks.
- Reviewed 3cde132 and 0605bfd. Production build, 117 local suites and six distinct Chromium assembly cases passed.
- Schema 41 records a locked coaxial pose. Both axes can be selected in 3D or by diameter. Source edits do not rebind the faces. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `8cb9e88702f85cdc647187de006fd13e6e0fa183` with the verified tree.

## P1-07 · Signed coaxial offset

- [Main CI after #152](https://github.com/Do4ent/CADGUI/actions/runs/50870773099) passed.
- [PR #153](https://github.com/Do4ent/CADGUI/pull/153) at `7e48294703532140ec53362fa8cbdc1586257410` on `feat/offset-stage` against `8cb9e88`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50880919735).
- Reviewed b3ae879 and 7e3fc79. Production build, 117 local suites and seven Chromium assembly cases passed.
- Schema 42 records a signed offset and the original leader axis alongside the zero transform. Schema 41 mates remain locked. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `e632d114b558b003a5638858629e154f95e39a86` with the verified tree.

## P1-07 · Coaxial rotation

- [Main CI after #153](https://github.com/Do4ent/CADGUI/actions/runs/50887474728) passed.
- [PR #154](https://github.com/Do4ent/CADGUI/pull/154) at `d3ccc084cbe735ad80f9e4dbfd6ef33d1e964ac2` on `feat/spin-stage` against `e632d11`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50899266850).
- Reviewed 997cc5d and bf5342e. Production build, 117 local suites and seven Chromium assembly cases passed.
- Schema 43 adds the cylinder pivot and angle. Schema 42 retains offset editing and schema 41 remains locked. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `4c5012c6c48a2711cb2b0e3de8ed65fd65dece64` with the verified tree.

## P1-07 · Axial travel limits

- [Main CI after #154](https://github.com/Do4ent/CADGUI/actions/runs/50903501163) passed.
- [PR #155](https://github.com/Do4ent/CADGUI/pull/155) at `ec9b47d74dd2008c7ab5ea66394d588537bfccbd` on `feat/travel-stage` against `4c5012c`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/50986185180).
- Reviewed aa6a17e and e391d09. Production build, 117 local suites and seven Chromium assembly cases passed. Both coaxial cases passed again after final preview changes.
- Schema 44 stores optional inclusive axial limits. Older mates with captured axes can opt in. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `b0ce4bd43c9285b237c4c25a3431c6aabd604236` with the verified tree.

## P1-07 · Coaxial angular limits

- [Main CI after #155](https://github.com/Do4ent/CADGUI/actions/runs/50989358488) passed.
- [PR #156](https://github.com/Do4ent/CADGUI/pull/156) at `870ecf7ab0279383868c2628e09e70fae0da5629` on `feat/stops-stage` against `b0ce4bd`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51015118603).
- Reviewed f7b1066 and ae30a1b. Production build, 117 local suites and seven Chromium assembly cases passed.
- Schema 45 stores optional inclusive angular limits independently from axial limits. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `365d12f5ab403dfcfd2d59fb9e83b004f0dc3c2f` with the verified tree.

## P1-07 · Hinge angular limits

- [Main CI after #156](https://github.com/Do4ent/CADGUI/actions/runs/51021504297) passed.
- [PR #157](https://github.com/Do4ent/CADGUI/pull/157) at `234b183b3eed9691822a0cff664e495e1e2024ed` on `feat/lid-stage` against `365d12f`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51050319044).
- Reviewed dcee422 and 12e742c. Production build, 117 local suites and seven Chromium assembly cases passed.
- Schema 46 stores optional inclusive angular limits for driven hinges. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 331 hosted browser tests passed. Merged as `ffb293be249c2a02647db874f37be4249ff38077` with the verified tree.

- [Main CI after #157](https://github.com/Do4ent/CADGUI/actions/runs/51056530930) passed.

## P1-07 · Driven slider

- [PR #158](https://github.com/Do4ent/CADGUI/pull/158) at `3de61d57b4b1bd6cdcb728e58b34a6173be67973` against `ffb293b`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51112877389).
- Reviewed core 3135519 and UI 87cd901 with 21436b4. Production build, 118 suites, seven Chromium assembly tests and ten Ansatz tests passed locally.
- Schema 47 adds numeric slider travel, direction and optional inclusive limits. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 333 hosted browser tests passed. Merged as `8a2737091cc9a1be05665c449e31a5646410f35f` with the verified tree.
- [Main CI after #158](https://github.com/Do4ent/CADGUI/actions/runs/51119156393) passed.

## P1-07 · Slider direction by face normal

- [PR #159](https://github.com/Do4ent/CADGUI/pull/159) at `535387743b3c761501fc245a230614b3464564b0` against `8a27370`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51129972392).
- Reviewed e71c3ad, 64293f5 and 4bc8c27. Centered the viewport fixture. Build, 118 suites and five Chromium scenarios passed locally.
- List and viewport capture an oriented plane normal in schema 47. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 334 hosted browser tests passed. Merged as `587a31746712aafab49e32929a402ed3b6e0ac89` with the verified tree.
- [Main CI after #159](https://github.com/Do4ent/CADGUI/actions/runs/51137321184) passed.

## P1-07 · Slider direction by cylinder axis

- [PR #160](https://github.com/Do4ent/CADGUI/pull/160) at `e10485de0b39140e95ce4164a9b129820c9033fd` against `587a317`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51142682007).
- Reviewed 4f84c09 and e7667ef. Build, 118 suites and seven Chromium scenarios passed locally.
- List and viewport capture an analytic cylinder direction in schema 47 without coaxial alignment. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 336 hosted browser tests passed. Merged as `f64c4fa19e8580a70113c16bcf02a0133aba79b4` with the verified tree.

## P1-07 · Reverse slider direction

- [PR #161](https://github.com/Do4ent/CADGUI/pull/161) at `6ff359e590d88cc6f744eee9ab7e989c87e396f4` against `f64c4fa`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51151244534).
- Reviewed a7cef22 and a82f366. Build, 118 suites and five Chromium scenarios passed locally.
- Creation reverses any slider direction without changing offset or limits. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- [Main CI after #160](https://github.com/Do4ent/CADGUI/actions/runs/51148424083) passed. All 336 PR browser tests passed. Merged as `cff2ff2ef047be001caf18021d3ed26ce2f30945` with the verified tree.

## P1-07 · Reverse an existing slider

- [PR #162](https://github.com/Do4ent/CADGUI/pull/162) at `4819a534e136b924469dbfb22d8075b2d7d47323` against `cff2ff2`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51159870651).
- Reviewed c5be06f and 76458ca. Build, 118 suites and nine Chromium scenarios passed locally.
- Slider direction edits support preview, cancel, undo, redo and reopening. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- [Main CI after #161](https://github.com/Do4ent/CADGUI/actions/runs/51156927757) passed. All 336 PR browser tests passed. Merged as `ebc3d606892360b549299434d49e34375e2e8f03` with the verified tree.
- [Main CI after #162](https://github.com/Do4ent/CADGUI/actions/runs/51164835355) passed.

## P1-07 · Slider face reselection

- [PR #163](https://github.com/Do4ent/CADGUI/pull/163) at `a91358b3209ed2bb24db801547b421b18bb2573f` against `ebc3d60`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51175032247).
- Reviewed b8f6f4f and 542d0a5. Integrated command guards and corrected the cylinder probe after refitting. Build, 118 suites and nine Chromium scenarios passed locally.
- Slider edits accept a replacement planar or cylindrical leader face by list or viewport. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 336 hosted browser tests passed. Merged as `f4d030af6b0333dc151a1e6f5c445f8426cc1633` with the verified tree.
- [Main CI after #163](https://github.com/Do4ent/CADGUI/actions/runs/51181957603) passed.

## P1-07 · Hinge cylinder reselection

- [PR #164](https://github.com/Do4ent/CADGUI/pull/164) at `175bcb3efe6cc933565b7584d2be9cab0c69c461` against `f4d030a`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/51223318261).
- Reviewed 6f0ea9c and 6ef1565. Build, 118 suites and eleven Chromium scenarios passed locally.
- Hinge edits replace the direction and pivot together from a cylindrical leader face. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- All 337 hosted browser tests passed. Merged as `4f34762ad8f5fc865cf0de3df042e9899bf048d5` with the verified tree.
- [Main CI after #164](https://github.com/Do4ent/CADGUI/actions/runs/51228938269) passed.

## P1-07 · Reverse hinge rotation axes

- [PR #165](https://github.com/Do4ent/CADGUI/pull/165) at `7c4b0fd5a69e7b3bd6403a810227a8d246f4a011` on `feat/hinge-direction` against `4f34762`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52238786095).
- Recovered through GitHub after the cloud execution environment failed. Integrated browser QA de2ae73 and 89d4602. Eleven Ansatz checks and focused hinge tests passed before recovery.
- Reversal preserves pivot, angle, limits and zero pose. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/52238786095) passed the production build, 118 suites and all 340 browser tests. Merged as `0dc83dc5bbc3b1fe6e9854e860e66d075270b56a`. All 13 changed files matched the verified candidate on GitHub. The offline local worktrees may still contain earlier changes. Preserve them and start from the verified remote main.
- [Main CI after #165](https://github.com/Do4ent/CADGUI/actions/runs/52242850100) passed.

## P1-07 · Hinge through a planar normal

- [PR #166](https://github.com/Do4ent/CADGUI/pull/166) at `e9bd9d0124a38dcba74988e79d847a2dc753d207` on `feat/plane-hinge-axis` against `0dc83dc`. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52289262154).
- Integrated browser QA 0a0f336 and d7cbab3 with the post-visibility snapshot correction. Local shell unavailable. Use the hosted build and test results.
- Plane normal and pivot are independent during creation and editing. P1-07 remains open. Seven of eight packages and all ten reuse milestones accepted.
- [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/52289262154) passed the production build, 118 suites and all 342 browser tests. Merged as `30d29147f7451cfdd21758bba02d07b0d0232f0c`. All eight changed files matched the verified candidate on GitHub.
- Main CI [52293496252](https://github.com/Do4ent/CADGUI/actions/runs/52293496252) passed after #166.

## P1-07 · Hinge centroid

- [PR #167](https://github.com/Do4ent/CADGUI/pull/167) on feat/hinge-area-centroid at d68f736f52f6a2ee0049783d18f1374891ca489a from 30d29147f7451cfdd21758bba02d07b0d0232f0c. Creation and edit QA integrated from cf07e78f69446ec064b1bed8a42aac8da6a147e1 and 40bdf4e63e0532f4d65d5982bf67f3ddc0cf5fbc.
- [CI 52338229379](https://github.com/Do4ent/CADGUI/actions/runs/52338229379) covers OCCT, UI and Chromium. Local executor unavailable. Packages 7/8, reuse 10/10.
- PR #167 passed 118 check suites, TypeScript, production build and 343 Chromium tests. Squash merged as b219234f1761f5b1421cce65e9b95afaf9853947. Verified all nine files against main. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/52342371694) queued. P1-07 Workspaces still open.
- Main CI [52342371694](https://github.com/Do4ent/CADGUI/actions/runs/52342371694) passed after #167.

## P1-07 · Leader-local hinge offsets

- [PR #168](https://github.com/Do4ent/CADGUI/pull/168) on feat/hinge-centroid-offsets at bb8e8f3da85c8e5dd98b145c73c48cd5395e5374 from b219234f1761f5b1421cce65e9b95afaf9853947. Creation and edit QA integrated from 4567720f3fd4a949e5a463ff9d1b9673c9269ff5 and 166d40efd2ca64059febf56c3ae70dc495b0278c. Includes offset overflow recovery.
- [CI 52352603330](https://github.com/Do4ent/CADGUI/actions/runs/52352603330) provides the build and tests while the local executor is offline. Packages 7/8, reuse 10/10.
- The initial rendering test caught an unclosed JSX expression. Corrected in 6fa23e00e31d18b9e6ada1423fedf4cd7a19fdfe without changing the assertions. [CI 52353051552](https://github.com/Do4ent/CADGUI/actions/runs/52353051552) reached Chromium.
- PR #168 passed 118 check suites, TypeScript, production build and 343 Chromium tests. Squash merged as 432766c20eafa1097ef7f6651a2b558aaddf3750. Verified all eight files against main. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/52356943594) queued. P1-07 Workspaces still open. Packages 7/8, reuse 10/10.
- Main CI [52356943594](https://github.com/Do4ent/CADGUI/actions/runs/52356943594) passed after #168.

## P1-07 · Geometry and sketch diagnostics

- [PR #169](https://github.com/Do4ent/CADGUI/pull/169) on feat/workspace-geometry-checks at 0ce304dff6cfeec81341f51b7b0b4af6edf212f4 from 432766c20eafa1097ef7f6651a2b558aaddf3750. Tube and sketch work integrated from 030a03d5ac83fdf551e14b7de3471e392fa0fadb and efc0b7fdaa397d8a20b99a3aff62851c7bf39a3a.
- [CI 52368727066](https://github.com/Do4ent/CADGUI/actions/runs/52368727066) runs build and tests. Local executor offline. Packages 7/8, reuse 10/10. Independent FreeCAD Z measurement pending.
- OCCT checked topology flags differed between unvalidated and validated solids. After equal validation strict serialization and 118 suites passed. Corrected the Graphlib label type for implicit equalities. [CI 52369774484](https://github.com/Do4ent/CADGUI/actions/runs/52369774484) at eab2d3390886715c695fd363f13e740fa11ee295.
- PR #169 passed 118 check suites, TypeScript, production build and 343 Chromium tests. Squash merged as 086b697de623a84344954da96ec9adca76aa94ad. Verified all 17 files against main. [Post-merge CI](https://github.com/Do4ent/CADGUI/actions/runs/52374979553) queued. P1-07 Workspaces still open. Packages 7/8, reuse 10/10.

## P1-07 · Editable Z-profiles, tube routes and sketch closure

- [PR #170](https://github.com/Do4ent/CADGUI/pull/170) on feat/editable-z-and-route at c9bc0c8689065b0128fea23fcae81dbeb6713025 from 086b697de623a84344954da96ec9adca76aa94ad. Reviewed dialog commits 09dec43b0ae01d5a66490cce5d0d5a2d864bd930 and 78a0dcaeabe8bde84d0ac5e79273e8bbd096a408.
- [CI 52377086327](https://github.com/Do4ent/CADGUI/actions/runs/52377086327) provides build, schema, sketch and browser tests. Local executor offline. Packages 7/8, reuse 10/10. Independent FreeCAD Z measurement pending.
- TypeScript identified insufficient narrowing at the route import boundary. Numeric fields now have explicit type checks and rejection tests. [CI 52377486309](https://github.com/Do4ent/CADGUI/actions/runs/52377486309) for b9e65c401635c87f867a0da106144587e63cb5db passed static checks and production build.
- Main CI 52374979553 passed after #169. PR #170 passed 119 check suites, production build and 345 Chromium tests on b9e65c4. Squash merge 0566143899d20a158870f65b6b0e0de612aabd04 matches the tested tree. Main CI 52484316117 started.

## P1-07 · FreeCAD Z-profile measurements

- FreeCAD 1.0.0, SheetMetal fdb37c35 and NetworkX 3.4.2 verified the STEP Z profile. [PR #171](https://github.com/Do4ent/CADGUI/pull/171) on test/z-profile-freecad-reference at 9da6ab1f9c64d7e877341a43c0feb53eb3fe1314. [CI 52484496656](https://github.com/Do4ent/CADGUI/actions/runs/52484496656). Packages 7/8, reuse 10/10.
- Main CI 52484316117 passed after #170. PR #171 passed 119 check suites, production build and 345 browser tests. Squash merged as d16ee876db49f8fe230fa4d7a4be57d108b35bcc. [Main CI 52490617517](https://github.com/Do4ent/CADGUI/actions/runs/52490617517) started. P1-07 still open, packages 7/8 and reuse milestones 10/10.
- Main CI 52490617517 passed after #171.

## P1-07 · Planar tube clearance

- [PR #172](https://github.com/Do4ent/CADGUI/pull/172) on feat/route-clearance at 277e01bcb4df9bcd385615b6ab994c3c534bd868 from d16ee876db49f8fe230fa4d7a4be57d108b35bcc. UI 4318879, QA 40eb97e. [CI 52568949883](https://github.com/Do4ent/CADGUI/actions/runs/52568949883). Both focused Chromium tests passed against the local production build after a development server timeout on import. Packages 7/8 and reuse 10/10.
- PR #172 passed local and hosted 120 check suites, production build and 346 hosted Chromium tests. Squash merged as 3d3ab514767a3b5573fce3fe12090a443c345217. [Main CI 52574611540](https://github.com/Do4ent/CADGUI/actions/runs/52574611540) started. P1-07 still open, packages 7/8 and reuse milestones 10/10.
- Main CI 52574611540 passed after #172.

## P1-07 · Minimum planar tube clearance

- [PR #173](https://github.com/Do4ent/CADGUI/pull/173) on feat/min-tube-gap at 7ce7ec1a47527a31167802965065a0ffc5b14fee from 3d3ab514767a3b5573fce3fe12090a443c345217. UI 1e9b6fa and QA 75d1ee5 integrated. Focused geometry and document tests passed. [CI 52607385339](https://github.com/Do4ent/CADGUI/actions/runs/52607385339). Packages 7/8 and reuse 10/10.
- PR #173 passed 120 check suites locally and on CI, production build, three focused local Chromium cases and 347 hosted browser cases. Squash merged as 15b0948dfb23b2f71cecfcdec2d83385c7d09404. [Main CI 52612798238](https://github.com/Do4ent/CADGUI/actions/runs/52612798238) started. P1-07 still open, packages 7/8 and reuse milestones 10/10.
- Main CI 52612798238 passed after #173.

## P1-07 · Tube clearance dimension and command plan

- [PR #174](https://github.com/Do4ent/CADGUI/pull/174) on feat/tube-gap-dimension at 82f5a7caaca7c3ea4cfff5f94fd61c3827b254e2 from 15b0948dfb23b2f71cecfcdec2d83385c7d09404. UI 4f1bdb4 and QA c5cccfc integrated. Geometry tests passed. [CI 52619536206](https://github.com/Do4ent/CADGUI/actions/runs/52619536206). Packages 7/8 and reuse 10/10.
- Local 120 suites, production build and all three focused Chromium cases passed for #174.
- [PR #175](https://github.com/Do4ent/CADGUI/pull/175) at 975a00cf310a5115dc2c450bbcef6f10e7fb903f on docs/solidworks-command-register contains a verified workbook and comparison of 71 names across the 43 SOLIDWORKS Design toolbar sections. The two documentation files are independent of the #174 changes.
- PR #174 merged as 8f3f7ffff86b811357daf32c3acc2a02e576d60d after [CI](https://github.com/Do4ent/CADGUI/actions/runs/52619536206). Main run 52623999581 passed. Stage 1 of 9 delivered in P1-07.
- PR #175 updated to 73819dd6834fa18b0d9c6e47512a0678d639498e and merged as cc59d6ce3586b873aff8d0bf9decc67b9535b509 after [CI](https://github.com/Do4ent/CADGUI/actions/runs/52624035488). Both PRs passed 120 suites, production build and 347 browser tests. Local main matches the tested tree. Packages 7/8 and reuse milestones 10/10.
- P1-07 stage 2/9 completed. PR #176 feat/w176 at 3ec2157b8e21d30f2a6674455a1088cc5c2f5720 merged as 8f9a4e09fde9e6ee97d0a91234c5f41dc9ed7cb1. Local npm test (120 suites), npm run build and pytest e2e/test_tube_route.py (4 passed) verified. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52669104648) passed all 348 browser cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 3/9 completed for ordered strips, 1–16 parallel bends. PR #177 feat/w177 at 59cc4a10a9b708b2fdc2aab7fcc12e3e8015dd5d merged as d30c40a7c45b514c001be9668641ccc84be053b8. Local npm test (121 suites), npm run build and three sheet Chromium cases passed. Mixed-angle STEP independently unfolded by FreeCAD 1.0.0 and SheetMetal fdb37c3. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52674564223) passed all 349 browser cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 4/9 delivered for circular lofts, arc sweeps, parametric length trimming and sewn cylindrical extensions. Freeform profiles and independent shell joining remain open. PR #178 feat/w178 at cb849a8b01ab5ec0153d4f2ce44629af0abd8117 merged as 3ff662c30caaf1cadd23d458f7b1146a9894f1bd. Fixed the initial SSR module lookup failure. Local npm test (122 suites), npm run build and pytest e2e/test_surfaces.py passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52717358344) passed 350 browser cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 5/9 delivered for bounded coupled diagnostics, point mobility and linked constraint selection. PR #179 feat/w179 at 815e094b2638e54c98c71eb85805dd762d1e0760 merged as e97f12e4e37f50a733640d1cb3a61d25a7131c9c. Local npm test (123 suites), npm run build and pytest e2e/test_sketch_conflicts.py -k solver_diagnostics passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52745601684) passed 351 browser cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 6/9 delivered for optional associative coaxial mates. Hinges and sliders remain snapshot-based. PR #180 feat/w180 at c5bb5db1b1afa85172a6ecd475222029b79b94ae merged as 73db68bf6f6f633c9ef63d5d92f77155bdce76c3. Local npm test (124 suites), npm run build and pytest e2e/test_assembly_coaxial_mates.py (2 passed). [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52758953287) passed 351 browser cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 7/9 mechanisms delivered. PR #181 feat/w181 at c22cc7671824fe356f0823236ea053bb4c546005 merged as b1003666f4d8caf0386b0219ce50b8ec501a0724. Drag, numeric input, stops, session-only direct child compensation and one-step undo. Local 125 suites, build and both focused Chromium cases passed. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52773821011) passed 125 suites, build and 353 Chromium cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 8/9 drawings and exchange delivered. PR #182 feat/w182 at 5bcebe447ab3c4b6f57ec567b72d155144da6668 merged as b2eaa259d2b95d33960322594c5b97cd4d4502ad. Atomic cross-sheet refresh, lost-reference navigation and mode-specific DXF preflight. Fixed BOM placement viewport regression and duplicate report region name. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52822831748) passed 127 suites, build and 354 Chromium cases. Main matches the tested tree. Packages 7/8, reuse 10/10.
- P1-07 stage 9/9 workspace acceptance delivered. PR #183 feat/w183 at 4bc30d6f378ae4ca6de77ee519609621bc4dbd05 merged as 75d0455f33c63bef695eb48b95d1ae010ac35072. 13 former demo entries route to existing commands and 4 are disabled with reasons. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/52830518936) passed 128 suites, build and 359 Chromium cases. Main matches the tested tree. Packages 8/8 for the documented scope, reuse 10/10. This does not imply full product maturity.
- Workspace extensions 1/4. PR #184 feat/w184 at 6d9ce1e63e8f41b7fb4644f8a22280ad0d38374f merged as de8aebe62fe56f7542b98b1945ca5255ff85b5d7. Blind hole on a terminal rectangular XY extrusion via circular sketch and cap-supported cut. Later edits use ordinary cut rules. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52841405376) passed 129 suites, build and 360 Chromium cases. Packages 8/8 for documented scope, reuse 10/10.
- Companion skill incidental-findings installed and linked in AGENTS.md. PR #185 feat/incidental-findings at 36a2e3be2a4cf6963bdb206ec2054fda98c73fcb merged as a56a4a67a9af1c1b292329fe6684939175510d34. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52846167359) passed 129 suites, build and 360 Chromium cases. Main matches the tested tree.
- Workspace extensions 2/4. PR #186 feat/w186 at bdb75d346390db399fa97208f4eabc1b7c043f86 merged as f5c93c8e090890da831043866efdc4929ee27f0a. Linear assembly patterns with signed world axes, independent copies, viewport preview and one undo. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52851886996) passed 130 suites, production build and 361 Chromium cases. Main matches the tested tree. Packages 8/8 for documented scope, reuse 10/10.
- Workspace extensions 3/4. PR #187 feat/w187 at ba578d38adac172015e8b232c791574035838fd3 merged as 6ef9602074cafe2273c5227ef3aed69685622080. Offset U/V sketch mirror with independent linked contours, signed dimension edits and shared parameter selects. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52903501816) passed 131 suites, production build and 362 Chromium cases. Main matches the tested tree. Packages 8/8 for documented scope, reuse 10/10.
- Workspace extensions 4/4. PR #188 feat/w188 at e333194a421b46aebbc9cf2e2cdf623c7235db8c merged as f08e1e3778abe145597a7d3b31e18d286df53279. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52907945570) passed 132 suites, production build and 363 Chromium cases. Main matches the tested tree. All 17 former demo entries route to commands. Packages 8/8 for documented scope, reuse 10/10.
- Three isolated probes on 6ef9602 produced evidence only. Assembly patterns can reuse cached inspection bounds and solved poses. Exclude touching boxes, mark missing bounds, warn without claiming solid interference. A rotated cylinder gave a false positive. OCCT accepted lateral breakout and through cuts when blind-hole stock shrank. Preserve generic cuts via explicit recipe metadata before adding rebuild guards. Production entry for #188 was 2.33 MB uncompressed including CSS and HTML. Measure lazy DrawingWorkspace and sheetDxf together. OCCT WASM already loads on demand.
- Three approved follow-ups delivered (3/3). All three PRs passed 132 suites, production build and full Chromium on the intended base before squash merge. Push CI also passed on each main commit.
- #189 feat/pattern-warnings 227cf0359dcbd821f9b7eca3ce8f8c0e06b26a2c merged as 81995189478f1550712ad7868b5a461f8b522f65. [363 browser cases](https://github.com/Do4ent/CADGUI/actions/runs/52915376996). Preview warnings compare transformed boxes, skip touching faces and disclose unavailable bounds. Solid interference is a separate check.
- #190 feat/hole-guards ebf9e87b496dc815e7c28e1808b491643890d665 merged as 263cc5d035cb4eddfc6f4cfd2a24a4ee5b569dca. [363 browser cases](https://github.com/Do4ent/CADGUI/actions/runs/52941657883). Schema 53 guards new blind holes during rebuild and preserves legacy unmarked cuts. Shared field units are announced once.
- #191 feat/lazy-189 8a00041f309cf054ae8f0f871e33b3287fe49b69 merged as 86fd78f92102f644b3d91752da473267480eacc0. [366 browser cases](https://github.com/Do4ent/CADGUI/actions/runs/52947169219). [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/52950840013) passed. Local main matches the tested tree. On-demand drawing and DXF modules reduced isolated entry bytes by 18.2% with a first-use cost recorded in docs/WORKSPACE_EXTENSIONS.md. Loading queues drawing actions per document and discards stale DXF results.
- Sketch and hole follow-ups 1/3. #192 feat/line-int fe6957aba5fa9b19f2f9d627219e39f786234ed4 merged as ca4f60bfe3d08c36582790799c8a0c02266b5195. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52961389361) passed 132 suites, production build and 367 Chromium cases. Main matches the tested tree. Mirror by angle and signed offset reuses both solvers and records rotated axes in schema 54. Independent snapshots retain editable dimensions. Focused Chromium verified volume 24 to 60 mm³ and native reopen. Tiny nonzero frame angles must survive on long fixed segments.
- Sketch and hole follow-ups 2/3 (27/28 tracked items). #193 feat/link-int c0cfc5ced0e3bf7e4d140dfd58d170be3d122983 merged as 41635dcdbfd850899b111f059a5a80ad65d95a00. [CI](https://github.com/Do4ent/CADGUI/actions/runs/52976116763) passed 132 suites, production build and 368 Chromium cases. Main matches the tested tree. Optional mirrorLink in schema 55 propagates source edits through chains and inner contours. The linked profile and its extrusion survived undo, redo, reopen, source deletion and explicit detach. Independent snapshots remain the default. Changing the contour set requires detachment.
- Sketch and hole follow-ups 3/3 (28/28 tracked items in this scope). #194 feat/hole-int-194 f8ab03288c8bba7a9f8f47e5bbf5c5876fc8c51a merged as 64e6ccae5bb380abb308f7150797489df216a81e. [PR CI](https://github.com/Do4ent/CADGUI/actions/runs/52987684674) passed 132 suites, production build and 368 Chromium cases. [Main CI](https://github.com/Do4ent/CADGUI/actions/runs/52993782636) passed. Local main matches the tested tree. Select Глухое отверстие in feature history and choose Изменить отверстие to edit center, diameter, cap and depth together. Existing schema 53, linked mirror updates, dependent cuts, history and legacy unmarked behavior are preserved. The solver accepts changes in rim angle for projected radius constraints.
- Hole extensions 1/4. #195 feat/through-int 5446f9f03917b666c278626efd82f940ea1d3fb1 merged as cf19625d596f1ac4be379f0031991dadbcd99064. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53019547151) passed 132 suites, production build and 369 Chromium cases. Main matches the tested tree. Schema 56 tracks through holes on rectangular XY extrusion caps. The section shows the exit or remaining floor. Previous 28 scoped deliveries complete.
- Hole extensions 2/4. #196 feat/sink-int 899802586283a15ec2afa6292de63a52e403bf00 merged as 0cbdb27987a73790bf418055bdbc450e197ef719. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53027451638) passed 132 suites, production build and 370 Chromium cases. Main matches the tested tree. Prior #195 main CI 53023732449 passed. Schema 57 stores optional countersinks for both hole types on rectangular XY extrusion caps. Previous 28 scoped deliveries complete.
- Hole extensions 3/4. #197 feat/step-int ee3d4a8a2b68571168bd29fe770f7bf86680aabe merged as 22361d60123ada4476a26dc2950326254d3bc166. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53116135120) passed the production build and 371 Chromium cases. Local 132 suites passed. Main matches the tested tree. Prior #196 main CI 53031912935 passed. Schema 58 stores counterbores for both hole types on rectangular XY extrusion caps. Shoulder and floor replay independently. Previous 28 scoped deliveries complete.
- Hole extensions 4/4. #198 feat/thread-int 4cc9c7f9221f33dca3a4cd7f58fd624a6d2824ab merged as b93660411b55b2c3116820815465b8de43567d16. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53124263864) passed the production build and 372 Chromium cases. Local 132 suites passed. Main matches the tested tree. Prior #197 main CI 53119117875 passed. Schema 59 stores metric thread annotations. Solid geometry represents the tap drill without helical flanks. Tracked scope 32/32 including previous 28 deliveries.
- Drawing tab preloading. #199 feat/warm-int 316024ff80ba2e371010bb9dae28f1f273485768 merged as a61f68913d4b978880236008503fa6dac96a47f6. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53139180500) passed the production build and 374 Chromium cases. Local 133 suites passed. Main matches the tested tree. Prior #198 main CI 53127350780 passed. Median click-to-sheet after 600 ms hover fell from 90.4 to 56.1 ms locally. Assembly-only and brief pass controls made no drawing requests. Previous 32 deliveries complete, one additional accepted follow-up delivered.
- Local maintenance. #200 feat/worktree-clean f044e8134e9b3587434d5c2533eeeef7bbfaa4fe merged as a113e8678cfbf4f9d69a3d7e791cf19013d44416. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53160673059) passed 134 suites, production build and 374 Chromium cases. Prior #199 main CI 53143195785 passed. Installed post-merge in primary CADGUI. First fast-forward removed 25 released worktrees, recovering 1.314 GiB. All 426 other local branch refs unchanged. Preview returned zero eligible. See docs/WORKTREE_CLEANUP.md. Previous 32 deliveries and two follow-ups complete.
- CI optimization. #201 feat/ci-201 da28cd1679fafea595127a272382d8e2b3495f45 merged as ebb8719575c5eac559534dda14aa8b1ee72d9aae. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53165729282) passed 135 suites, production build and 374 Chromium cases. Main runs 53164412858 and 53170680778 passed. #202 docs/ci-scope-202 95cef0725fa6fb07a9216350aabef00d3b80d20f merged as 13b935e4bed92b01ffe626781d9572ec56600aa7. [Markdown PR](https://github.com/Do4ent/CADGUI/actions/runs/53170789532) passed in 11 s, [manual full](https://github.com/Do4ent/CADGUI/actions/runs/53170802851) passed on same commit in 32m46s. [Main push](https://github.com/Do4ent/CADGUI/actions/runs/53175702327) passed in 9 s. Both integration worktrees auto-removed. Previous 32 deliveries and three follow-ups complete.
- Assembly pattern interference. #203 feat/interference-int 99e3a25dd2ed198a162356dbe0bc8824c6ff7c0b merged as 6ee06bfc026f209ae1689d253802e45c857ca717. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53176604963) passed 135 suites, production build and 375 Chromium cases. Local main matches the tested tree. Optional common solid volume checks use solved world poses, report partial results, skip surface candidates, support cancellation and discard obsolete work. Previous 32 deliveries and four follow-ups complete.
- AnyIO probe. #204 feat/pytest-int 8a99158153ca2c87fcfed1dc1eb31b220c171cc6 merged as 7886a1cf9fdf35bb49cd4b736679b418cba47dbb. [CI](https://github.com/Do4ent/CADGUI/actions/runs/53196647127) passed 135 suites, production build and 375 Chromium cases. Main matches the tested tree. Local pytest 9.2.0 with AnyIO 4.15.0 and 4.17.0 preserved 375 IDs and passed three probes each. Prior 36 tracked deliveries complete. Item 37 awaits published pytest 10.
- Whole-assembly interference. #205 feat/assembly-check-int 920e48060dce8576b850a59125ae45a88a81672a merged as c1d3aa370b107175304b42acaa1bb3e70f79eb36. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53202741481) passed 136 suites, production build and 376 Chromium cases. Main matches the tested tree. Local checks included five Chromium cases and 12 mm³ overlap, move, recheck and Undo. Integration worktree released. Cleanup retained partial worker trees pairs-205, qa-205 and ui-205. Previous main run 53200336720 passed. 37 of 38 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly interference highlights. #206 feat/highlight-int d30c2c567e235ffe7a0667e2fde26a9d801b61bc merged as 109481211398dea2f84fe83aa135da34e0779853. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53213957251) passed 136 suites, production build and 376 Chromium tests. Main matches the tested tree. Local checks included three Chromium scenarios, UI pagination and visual inspection of two colored occurrences. Integration checkout released. Partial worker checkouts retained by cleanup. Previous main run 53206447225 passed. 38 of 39 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly intersection inspection. #207 feat/inspect-int f0429b933446425af450f738932eb1e0249e33a7 merged as eb10b563106f9c248f9f50916bae92af1bf1f58d. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53219662805) passed 137 suites, production build and 376 Chromium tests. Main matches the tested tree. Local checks included five Chromium scenarios and production screenshots of the isolated pair, red 12 mm³ overlap, framing and restored view. Integration checkout released. Partial worker checkouts retained by cleanup. Previous main run 53218575141 passed. The three inspection controls count as one delivery. 39 of 40 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly clearance. #208 feat/clearance-int bce68616b93a631d28a1e73ff0322bf77c4c31a1 merged as 91262c43a8fa6a467e2d6833d09c88a1e2a14e16. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53255628868) passed 139 suites, production build and 377 Chromium tests. Main matches the tested tree. Local checks included four Chromium scenarios and a screenshot of a 1 mm violation. OCCT measures solid pairs and display meshes approximate the dimension endpoints. Integration checkout released. Partial worker checkouts retained by cleanup. Previous main run 53223335356 passed. The three clearance modes count as one delivery. 40 of 41 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly reports. #209 feat/report-int cf6d802d74de1f81db1e84b8eaa1f0ae5fd69d9b merged as 93cd8d3a7d428e2f2fdbe623b75fa57671bc9300. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53261081262) passed 141 suites, production build and 378 Chromium tests. Main matches the tested tree. Local checks included four Chromium scenarios and inspected CSV and PDF downloads. All rows are exported, PDF images cover the first 12 pairs. Integration checkout released. Partial worker checkouts retained by cleanup. Previous main run 53259823956 passed. Both formats count as one delivery. 41 of 42 scoped deliveries complete. Item 37 awaits published pytest 10.
- Mechanism collision control. #210 feat/motion-int fd0d15d3eea337bf5607af9524cc1f659c00ffd9 merged as 3a873b0d3e237b3977f84521e009ed79f973e03e. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53266377550) passed 142 suites, production build and 379 Chromium tests. Main matches the tested tree. Local checks included four Chromium scenarios and inspected trajectory screenshot. Warn checks the requested pose, Stop commits the last sampled clear pose and Path is read-only. Samples can miss collisions between steps. Integration checkout released. Partial worker checkouts retained by cleanup. Previous main run 53265287442 passed. Three modes count as one delivery. 42 of 43 scoped deliveries complete. Item 37 awaits published pytest 10.
- Adaptive mechanism collisions. #211 feat/adaptive-int d643d8945158ed38557aeb63be7960c7421d7478 merged as d6a4728a3a9c64a0b0a2aff7b48fc9c049404043. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53300082820) passed 143 suites, production build and 379 Chromium tests. Main matches the tested tree. Optional subdivision in Stop and Path found the 2.248535 to 2.250977 mm bracket. Shorter overlaps can still be missed. Integration checkout released. Partial worker trees retained. Previous main run 53270652784 passed. 43 of 44 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly model tree. #212 feat/model-int e54a1c375cb22ea715a2864ca413b9f67ca9afdf merged as fb3bb19ad9e9774f8c1b8d41d43a1d1311c0eb51. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53309298465) passed 144 suites, production build and 380 Chromium tests. Main matches the tested tree. Local checks included 10 Chromium cases and a screenshot of the selected nested shaft. Shows occurrence paths, selection, filtered ancestors, total and visible counts and per-document temporary visibility. Show All works in occurrence-only assemblies. Integration checkout released. Partial worker trees retained. Previous main run 53303752440 passed. Three parallel tasks count as one delivery. 44 of 45 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly tree branch disclosure. #213 feat/fold-int a8a47ab87c69f8f6b9f83ca820f0e4274949cb3c merged as fe3190f1cf8087afb7e5e576190763f60e52c486. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53318209406) passed 144 suites, production build and 380 Chromium tests. Main matches the tested tree. Eight local Chromium cases included CSV and nested BOM counts. Inspected screenshot of simultaneous open and folded branches. Per-document folds last through switches and page reload in the same browser tab. Filtering temporarily opens matching paths. Integration checkout released. Partial worker trees retained. Previous main run 53314093933 passed. Three parallel tasks count as one delivery. 45 of 46 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly browser search, bulk actions and scale. #214 feat/tree-int-214 7ff4f84fcf45f43d098292924954b3ea49107368 merged as f21435a9916a692a69c03e2223641d2514ce93bd. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53325072877) passed 146 suites, production build and 381 Chromium tests. Main matches the tested tree. Six local Chromium cases included round trip of 100 groups and 100 occurrences. Synthetic projection tests verified 10,000 occurrences. Optional designations require schema 60. Integration checkout released. Partial worker trees retained. Previous main run 53323418953 passed. Three parallel tasks count as one delivery. 46 of 47 scoped deliveries complete. Item 37 awaits published pytest 10.
- Assembly viewport framing. #215 feat/fit-int-215 e9be55a8f904405860366fa60d73bebbcbb6d618 merged as 5ed4ee411616e763219ac72eaee85abb9bf0ac43. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53339225108) passed 147 suites, production build and 381 Chromium tests. Main matches the tested tree. Ten local Chromium scenarios included actual pixel checks for 100 visible translated occurrences after loading, local Fit and global F. Compared before and after isometric screenshots. Prior main run 53328383667 passed. Released integration and inspection checkouts. Partial test checkout retained. 47 of 48 scoped deliveries complete. Item 37 awaits published pytest 10.
- Workflow update. #216 docs/automatic-findings-216 d1059881ba58e9fe7a49c1d17ea8beb30c4497ca merged as fa00fd4a8d2af3e3363ef5d85ee5a64d7714120f. [Documentation CI](https://github.com/Do4ent/CADGUI/actions/runs/53342433719) passed 41 checks. Local scope checks and diff checks passed. User-level and repository incidental-findings skills match. Workflow-only update, product delivery count unchanged at 47 of 48.
- Large assembly rendering. #217 feat/scale-int-217 6fa0080515fc72abaabf6773e71a3ac9d01d8aa7 merged as ad8e5d72cba7b38f16a8ba9d72c32c1f66241202. [Full CI](https://github.com/Do4ent/CADGUI/actions/runs/53344963888) passed 149 suites, production build and 382 Chromium tests. Main matches the tested tree. Local runs covered 13 distinct browser cases. For 100 shared boxes the WebGL probe measured 104 vs 5 indexed box draws per frame and 17.3 vs 13.9 MB post-GC JS heap. Chromium verified one instanced draw containing 1,000 copies, search and JSON round trip. Limits remain 100 groups, 99 mates and 100 occurrences per pattern. Integration checkout released. Partial worker checkouts retained. 48 of 49 scoped deliveries complete. Item 37 awaits published pytest 10.

## Resume

Run git fetch origin main and gh run view 53348286992. Apply engineering and incidental-findings skills. Immediately address authorized findings and verify the outcome. Keep pytest cap until published 10 passes python scripts/check_pytest_compat.py --pytest10 and full E2E. Consider large assembly tree and properties panel virtualization with existing keyboard navigation and filters. A full clearance scan can still require 499,500 checks.
