# Workspace extensions after P1-07

The accepted workspace audit covered 17 Ribbon entries. This follow-up
tracks the four entries that were unavailable at that point. Each row is
one scoped delivery. Keep its count separate from the eight original
packages and from any estimate of product maturity.

| Step | Command | Scope and acceptance | Status |
| --- | --- | --- | --- |
| 1 | Отверстие | Blind circular hole on a terminal rectangular XY extrusion. Check both cap roles, signed depth, volume, placement, cancellation, history and reopen. | Implemented |
| 2 | Массив | Linear pattern of assembly occurrences. Reuse shared source bodies and occurrence transforms. Validate count, step, axis and names. Verify atomic undo and reopen. | Implemented |
| 3 | Зеркало | Mirror a sketch profile about a selected axis in the sketch plane. Validate geometry, winding, references, constraints and double reflection. | Implemented |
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

## Linear assembly pattern

Choose Сборка → Массив or Линейный массив in the occurrence panel.
Select an occurrence, a world axis, total count, signed step in millimeters
and a name prefix. Count includes the seed. For example, count 3 with
step −10 along Y adds two copies at −10 and −20 mm relative to the seed.

The preview affects only the assembly viewport. Confirm to add all copies
in one edit. Cancel or Escape discards the preview. Undo removes all copies.
Each copy shares the exact source body and stays in the same parent group.
It takes the resolved pose of the seed, including any mate-driven motion at
creation. Copies have independent placement and no inherited mates.
There is no persistent pattern feature or collision check.

The document limit is 100 occurrences. Names start at suffix 2 and cannot
reuse an existing occurrence or group name. The command checks the local
and world placement bounds before committing.

Run `node src/documents/assemblyPattern.test.cjs` and
`pytest -q e2e/test_assembly_pattern.py` against the preview server.

## Sketch mirror

Select a sketch and choose Эскиз → Зеркало or Зеркало эскиза in the sketch
panel. In the local sketch plane, U is horizontal and V is vertical. The
offset is the perpendicular coordinate of the mirror line in millimeters.
For example, V with offset 5 maps (2, 3) to (8, 3).

The dialog draws the source as a solid line and the copy as a dashed line.
Give the copy a unique name. Confirmation adds the sketch and its independent
inner contours in one undoable edit. Cancel discards the preview. The copy
keeps its plane and reflects fixed supports, signed dimensions, directed
angles and arc traversal. The width and height editors display magnitudes
and preserve the signed direction when editing. Extrude the new sketch to
create a separate solid. Later changes to the source do not drive the copy.

The command supports the two offset axes in the sketch plane. Arbitrary
lines, mirrored solid features and assembly symmetry remain separate work.
The document limit of 20 sketches includes each copied inner contour.

Run `node src/sketch/mirror.test.cjs` and
`pytest -q e2e/test_sketch_mirror.py` against the preview server.

## Accepted follow-up work

These improvements are tracked separately from the four Ribbon entries.

- Add a combined hole editor for center, diameter, cap and depth. Recheck
  wall clearance and thickness on rebuild. Test invalid edits and rollback.
- Extend hole types to through holes, countersinks, counterbores and threads.
  Verify cut volume and distinguish thread annotations from modeled geometry.
- Measure production bundle and first-load costs. Split optional modules at
  actual load boundaries and check cold start and first command latency.
- Add a lightweight CI path for documentation and skill-only changes. Test
  rename, deletion, mixed changes and missing diff data. Preserve full
  verification for application, test, build and workflow changes.

- Shared parameter selects are implemented in the hole, pattern and mirror
  dialogs. Reuse them as more parameter dialogs are updated.
- Add collision diagnostics to the assembly pattern preview. Distinguish
  overlapping bounding boxes from verified solid interference.
- Verify AnyIO compatibility before adopting pytest 10. The current test
  requirements cap pytest below 10 and do not directly install AnyIO.
