# BendCore CAD Pro | Reuse assessment

Baseline [aee1697](https://github.com/Do4ent/CADGUI/tree/aee1697), 13 December 2026. This is a technical assessment. The probes run outside the application. No production dependencies or document versions change.

## P1-06 | Feature history and modeling

**First delivery.** Use a single dependency graph for extrusion, revolution, cut, fusion and body booleans. Reuse [Graphlib 4.1.0](https://www.npmjs.com/package/@dagrejs/graphlib/v/4.1.0) (MIT) for edges and cycle diagnostics and [TinyQueue 3.0.0](https://github.com/mourner/tinyqueue) (ISC) for choosing the ready operation with the lowest saved rank. Compare this pair against simply using TinyQueue with the existing input maps before taking both dependencies. A separate heap is only needed to implement priority efficiently. The current scheduler repeatedly scans nodes.

[cutGraph.ts](../../src/sketch/cutGraph.ts) and [rootFeatureOrder.ts](../../src/sketch/rootFeatureOrder.ts) currently schedule two groups separately. Preserve the legacy default order on schema 30, reject a saved permutation that puts a consumer before its producer, and keep suppression barriers. History, rebuild and Undo must use the same order. Test extrusion → cut → independent revolution → fusion, invalid moves, append, deletion, suppression and native reopen. The graph library cannot decide these product rules.

**Measured behavior.** With 1,000 deterministic synthetic dependency graphs of 12 cuts and fusions, Graphlib's ordinary topological sort returned a different valid order from BendCore on 994 arbitrary rank lists. Repeating with already dependency-valid priorities still yielded 817 differences. The priority queue matched BendCore on all 1,000 graphs in both runs. These are ordering comparisons, not speed tests or 1,000 CAD files. One synthetic mixed example and one cycle also passed. Confirm how the ESM-only TinyQueue loads in the project's CommonJS test harness.

**Use the pinned kernel first.** [occt-wasm 5.15.0](https://www.npmjs.com/package/occt-wasm/v/5.15.0) already exposes fillet, chamfer, loft, sweep, shell, draft, offset and Boolean history. The [worker request union](../../src/kernel/types.ts) lacks those modifier commands. A 20 mm cube with one 2 mm edge fillet or equal-distance chamfer produced a valid saved and reopened BREP of 7,982.831853 or 7,960 mm³ respectively. Build selection and parameter validation, then kernel requests, then history records. Reject failed operations atomically. Never save a transient kernel handle or triangle number as an edge reference.

**Separate kernel migration.** [5.16](https://github.com/andymai/occt-wasm/releases/tag/v5.16.0) adds generating operation history. [5.18](https://github.com/andymai/occt-wasm/releases/tag/v5.18.0) adds indexed lineage. [5.27.0](https://www.npmjs.com/package/occt-wasm/v/5.27.0) opened one box BREP from 5.15, exposed caps and side lineage for a circular extrusion, then reported changed, generated and deleted topology after a cut. Five unchanged faces mapped to the result. These are operation-local indices. Keep source feature IDs, sketch edge keys and explicit lost or ambiguous states. Verify splits, merges, edits, Undo, loops of save and reopen and a corpus of real files. [model.ts](../../src/kernel/model.ts) currently requires the exact kernel version. Keep old data readable, update [distribution notices](../../THIRD_PARTY_NOTICES.md) and preserve replaceable WASM plus corresponding build sources. The new package declares MIT or Apache-2.0 for wrapper code and LGPL-2.1-only with the OCCT exception for the kernel.

## P1-07 | Workspaces

| Area and candidate | Evidence and integration gate |
|---|---|
| Sketch constraints — [PlaneGCS 1.3.0](https://github.com/Salusoft89/planegcs), LGPL-2.0-or-later | [Chromium worker comparison](../../tests/planegcs/README.md) checks signed offsets, directed angles, fixed-arc tangency, equal lengths, movable arc radii, DOF, residuals and conflict IDs. Test dependency only. BendCore retains its solver and identifies linear conflicts and incompatible length or angle dimensions in the editor. |
| Assembly — [Ansatz 0.3.0](https://github.com/LAU-MARS/Ansatz/tree/v0.3.0), MIT | A Node test with one grounded body and one revolute joint left one DOF. Driving it to 0.4 radians yielded zero DOF. The npm build targets Node. Test a [web build](https://github.com/LAU-MARS/Ansatz/tree/v0.3.0/crates/ansatz-wasm/smoke/web) in the worker, use the [versioned schema](https://github.com/LAU-MARS/Ansatz/blob/v0.3.0/schema/model.schema.json) because shipped types omit joint fields, and test angle zero on repeated solves. Keep the current deterministic placement path for existing mates. [FreeCAD OndselSolver](https://github.com/FreeCAD/OndselSolver) is a native fallback needing C++ integration. |
| DXF — [dxf-parser 1.1.2](https://github.com/gdsestimating/dxf-parser) and [@tarikjabiri/dxf 2.10.1](https://github.com/dxfjs/writer), MIT | [Current importer](../../src/drawing/exchange/vector.ts) supports LINE, TEXT and MTEXT. A synthetic circle and arc retained radii and the quarter-turn angle. The writer emitted ACAD_TABLE with Cyrillic text, but the parser omitted it. Support curves first. Keep size and unit guards, Y-axis conversion and explicit omission warnings. Retain native BOM links, exploded export and CSV. Require external CAD fixtures before claiming editable table exchange. |
| Tubing — existing OCCT | Test a hollow section along a tangent line–arc–line with sweep. Verify end orientation and volume against annular area times path length. Develop cut lengths and bend schedules separately. |
| Sheet metal — [FreeCAD SheetMetal](https://github.com/shaise/FreeCAD_SheetMetal), LGPL-2.1 | Evaluate a desktop STEP → unfold → DXF workflow on constant thickness parts with known K-factor, bend marks and measured flat lengths. Needs FreeCAD and Python. STEP does not preserve BendCore history. No browser integration tested. |

## P1-08 | Responsiveness and recovery

- [TanStack Virtual](https://tanstack.com/virtual/latest/docs/introduction) 3.14.34, MIT, supports React 18. [FeatureHistoryTree](../../src/sketch/FeatureHistoryTree.tsx) renders every row. Prototype a 10,000-row tree, scroll before focusing an off-screen item, and test Home, End, search and screen-reader position.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) is already transitive at 0.7.8, MIT. Evaluate a compatible supported direct pin. Keep triangle order with indirect indexing and filter clipped hits before accepting the nearest visible face in [ExactModelLayer](../../src/kernel/ExactModelLayer.tsx). Compare face IDs and latency with the existing raycast.
- [idb 8.0.4](https://github.com/jakearchibald/idb), ISC, wraps IndexedDB. [Workspace recovery](../../src/editor/useEditorDocuments.ts) currently serializes tabs to localStorage. Test transactional recovery of large BREP documents, quota errors, interrupted writes and legacy fallback before removing any older recovery data.

These three candidates were inspected, not benchmarked. Review licenses and redistribution obligations for each pinned artifact before shipping. Keep native documents, semantic identities, application commands, transactional rebuilds and Undo owned by BendCore.

## Reproduce four isolated probes

Run from the repository root at the baseline with Node 24 and npm. The disposable directory prevents changes to the application's lockfile. The scripts use synthetic data and exit after each run. Production workers must release their shape handles.

```sh
set -e
root="$PWD"
lab="$(mktemp -d)"
cp docs/reuse/*.mjs docs/reuse/*.cjs "$lab/"
cd "$lab"
npm install --ignore-scripts --no-audit --no-fund @dagrejs/graphlib@4.1.0 tinyqueue@3.0.0 esbuild@0.25.12 occt-old@npm:occt-wasm@5.15.0 occt-wasm@5.27.0 dxf-parser@1.1.2 @tarikjabiri/dxf@2.10.1
node_modules/.bin/esbuild "$root/src/sketch/cutGraph.ts" --bundle --platform=node --outfile=cutGraph.cjs
node check.mjs
node drawing.cjs
node modifiers.mjs
node lineage.mjs
```
