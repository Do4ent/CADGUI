# Sheet metal reference measurements

## Single bend

BendCore builds a constant-width solid with two straight lengths measured to
their tangent points. The inner radius is positive. The turn is 1–180 degrees.
The operator supplies the ANSI K-factor (0–1) for the material and process.
For a turn in radians, allowance equals (inner radius + K × thickness) × turn.
The blank adds the allowance to both straight lengths. Its bend line bisects
that allowance. K changes the blank, while the formed solid retains the same
two radii and volume.

## Reproduce the comparison

Use FreeCAD 1.0, NetworkX 3.4.2 and
[FreeCAD SheetMetal](https://github.com/shaise/FreeCAD_SheetMetal/tree/fdb37c35780a9544238ad12448953fc1098a48d7).
Make the workbench, FreeCAD, Draft, Ext and BIM modules importable in the
FreeCAD Python environment. Run from the repository root after npm ci.

```sh
node tests/sheet-metal/export.cjs /tmp/sheet-checks
python3 tests/sheet-metal/reference.py /tmp/sheet-checks /tmp/measured.json
```

The Python script reads the STEP solid, unfolds from the inlet face and
measures the flat length, width, bend line and formed volume. Only the K-factor
comes from the parameter file. Compare the output to reference.json within
1e-6 mm for lengths and 1e-6 mm³ for volume. The Node tests compare the
stored measurements against calculations and parsed DXF coordinates.
No FreeCAD code runs in the browser or CI.

The four cases share a 50 mm width, 2 mm thickness, 4 mm inner radius
and 60 and 40 mm tangent lengths. The 90° case at K = 0.4 yields a
107.539822 mm blank with the bend line 63.769911 mm from the inlet.
The DXF has a closed CUT polyline and a BEND line in millimeters.

## Two-bend Z-profile

The kernel request `sheet-z` accepts the same dimensions plus a positive
straight web measured between tangent points. The two turns have equal
magnitude (1–90 degrees) and opposite signs. The second arc swaps inner
and outer radii. The section is extruded across the width as one solid.
Changing K affects the blank only.

For allowance A per bend, the blank is inlet + web + outlet + 2A.
The BEND lines are at inlet + A/2 and inlet + web + 3A/2. With the
90° case above and a 30 mm web the expected length is 145.079645 mm,
with marks at 63.769911 and 101.309734 mm. FreeCAD 1.0.0 confirmed both positions and the blank dimensions.

The export script also writes z90.step, z90.json and z90.dxf. The FreeCAD
script checks both bend lines, width, length and volume and writes
z90-measured.json alongside the STEP on success. Compare the output with
[z90-reference.json](z90-reference.json) using the tolerances above.
The fixture comes from the STEP export at commit 0566143. CI compares
the analytical volume, blank length and both bend centers with the
measurements and independently checks the DXF outline and both BEND lines.

In **Точная геометрия**, choose **Создать Z-профиль**. The preview
shows both bend zones and their centerlines. Select the body to edit it
or choose **Развёртка DXF**. Schema 48 stores the dimensions as sheetZ. Arbitrary
unfolding, reliefs and automatic K selection remain outside this scope.

## Ordered strip

The same commands export and independently unfold mixed.step. Compare
mixed-measured.json with [mixed-reference.json](mixed-reference.json). The
50 × 2 mm strip has an inlet of 60 mm, followed by turns of +90°, −60° and
+45° with inside radii of 4, 6 and 3 mm and outgoing tangents of 30, 40 and
25 mm. FreeCAD 1.0.0 with the pinned SheetMetal revision above measured the
formed volume, developed length, width and all three bend centers. The DXF
test reads the CUT outline and BEND entities in both editing states.

The recipe covers a constant-width strip with 1–16 parallel bends. The
geometric mid-thickness determines the formed volume. ANSI K determines
stock length and therefore blank volume. For K other than 0.5 the two
volumes differ. The worker checks the formed section for contact even when
the user edits a blank. Arbitrary STEP unfolding, reliefs and intersecting
bend axes are outside this command.
