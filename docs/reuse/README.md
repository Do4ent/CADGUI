# BendCore CAD Pro | Reuse assessment

Baseline [aee1697](https://github.com/Do4ent/CADGUI/tree/aee1697), 13 December 2026. This is a technical assessment. The probes run outside the application. No production dependencies or document versions change.

## P1-06 | Feature history and modeling

**First delivery.** Use a single dependency graph for extrusion, revolution, cut, fusion and body booleans. Reuse [Graphlib 4.1.0](https://www.npmjs.com/package/@dagrejs/graphlib/v/4.1.0) (MIT) for edges and cycle diagnostics and [TinyQueue 3.0.0](https://github.com/mourner/tinyqueue) (ISC) for choosing the ready operation with the lowest saved rank. Compare this pair against simply using TinyQueue with the existing input maps before taking both dependencies. A separate heap is only needed to implement priority efficiently. The current scheduler repeatedly scans nodes.

[cutGraph.ts](../../src/sketch/cutGraph.ts) and [rootFeatureOrder.ts](../../src/sketch/rootFeatureOrder.ts) currently schedule two groups separately. Preserve the legacy default order on schema 30, reject a saved permutation that puts a consumer before its producer, and keep suppression barriers. History, rebuild and Undo must use the same order. Test extrusion → cut → independent revolution → fusion, invalid moves, append, deletion, suppression and native reopen. The graph library cannot decide these product rules.

**Measured behavior.** With 1,000 deterministic synthetic dependency graphs of 12 cuts and fusions, Graphlib's ordinary topological sort returned a different valid order from BendCore on 994 arbitrary rank lists. Repeating with already dependency-valid priorities still yielded 817 differences. The priority queue matched BendCore on all 1,000 graphs in both runs. These are ordering comparisons, not speed tests or 1,000 CAD files. One synthetic mixed example and one cycle also passed. Confirm how the ESM-only TinyQueue loads in the project's CommonJS test harness.

**Use the pinned kernel first.** [occt-wasm 5.15.0](https://www.npmjs.com/package/occt-wasm/v/5.15.0) already exposes fillet, chamfer, loft, sweep, shell, draft, offset and Boolean history. The [worker request union](../../src/kernel/types.ts) lacks those modifier commands. A 20 mm cube with one 2 mm edge fillet or equal-distance chamfer produced a valid saved and reopened BREP of 7,982.831853 or 7,960 mm³ respectively. Build selection and parameter validation, then kernel requests, then history records. Reject failed operations atomically. Never save a transient kernel handle or triangle number as an edge reference.

**Separate kernel migration.** [5.16](https://github.com/andymai/occt-wasm/releases/tag/v5.16.0) adds generating operation history. [5.18](https://github.com/andymai/occt-wasm/releases/tag/v5.18.0) adds indexed lineage. [5.27.0](https://www.npmjs.com/package/occt-wasm/v/5.27.0) opened one box BREP from 5.15, exposed caps and side lineage for a circular extrusion, then reported changed, generated and deleted topology after a cut. Five unchanged faces mapped to the result. These are operation-local indices. Keep source feature IDs, sketch edge keys and explicit lost or ambiguous states. Verify splits, merges, edits, Undo, loops of save and reopen and a corpus of real files. [model.ts](../../src/kernel/model.ts) currently requires the exact kernel version. Keep old data readable, update [distribution notices](../../THIRD_PARTY_NOTICES.md) and preserve replaceable WASM plus corresponding build sources. The new package declares MIT or Apache-2.0 for wrapper code and LGPL-2.1-only with the OCCT exception for the kernel.

## P1-07 | Workspaces

Driven sliders reuse the hinge direction validator and normalization, coaxial travel bounds and Three.js [Vector3.addScaledVector](https://threejs.org/docs/#Vector3.addScaledVector) (MIT). The [Ansatz prismatic comparison](../../tests/ansatz/README.md) runs in tests only.

Hinge and coaxial angular limits reuse the axial interval check with the existing signed angle validator. The allowed range is a single closed interval within ±180°. It does not wrap through the ±180° boundary.

Axial travel uses the existing numeric field validator for decimal input and the same finite offset bounds as coaxial motion. Both the document parser and the assembly solver reject inverted ranges or offsets outside the interval. No extra solver or UI package is required.

For coaxial alignment, the same BREP face catalog supplies both cylinder frames. [Three.js Quaternion.setFromUnitVectors](https://threejs.org/docs/pages/Quaternion.html#setFromUnitVectors) rotates the follower to the nearer of the two equivalent axis directions. A projection of the follower midpoint onto the leader line sets the zero position. [Vector3.addScaledVector](https://threejs.org/docs/pages/Vector3.html#addScaledVector) applies signed travel in that frame. The existing Three.js hinge rotation turns the captured follower frame around the selected cylinder line before applying travel. The leader cylinder midpoint supplies the pivot. The direction comes from the original OCCT cylinder even if the solver chose the opposite direction for alignment. The acceptance fixture creates a shaft and cuts an actual bore from a second OCCT solid before mating occurrences in separate subassemblies.

For driven hinges, the installed [occt-wasm 5.27.0](https://github.com/andymai/occt-wasm) provides the cylinder frame and radius through `surfaceData`. The viewport uses `faceGroupsIndexed` to identify a face on the same BREP. Hinge creation and editing use the same analytic surface to obtain both the direction and the midpoint of the trimmed axial range. Existing WASM packaging and license notices apply unchanged. Tests cover a translated shaft, a rotated placement, a reflection and both walls of a bored cylinder.

| Area and candidate | Evidence and integration gate |
|---|---|
| Sketch constraints — [PlaneGCS 1.3.0](https://github.com/Salusoft89/planegcs), LGPL-2.0-or-later | [Chromium worker comparison](../../tests/planegcs/README.md) checks signed offsets, directed angles, fixed-arc tangency, equal lengths, movable arc radii, DOF, residuals and conflict IDs. Test dependency only. BendCore retains its solver and uses [coordinate paths, Graphlib and angular cycles](SKETCH_CONFLICTS.md) to explain rejected constraints. |
| Assembly — [Ansatz 0.5.0](https://github.com/LAU-MARS/Ansatz), MIT | [Chromium worker comparison](../../tests/ansatz/README.md) checks native and legacy placements, driven revolute joints, a closed triangle, residuals and conflicting IDs. The test build adapts the npm Node loader. The native driven hinge matches the offset revolute at 0.4 radians, on repeat and on return to zero. A second fixture compares a −0.6 radian drive with both anchors offset from their respective origins. For an oblique axis, the editor normalizes a copy of the direction for [Three.js Quaternion.setFromAxisAngle](https://threejs.org/docs/pages/Quaternion.html#setFromAxisAngle). An Ansatz fixture checks the offset and quaternion for a (0, 3, 4) direction. Production keeps native placement resolution. [FreeCAD OndselSolver](https://github.com/FreeCAD/OndselSolver) remains a C++ fallback. |
| DXF — [dxf-parser 1.1.2](https://github.com/gdsestimating/dxf-parser) and [@tarikjabiri/dxf 2.10.1](https://github.com/dxfjs/writer), MIT | [External fixtures and scope](../../tests/fixtures/dxf/README.md). DXF Writer emits circular geometry. dxf-parser independently checks measurements and block graphics in tests. The importer reads original groups for editable dimensions and ACAD_TABLE cells. Native BOM links remain separate from static DXF graphics. |
| Tubing — existing OCCT 5.27.0 | [Verified scope](TUBES.md) covers an annular pipe sweep, a hollow concentric loft and open STEP skin export. Check volume, cap geometry, orientation, cut length, edits and native reopen. No additional runtime library. |
| Sheet metal — [FreeCAD SheetMetal](https://github.com/shaise/FreeCAD_SheetMetal), LGPL-2.1 | [Four STEP solids](../../tests/sheet-metal/README.md) unfolded in FreeCAD agree with the browser calculation and parsed DXF bend lines. OCCT constructs the formed part. FreeCAD is an external reference only. Multiple bends and reliefs remain open. |

## P1-08 | Responsiveness and recovery

- [TanStack Virtual](https://tanstack.com/virtual/latest/docs/introduction) React adapter 3.15.4, MIT. [FeatureHistoryTree](../../src/sketch/FeatureHistoryTree.tsx) windows lists from 200 rows, keeping the active descendant mounted. The inspector still renders all relation links.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) 0.10.1, MIT. The viewport attaches indirect BVHs to indexed meshes from 4,096 triangles and shares them across occurrences. A private map isolates the direct dependency from Drei's nested 0.7.8. See [measurements and limitations](../../tests/scale/README.md).
- [idb 8.0.4](https://github.com/jakearchibald/idb), ISC, wraps IndexedDB. [Workspace recovery](WORKSPACE_RECOVERY.md) retains the legacy slots, checks revisions before each indexed commit and archives damaged generations on explicit resume. Tests exercise blocked connections, quota and abort handling.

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
