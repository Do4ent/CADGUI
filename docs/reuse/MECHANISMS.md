# Assembly mechanism preview

In Сборка → Вхождения деталей, choose Перетащить компонент on a driven follower.
A hinge exposes rotation, a slider exposes translation, and a driven coaxial mate
exposes the channels recorded in the document. Locked snapshots stay locked.

Drag that occurrence horizontally in a 3D view. Moving right by ten CSS pixels
adds 5° or 1 mm in the drive's positive direction. Release to keep previewing.
The range control supports keyboard movement. Numeric entry covers the full
drive range. Stored stops constrain the drag and invalid entries block Apply.

## Closure and verification

Замкнуть кинематическую цепь holds the original world pose of one directly
driven child using its matching rotation or translation channel. For example,
two hinges on the same axis can turn +90° and −90° together. Проверить механизм
reports the remaining position and orientation errors. Both must be at most
1e-6 in mm and degrees respectively. Missing or ambiguous children, incompatible
axes or pivots and insufficient travel can prevent closure.

The preview reuses Three.js vectors and quaternions, the assembly hierarchy,
and the existing driven local pose and relative pose transforms. It evaluates
each candidate from the committed document. The hierarchy resolves the result
again to measure the residuals. The same check runs before Apply is enabled.

Применить перемещение writes the drive values as one undoable edit using
existing mate records. Escape, cancellation or loss of pointer capture during
drag discards the preview. Changing documents also ends the session. Closure
is local to this edit. Arbitrary multi-link loops and persistent endpoint
constraints remain outside this command.

## Collision control

Open **Контроль столкновений** in the drive panel. Each drive starts with
the check off. The three active modes use the current mate limits, solved
world positions and closure settings.

- **Предупреждать** checks the requested pose after input settles. A positive
  common volume highlights the first colliding pair and displays its names and
  volume in mm³. Applying that pose remains possible after the warning.
- **Остановиться при столкновении** checks from the committed drive value
  towards the target. The target field retains the request. The viewport and
  position display stop at the last clear sample. Apply commits only that
  sampled pose. An initial collision, failed or cancelled check prevents Apply.
- **Проверить траекторию** checks a specified range in either direction.
  Choose the start, end and number of intervals, then press the analysis
  button. The preview shows the first sampled collision or the last clear
  pose. This mode does not commit any movement.

Stop and path checks divide the range into 1–200 equal intervals (20 by
default), including both endpoints. A zero-length range checks a single pose.
Short collisions between samples can be missed. The reported first hit is
the first sampled interference, with no interpolation of the time of contact.
For example, a 0–10 mm sweep with ten intervals checks 0, 1, 2, …, 10 mm.
If 3 mm is the first positive sample, Stop previews 2 mm and Path shows 3 mm.

Enable **Адаптивное уточнение** in Stop or Path to search inside each
interval. The option starts off. Three.js Box3 bounds cover the linear
sweep or the extrema of each rotating box corner along the signed arc.
Intervals with possible overlap are bisected up to four times in travel
order. Missing bounds and closed chains bypass interval pruning.
OCCT checks candidate pairs at each sampled pose. Once a sample overlaps,
the search bisects the preceding clear-to-hit bracket up to a total of
12 levels per original interval. The panel shows both checked positions.
Stop can apply only the clear side. Path previews the overlap without
modifying the document. An initial overlap leaves no clear position.

For a 0–10 mm sweep with one interval and overlap starting just past
2.25 mm, both endpoints can be clear. Adaptive sampling can narrow this
transition to 2.24853515625–2.2509765625 mm. The bracket describes
the detected transition only. Contacts shorter than the sampling spacing
can still escape detection.

The scan checks active moving solids against stationary solids, including
hidden occurrences. It excludes suppressed outputs, surfaces, pairs within
the same rigid moving chain and pairs that remain stationary. A child held
by closure and its descendants are stationary. Use the whole-assembly
interference command to check unrelated pairs. Unavailable bounds fall back
to the OCCT solid check. Face contact alone does not count as a collision.
Changing the drive request discards pending worker results. Cancelling the
check leaves the drive session open. Cancelling movement restores the document.

## Regression checks

Run `node src/documents/mechanism.test.cjs` for drive and residual checks.
Run `pytest -q e2e/test_mechanism.py` against the preview server for pointer
movement, limits, cancellation, compensation, serialization and history.

Run `node src/documents/motionCollision.test.cjs` for sampled drive checks
and `python -m pytest -q e2e/test_motion_collision.py` for warning, stop,
range analysis, saved document equality and undo/redo.

## Find a moving occurrence in the model tree

In **Сборка**, the model tree includes individual occurrences under their
parent subassemblies. Search for a part to keep its ancestors in view, or
search for a subassembly to see its descendants. The count includes scene
components and occurrences. Filtering leaves the count unchanged and
subassembly headings do not add to it.

Select an occurrence to highlight its placement in the viewport. The eye
button hides only that occurrence. **Показать всё** restores hidden
occurrences in the active document. These view preferences last while the
document stays open. They do not change the saved assembly, bill of
materials or collision checks. A highlighted interference or clearance
pair can temporarily reveal a hidden occurrence.

Click a subassembly heading or press Enter or Space to fold or expand its
branch. Right Arrow opens a folded group or enters its first child. Left
Arrow closes an open group or moves to the parent. Folding preserves the
selection, viewport visibility and component counts, including nested
branches that were already folded. Empty groups have no disclosure control.

While the filter is active, matching paths stay open. Clear the filter to
restore the previous folds. Each open document remembers its own folds
across document switches and page reloads in the same browser tab. Closing
the document clears its folds. If session storage is unavailable, folds
remain in memory until the page reloads.

## Assembly tree search and bulk actions

Use **Свернуть всё** and **Развернуть всё** beside the component filter
to fold or open every nonempty subassembly, including descendants of
already folded groups. Clear the filter to enable these commands. The
actions affect the active document only. They leave viewport visibility,
selection, placement and BOM quantities unchanged.

Enter an optional **Обозначение** in **Вхождение детали**. A designation
belongs to one occurrence and is displayed beside its name. A document
with at least one designation requires schema 60. Clearing the last
designation removes this requirement. Older readers cannot open schema 60.

The component filter matches a case-insensitive substring within a single
field. Search by name, designation, occurrence or source ID, parent group ID,
local position or angles (for example `16, 0, 0`), source name, color,
body visibility or feature type. **Тело скрыто** refers to the source body,
independent of the occurrence eye button. Missing sources leave occurrence
fields searchable. Geometry payloads are excluded.

The scale regression projects 10,000 synthetic occurrences in wide and
100-level-deep hierarchies. Document validation allows up to 1,000 occurrences and 100 groups. The projection test does not measure
viewport rendering or file loading.

## Framing large assemblies

**Вписать модель** in a viewport resets that viewport. The global command
(default shortcut **F**) resets all mounted viewports. **Изометрия** also
restores its preset after manual camera movement. All three commands keep
assembly placements unchanged.

Assembly mesh updates share one framing request per viewport and frame.
The viewport computes a world-space box from visible model geometry,
excluding hidden branches and helpers. It reuses the camera-space corner
projection used by interference inspection to set the zoom or perspective
distance, centers the orbit target and reserves depth for rotation around
the complete assembly. Automatic framing pauses during mechanism dragging,
pair isolation and interference zoom.

The capacity regression renders a translated 10 × 10 array and checks the
actual canvas for 100 separate, similarly sized projected parts with margins
on all sides. The same test checks 100 occurrences in 100 subassemblies.

## Repeated geometry in large assemblies

A document supports 1,000 occurrences, 100 subassemblies and 99 mates.
One linear pattern can contain up to 100 occurrences including the seed.
Readers that enforce the former 100-occurrence limit cannot open larger
assemblies. The placement format is unchanged.

Each viewport shares one inspected geometry across occurrences of the same
source. In ordinary display, Three.js InstancedMesh draws repeated geometry
with individual transforms and selection colors. Hidden copies are excluded
from the batch and camera bounds. Face picking, mechanism dragging and
interference previews use individual meshes with the same shared geometry.

Follower candidates are generated for the chosen leader. A full clearance
scan enumerates pairs on demand and can still require 499,500 checks for
1,000 solids. Use the pair option for a targeted measurement. The Chromium
capacity test opens, searches and saves a 1,000-occurrence assembly sharing
one source. Performance depends on geometry, viewport count and hardware.
