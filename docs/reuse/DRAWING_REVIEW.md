# Drawing review and exchange

All three commands are in the Проверка чертежа section of the side panel in Чертёж.

## Обновить связанные виды

Rebuild every unlocked assembly view sourced from the current document on
every sheet. The command keeps each projection, scale, hidden-edge setting,
placement and identity. Locked and external snapshots are counted separately
from updated views. It reuses the single-view projection path and caches OCCT
inspection results by BREP for the duration of one operation.

The operation works on a detached drawing. Missing exact bodies, kernel errors
or a changed source prevent publication. One drawing Undo restores all sheets.
Edge dimensions keep their original orientation and endpoint keys. When a
projected edge disappears, select the diagnostic and use Перепривязать размер
ребра to choose the replacement explicitly.

## Найти потерянные привязки

Check dimension sources, assembly edges, BOM positions, fields, leaders,
annotations and references on every sheet. A view with a different source
document or no usable assembly is reported. The command uses the drawing
diagnostics without the layout and pairwise overlap checks. Select a result
to open its sheet and select the affected entity.

Views store projected paths and a document ID. The ID alone cannot establish
whether geometry has changed. Refresh the views before checking the links.

## Проверить потери при экспорте DXF

Choose editable or compatible output. The check runs the same DXF writers
without retaining group pairs or downloading a file. It reports omitted
entities separately from entities that lose structure, appearance or links.
Only the active sheet is exported, so other sheets appear in the omissions.
A receiving CAD application's rendering and font substitutions can vary.

## Checks

Run the drawing suites for refreshAssemblyViews, lostReferences and
exchange/dxfRoundTrip. The Chromium case in e2e/test_drawing_review.py
rotates an occurrence, updates two sheets, checks the broken edge reference
and the DXF report, and undoes both updates together.
