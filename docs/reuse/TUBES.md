# P1-07 · Tubing and lofted surfaces

The existing occt-wasm 5.27.0 worker provides the required operations. The exact model accepts solids only. The optional outer surface travels directly to a STEP file without becoming a body in the document.

## Geometry

- The bent tube uses OCCT `pipe` with an annular face perpendicular to +X and a spine built from tangent line, circle and line edges. The centerline cut length is `inlet + radius × angle × π / 180 + outlet`. Volume is `π × wall × (diameter − wall) × cut length`.
- The reducer uses two ruled solid lofts with aligned circular sections and subtracts the bore. Radial wall is constant. Its volume follows the same expression with mean diameter and axial length. The outer surface uses an uncapped loft. Its area is `π × (R1 + R2) × hypot(length, R1 − R2)`.
- Each tube must be one valid solid with positive volume within 0.001% of the analytic value. Length inputs span 0.01 to 100,000 mm, bore diameter must be at least 0.01 mm and bend radius must exceed outside radius. An extreme taper probe stalled in OCCT. A conservative limit rejects radius changes greater than 100 times the axial length. Worker timeouts still apply.

## Data integrity and verification

Schema 36 adds optional tube parameters to exact bodies. Older documents migrate without rewriting their BREP. Reopening or restoring a tube rebuilds the parameters in the pinned kernel and compares the serialized BREP before enabling edits. A mismatch rejects JSON import. A failed workspace rebuild keeps snapshots available with unverified tube parameters detached and autosave paused. Original recovery records remain available. Byte equality is conservative and can reject geometrically equivalent BREP serialized by a different kernel.

Run `npm test` and `npm run build`. Against the production preview, run `python -m pytest -q e2e/test_tube.py`. The OCCT tests check bore clearance, face normals, geometric properties, BREP round trips, uncapped STEP readback and arena cleanup. Chromium covers edits, cancellation, Undo/Redo, reopened documents and mismatched parameters. Legacy display pipes remain independent.

## Signed planar routes

The kernel request `tube-route` takes diameter, wall and inlet followed by
a nonempty array of bends. Each bend has a centerline radius, a signed angle
in degrees and a straight length after the bend. The path starts along +X
in XY. Positive angles turn left. Sum every straight and the absolute arc
lengths for stock length. The annular section follows the tangent wire.
OCCT validity and volume checks do not prove global clearance between
nonadjacent segments. Keep routes clear of self-contact. In **Точная геометрия**, choose **Создать маршрут трубы** to add or
remove bends and inspect the cut length and volume. Select the body and
choose **Редактировать маршрут трубы** to update it in place. Schema 48
stores the ordered bends as tubeRoute and verifies the BREP on reopen.
