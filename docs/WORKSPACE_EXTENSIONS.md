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
| 4 | Размер | Launch sketch dimension editing from the Ribbon. Reuse the constraint solver and show conflicts before commit. Test edits, cancellation, undo and reopen. | Implemented |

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
OCCT Boolean cut, rebuild order and document history. New blind holes
carry a `blindHole: true` marker on the cap-supported cut
in native schema 53. On rebuild the solved circle must stay strictly inside
the rectangular stock and the depth must remain below its absolute thickness.
Touching a side or the opposite cap rejects the edit. The cut editor keeps
the target fixed and permits either cap. Older unmarked cuts remain ordinary
cuts because a circular profile alone does not establish the design intent.

### Edit a blind hole

Select Глухое отверстие in feature history and choose Изменить отверстие.
The editor reads the solved center and diameter, the support cap and the
cut depth. The extrusion stays fixed. Enter the new world XY coordinates,
diameter, cap and depth together. The plan preview shows the circular
footprint on the solved stock outline. The depth and cap determine the
direction and bottom of the exact cut on confirmation.

Confirmation rebuilds dependent features and records one history entry.
Cancel discards the draft. Invalid placement, conflicting constraints or
a failed rebuild leave the document unchanged. The sketch, cut and body
retain their IDs. Resume suppressed operations before editing. The separate
sketch and cut editors remain available.

## Hole extensions

Track these four follow-ups separately from the original Ribbon entries.

| Step | Scope | Status |
| --- | --- | --- |
| 1 | Through holes with a live section and thickness-driven depth | Implemented |
| 2 | Countersinks for blind and through holes | Implemented |
| 3 | Counterbores for blind and through holes | Implemented |
| 4 | Metric thread annotations with tap drill selection | Implemented (annotation only) |

### Through holes

On the same rectangular XY stock, choose Тип отверстия → Сквозное.
Set the center, diameter and entry cap. The section shows the exit on
the opposite cap. In blind mode it shows the remaining floor instead.
The section is a schematic preview. Confirmation uses the existing OCCT cut.

Schema 56 stores `throughHole: true` and the selected cap. On each rebuild
the cut uses the absolute extrusion depth, even when the extrusion reverses.
The circle must remain strictly inside the stock. Earlier fixed-depth cuts
retain their original behavior. Select Сквозное отверстие in history and
choose Изменить отверстие to change the placement or switch to Глухое
with a positive depth below the current thickness. The generic depth
editor is unavailable for through holes. Arbitrary planar faces and
multiple holes on an already cut body remain outside this scope.

### Countersinks

Choose Зенковка when creating or editing a blind or through hole. Set
the entry diameter and the full included angle in degrees. The default
entry is 4 mm at 90°. The selected cap defines the entry side. The two
concentric circles and the schematic section update with the parameters.

For bore diameter d, entry diameter D and angle A, the tapered portion
has axial length (D − d) / (2 tan(A / 2)). The total hole depth includes
this portion. The entire entry must fit inside the support. The angle
must lie strictly between 0° and 180°. The radial step, tapered length
and remaining cylindrical length must each be at least 0.00001 mm.

OCCT revolves a single closed profile to produce the cutter for both
the Boolean operation and topology replay. Schema 57 stores the entry
diameter and angle on the marked cut. Choose Изменить отверстие in
history and clear Зенковка to restore the plain bore. Saving then uses
the earliest schema that supports the remaining features.

### Counterbores

Check **Цековка** when creating or editing a blind or through hole.
Enter the larger diameter and the step depth in millimeters, measured
inward from the selected cap. The default is 4 mm in diameter and 1 mm
deep. The cylindrical recess ends in a flat annular shoulder. The plan
preview shows both diameters and the schematic section shows the step.
**Цековка** and **Зенковка** are mutually exclusive.

The entry circle must lie strictly inside the cap. The radial step
(half the difference between the entry and bore diameters), step depth,
and remaining bore length must each be at least 0.00001 mm. The step
depth counts toward the total hole depth, which follows stock thickness
for through holes.

OCCT revolves a closed stepped profile for the Boolean cut. Topology
replay identifies the shoulder symbolically, separately from the floor
of a blind bore. Native schema 58 stores `cut.counterbore` as
`{diameter, depth}`. Choose **Изменить отверстие** on
**Отверстие с цековкой** in history to edit the step, clear it, or switch
to a countersink. Saving uses the earliest schema that supports the
remaining features.

### Metric thread annotations

Check **Резьба** in the hole dialog. Choose the size and pitch, direction
and thread depth. The diameter field displays the matching tap drill.
The section shows the nominal diameter and thread length with dashed
lines. Left-hand threads include LH in the history callout.

| Size | Pitch (mm) | Tap drill (mm) |
| --- | ---: | ---: |
| M3 | 0.5 | 2.5 |
| M4 | 0.7 | 3.3 |
| M5 | 0.8 | 4.2 |
| M6 | 1 | 5 |
| M8 | 1.25 | 6.8 |
| M10 | 1.5 | 8.5 |
| M12 | 1.75 | 10.2 |

The presets use coarse pitches and drill sizes checked against the
[Carbide Depot metric tap chart](https://www.carbidedepot.com/formulas-tap-metric.htm).
The nominal diameter and any larger recess must fit strictly inside
the cap. Thread depth begins below the countersink or counterbore and
must fit the available cylindrical length after each rebuild.

Schema 59 stores size, handedness and depth on a marked hole. Reopen
the saved hole and clear Резьба to keep the drill and remove the callout.
The solid and its volume describe the tap drill and any entry recess.
Helical flanks, tolerance classes and automatic drawing callouts remain
outside this annotation workflow.

## Checks

- Run `node src/sketch/hole.test.cjs` with the OCCT WASM backend.
- Run `pytest -q e2e/test_hole.py e2e/test_workspace_ribbon.py` against the
  preview server. The 10 × 8 × 4 mm fixture with a 2 mm diameter hole
  2 mm deep must have a volume of 320 − 2π mm³ before and after reopen.
  Move the center to (6, 5), change the diameter to 3 mm and depth to 3 mm,
  and switch to the start cap. Verify 320 − 6.75π mm³, undo, redo and reopen.
- For the same 2 mm diameter through hole, verify 320 − 4π mm³, then
  increase stock thickness to 7 mm and verify 560 − 7π mm³. Undo, redo,
  reopen and change to a 2 mm blind hole. Check the 5 mm remaining floor
  and volume of 560 − 2π mm³.
- On the 4 mm plate with a 2 mm through bore, a 4 mm entry at 90°
  creates a 1 mm taper. Verify 320 − 16π/3 mm³, undo, redo, reopen
  and edit the entry to 5 mm at 120°.
- On the same plate, create a 2 mm blind bore 3 mm deep at (4, 3) with
  a 4 mm entry 1 mm deep. Check that the dialog rejects a 2 mm entry
  diameter, zero step depth, a step depth equal to the hole depth, and
  an entry that crosses the cap edge. Verify 320 − 6π mm³, reopen in
  schema 58, then switch to a 4 mm countersink at 90° and verify
  320 − 13π/3 mm³ in schema 57.

- For a 10 × 8 × 4 mm plate with an M6×1 LH through hole, use a
  5 mm drill and 3 mm thread depth. Verify a remaining volume of
  320 − 25π mm³, then reopen and remove the annotation. The volume
  stays the same and this example returns to schema 56.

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
The preview checks pairs involving new copies using cached OCCT bounds
transformed into world coordinates. It reports overlap greater than
0.000001 mm on all three axes and counts pairs with unavailable bounds
separately. Touching boxes do not trigger a warning. A warning does not
block confirmation. Rotated or hollow parts can have overlapping boxes
without actual solid interference. The pattern is not a persistent feature.

The document limit is 1,000 occurrences. Each pattern is limited to 100 including its seed. Names start at suffix 2 and cannot
reuse an existing occurrence or group name. The command checks the local
and world placement bounds before committing.

### Exact interference in the pattern preview

Choose **Проверить пересечения тел** when the preview reports overlapping
boxes. For each candidate pair, a separate OCCT worker applies the resolved
world positions and rotations to the two source BREP shapes. It computes
the common solid volume in mm³. Only positive volume counts as interference.
Contact along a face, an edge or a point contributes zero.

The result gives the number of interfering pairs and the names and volume
of the first positive pair. Each pair is counted once. Existing pairs without
new copies, pairs with unavailable bounds and overlaps below the bounding
box threshold are outside this check. Surfaces are skipped. A partial check
or a kernel failure does not certify clearance of the remaining pairs.

Choose **Остановить проверку** to retain the partial count. Changing the
draft, closing the dialog or switching documents discards the check.
Confirmation remains available. The analysis creates no document history
entry and does not change source geometry.

Run `node src/documents/assemblyPattern.test.cjs`, `node src/kernel/backend.test.cjs`
and `node src/kernel/client.test.cjs`. Against the production preview, run
`pytest -q e2e/test_assembly_pattern.py`. A 2 × 3 × 4 mm box rotated 90°
about Z with two copies at 1 mm spacing along X has three interfering
pairs. The first pair overlaps by 16 mm³. At 45° with one copy 3.2 mm
away along X, the boxes overlap but the solids are separated.

### Whole-assembly interference

Open **Сборка → Вхождения деталей → Проверка пересечений** with at least
two active occurrences. Choose **Проверить** to check every unordered pair
in the current assembly, including nested occurrences and hidden solids.
The command uses the solved placements and excludes suppressed outputs.
It needs no pattern or selection.

World-space bounding boxes eliminate separated pairs and contact with
zero box overlap. Missing bounds send a solid pair to the exact check.
The OCCT worker reports each positive common volume in mm³ with both
occurrence names. The table shows up to 100 results per page. Surface
or unavailable bodies count toward skipped pairs and make the result partial.

Click a result row or focus **Подсветить пару** and press Enter to locate
both occurrences in the 3D views. The first occurrence is cyan and the
second is orange. Other copies of the same source keep their own appearance.
Selecting the same pair again, changing result pages, restarting the scan
or closing the dialog clears the highlight. This temporary display leaves
the document selection, source visibility and undo history unchanged.

With a row selected, use any combination of the following toggles.

- **Изолировать пару** temporarily hides the other occurrences, source solids,
  legacy parts and model annotations.
- **Приблизить к пересечению** frames the common solid in every assembly view.
  Toggle it off to restore each camera and orbit target.
- **Показать объём пересечения** displays the common solid in translucent red,
  including regions behind the parts. View clipping planes still apply.

The last two controls share an on-demand OCCT calculation for the selected
pair. Isolation works without this calculation. Switching or clearing the row
cancels a pending computation and discards the temporary geometry and view
settings. The preview is never added to the document.

**Остановить** retains completed results. **Проверить** starts a fresh
scan. Closing the dialog or changing documents discards the scan without
changing geometry, saved data or undo history. A partial result cannot
establish clearance.

Run `node src/documents/assemblyInterference.test.cjs` and
`python -m pytest -q e2e/test_assembly_interference.py` against the preview.
The browser test checks a 12 mm³ overlap, moves one part clear and verifies
that Undo restores the previous placement.

### Assembly clearance

Open **Сборка → Вхождения деталей → Проверка зазоров** with at least two
active solid occurrences. Choose a mode and press **Проверить**.

- **Выбранная пара** measures the two selected occurrences, including two copies
  of the same source.
- **Все зазоры** checks every unordered pair once. The smallest measured gap
  appears first and its dimension is selected automatically.
- **Зазоры ниже минимума** accepts a positive limit in millimetres. Only gaps
  strictly below the limit appear in the table. The selected violation is red.

The scan includes hidden solids and uses solved assembly placements. Suppressed
outputs are excluded. Whole-assembly results report skipped surface or missing
occurrences. A stopped or failed scan retains completed pairs and cannot certify
the whole assembly. Changing inputs clears the results. Closing the dialog
cancels the worker and removes the dimension without writing model history.

Open CASCADE measures the minimum distance across constituent solid pairs.
Distances up to 0.0000001 mm are treated as zero. Zero may indicate contact,
overlap or containment. Use **Проверка пересечений** to confirm positive volume.
The display mesh estimates the two dimension endpoints. The numeric value
and limit check use the kernel distance. A zero gap uses one marker.

Run `node src/documents/assemblyClearance.test.cjs`,
`node src/kernel/clearanceDimension.test.cjs` and
`python -m pytest -q e2e/test_assembly_clearance.py` against the built preview.

### Assembly inspection reports

After a clearance or interference check, choose **Скачать CSV** or
**Скачать PDF**. Both files include the document name, scope, checked
pair counts and every result across all pages. Interrupted checks and
skipped geometry are marked partial. Interference counts include pairs
ruled out by bounding boxes, with a separate breakdown for exact checks.
A gap without a minimum has no pass/fail assessment.

The Excel CSV uses a UTF-8 BOM, semicolons, decimal commas and occurrence
IDs. The A4 PDF embeds searchable DejaVu Sans text. It shows up to the
first 12 pairs in their solved positions, with cyan and orange matching
the first and second table entries. These mesh views illustrate placement.
Use the numeric kernel results to evaluate gaps and common volumes.
Missing views are labelled. The table still includes all measurements.
Changing inputs or closing the dialog discards a pending download.

Run `node src/documents/assemblyReport.test.cjs`,
`node src/documents/assemblyReportCsv.test.cjs` and
`python -m pytest -q e2e/test_assembly_reports.py` against the built preview.

## Sketch mirror

Select a sketch and choose Эскиз → Зеркало or Зеркало эскиза in the sketch
panel. In the local sketch plane, U is horizontal and V is vertical. The
offset is the perpendicular coordinate of the mirror line in millimeters.
For example, V with offset 5 maps (2, 3) to (8, 3).

Select Произвольная прямая to set a direction between −180° and 180°
counterclockwise from U. The signed offset measures distance from the local
origin along the left normal to that direction. Reversing the direction and
the offset gives the same line. At 45° with zero offset, (2, 3) maps to (3, 2).
At 90°, a positive offset places the line on the negative U side.

The dialog draws the source as a solid line and the copy as a dashed line.
Give the copy a unique name. Confirmation adds the sketch and its
inner contours in one undoable edit. Cancel discards the preview. The copy
keeps its plane and reflects fixed supports, signed dimensions, directed
angles and arc traversal. The width and height editors display magnitudes
and preserve the signed direction when editing. Extrude the new sketch to
create a separate solid. By default the copy is independent.

Enable Связать с исходным эскизом to keep the mirror linked. Edit dimensions
on the source. Its copies and their dependent solids rebuild in the same
undoable change. You can mirror a linked copy again. A failed rebuild leaves
the previous document intact.

Select the linked outer sketch and use Разорвать связь to keep its current
shape and edit it independently. This releases its inner contours together.
You can edit existing source contours while linked. Detach the copies before
adding, removing or reordering contour references in the source profile.
Deleting the source or one of its inner sketches freezes the affected
copies. Undo restores the previous links.

Schema 55 stores source IDs and reflection parameters. Loading rejects
cycles, missing sources and mismatches between links and saved geometry.
After the last link is removed, saving uses the lowest compatible schema.

Schema 54 stores the orientation of rotated sketch constraint axes.
Horizontal, vertical, ΔX and ΔY use those axes in both solvers. Fixed points
and point coordinates remain in the sketch plane. Unrotated documents retain
their previous schema. Mirrored solid features and assembly symmetry remain
separate work.
The document limit of 20 sketches includes each copied inner contour.

Run `node src/sketch/mirror.test.cjs` and
`pytest -q e2e/test_sketch_mirror.py e2e/test_linked_mirror.py` against the preview server.

## Sketch dimension

Select a saved sketch with dimensional constraints and choose Эскиз → Размер
or Размер эскиза in the sketch panel. Pick a constraint and enter a new
value in millimeters or degrees. A decimal comma or point is accepted.
Preset widths and heights preserve their direction on mirrored profiles.
General X and Y offsets and directed angles retain their sign.

The preview overlays the solved sketch on its original outline. Invalid
values and solver conflicts block confirmation. Confirm to rebuild dependent
bodies and record one history entry. Cancel leaves the document unchanged.
Create new constraints in the sketch editor. This command edits existing
constraints and does not add drawing annotations.

Run `node src/sketch/dimensionEdit.test.cjs` and
`pytest -q e2e/test_sketch_dimension.py`. Changing a 2 × 3 × 4 mm
extrusion to a width of 5.5 mm changes the volume from 24 to 66 mm³.
Verify cancellation, undo, redo and native document reopen.

## Drawing and flat-pattern loading

The drawing editor stays out of the initial assembly bundle. While it loads,
Ribbon requests run in order after the editor mounts. Changing documents
clears pending requests. The flat-pattern exporter loads on demand and
discards results after a selection, revision or document change.
Run `pytest -q e2e/test_on_demand_workspace.py` against the production preview.

The isolated comparison measured the split against 8199518 before adding schema 53.
It counted the HTML and its linked JavaScript and CSS, excluding later requests.

| Measurement | Before | After |
| --- | ---: | ---: |
| Entry bytes | 2,327,054 | 1,903,875 |
| Entry bytes with gzip level 6 | 659,022 | 540,529 |
| Median time to assembly controls | 491 ms | 369 ms |
| Median time from Alt+4 to the first drawing sheet | 418 ms | 732 ms |

Each build ran ten times in fresh Chromium 151 contexts over local HTTP,
alternating order. DOM observers recorded insertion of the assembly controls
and the drawing SVG. The shortcut followed the first measurement by 1.2 s.
The smaller entry shifts work to the first drawing command. These timings
depend on the machine and exclude deployment network latency.

### Drawing tab preloading

The Чертёж workspace button starts the existing dynamic import after
150 ms of mouse hover or visible keyboard focus. A short pass or focus
change cancels the timer. Touch, mouse drags, hidden pages and browsers
reporting data saver skip speculative loading. Activation by click, Enter,
shortcut or Ribbon can still load the editor immediately. Only activation
mounts it. Leaving after the request starts can still cost one download.
The flat-pattern exporter remains independent.

Compare two running production previews with
`python scripts/benchmark_drawing_workspace.py --baseline http://127.0.0.1:4498 --candidate http://127.0.0.1:4499 --runs 5`.
Each of the four scenarios used five fresh Chromium contexts per version
with alternating order, local HTTP and a 600 ms observation window.
The timer runs from trusted input to insertion of the drawing SVG.
These are local medians for this change against b936604. The earlier
bundle split above used a different revision and measurement protocol.

| Scenario | Baseline | With preloading |
| --- | ---: | ---: |
| Click after 600 ms hover | 90.4 ms | 56.1 ms |
| Direct Alt+4 | 111.1 ms | 110.1 ms |
| Assembly only, drawing requests | 0/5 runs | 0/5 runs |
| Brief mouse pass, drawing requests | 0/5 runs | 0/5 runs |

Both versions requested the drawing chunk once per opening. Preloading
moved this request before the click in all five sustained hover runs.
The direct shortcut showed little change. Network and rendering times
vary, so CI checks request timing and counts without a speed threshold.

## Documentation-only CI

The `ui` job runs a scope regression check and a whitespace check when all
changes are eligible Markdown edits, including skill documentation. Full CI
runs for application, test, build and workflow changes and whenever the
scope cannot be determined. The regression check covers renames, deletions,
mixed changes and missing diff data. See [CI setup](../CI_SETUP.md) for the
allowlist and local commands.

## Accepted follow-up work

These improvements are tracked separately from the four Ribbon entries.

- Shared parameter selects are implemented in the hole, pattern, mirror and dimension
  dialogs. Reuse them as more parameter dialogs are updated.
- The [AnyIO compatibility check](../e2e/README.md#pytest-upgrade-check) covers
  pytest 9.2.0 with AnyIO 4.15.0 and 4.17.0. Keep pytest below 10 until a
  published pytest 10 passes the probe and full Chromium suite.
