# Workspace extensions after P1-07

The accepted workspace audit covered 17 Ribbon entries. This follow-up
tracks the four entries that were unavailable at that point. Each row is
one scoped delivery. Keep its count separate from the eight original
packages and from any estimate of product maturity.

| Step | Command | Scope and acceptance | Status |
| --- | --- | --- | --- |
| 1 | Отверстие | Blind circular hole on a terminal rectangular XY extrusion. Check both cap roles, signed depth, volume, placement, cancellation, history and reopen. | Implemented |
| 2 | Массив | Linear pattern of assembly occurrences. Reuse shared source bodies and occurrence transforms. Validate count, step, axis and names. Verify atomic undo and reopen. | Planned |
| 3 | Зеркало | Mirror a sketch profile about a selected axis in the sketch plane. Validate geometry, winding, references, constraints and double reflection. | Planned |
| 4 | Размер | Launch sketch dimension editing from the Ribbon. Reuse the constraint solver and show conflicts before commit. Test edits, cancellation, undo and reopen. | Planned |

## Blind circular hole

1. Extrude a rectangular sketch in XY. Choose an active extrusion that has
   no dependent modeling operations.
2. Select Модель → Отверстие or Создать отверстие in the sketch panel.
   Choose the target and its start or end cap. The default center is the
   center of the solved rectangle in world XY.
3. Enter the center coordinates, diameter and depth in millimeters.
   The circle must lie strictly inside the cap. Depth must be positive
   and less than the extrusion thickness.
4. Confirm to rebuild the solid. One undo removes the circular sketch and
   the cut together. Cancel leaves the source solid untouched.

The command reuses the existing circular sketch, named extrusion cap,
OCCT Boolean cut, rebuild order and document history. Edit the circle and
the cut separately in feature history. The initial placement checks apply
when creating the hole. Later edits use the existing sketch and cut rules.
There is no new file schema or independent hole feature record.

Through holes, threads, counterbores, countersinks, arbitrary planar faces
and multiple holes on an already cut body are outside this first delivery.

## Checks

- Run `node src/sketch/hole.test.cjs` with the OCCT WASM backend.
- Run `pytest -q e2e/test_hole.py e2e/test_workspace_ribbon.py` against the
  preview server. The 10 × 8 × 4 mm fixture with a 2 mm diameter hole
  2 mm deep must have a volume of 320 − 2π mm³ before and after reopen.
