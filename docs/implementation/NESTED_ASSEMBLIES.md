# Nested subassemblies

Open **Сборка** and use **Подсборки → Добавить подсборку** in the properties pane. Leave the parent at **Корень сборки** for a top-level subassembly, or choose another subassembly. Enter translation in millimeters and XYZ Euler rotation in degrees, relative to the parent's coordinate system. Build the hierarchy by assigning parent subassemblies to other subassemblies and to detail occurrences.

Each row shows its path and world position. Editing a parent pose moves its free descendants and propagates any movement through their fixed mates. Changing the parent of an existing subassembly or occurrence recomputes its local coordinates to preserve its world placement. A user can then edit the recomputed local coordinates before confirming. The source body's geometry and placements of unrelated occurrences are independent.

Undo and Redo cover subassembly creation, modification, reparenting and removal together with the rest of the model scene. Documents save in schema 22. Older documents open with existing occurrence placement and fixed mates intact. Invalid hierarchies are rejected on import, including missing parents, cycles, duplicate IDs and world positions outside ±1,000,000 mm per axis.

The editor supports up to 100 subassemblies and 100 occurrences per document. Move or remove a subassembly's children before deleting it. Subassemblies are local to the document and represent rigid placements of existing exact-body occurrences.

## Fixed mates across subassemblies

In **Сборка**, open **Фиксированное сопряжение**. Choose a leader and a follower from the same document. The occurrences can be at the root or belong to different subassemblies. The follower list excludes occurrences already driven by a mate and pairs that would form a cycle. Confirming preserves both occurrences’ world poses.

A mated follower takes its world pose from its leader and the stored relative transform. Moving the leader or its parent moves the follower. Moving the follower’s parent alone leaves the follower in place. If both occurrences share the same parent, moving that parent carries both occurrences together.

Detach the mates involving an occurrence before changing that occurrence’s parent individually. Detaching preserves the solved world pose and stores it in the current parent’s local coordinates. Undo restores the mate.

## Distance mates

In **Сборка**, open **Фиксированное сопряжение** and set **Тип сопряжения** to **По расстоянию**. Choose the leading and following occurrences and enter the desired distance in millimeters between their coordinate origins. The follower moves along its captured direction in the leader’s frame and keeps its relative orientation. Coincident origins use the leader’s positive X direction. A distance of zero puts the origins at the same point.

Use **Изменить расстояние** on the follower row to change the target. An edit that would violate the placement limits leaves the assembly unchanged. A distance mate participates in the same dependency graph as a fixed mate, including across subassemblies. Undo restores the previous distance or attachment. Detaching retains the solved pose. This command drives origin-to-origin placement with fixed bearing and orientation. Face and edge references and free degrees of freedom require separate mate types.

## Angular mates

In **Сборка**, open **Фиксированное сопряжение**, choose **Угловое** in **Тип сопряжения**, and select the occurrences. Enter a signed angle from −180° through +180°. The angle runs from the leader’s local +X axis to the projection of the follower’s +X axis onto the leader’s XY plane. Positive angles follow the right-hand rule around the leader’s +Z axis.

The follower keeps its position, tilt and roll relative to the leader while the projected heading changes. If its +X axis is parallel to the leader’s Z axis, rotate the follower to obtain a defined projection before creating the mate. Edit the target through **Изменить угол** on the follower row. The mate travels with the leader, persists in schema 22 and supports Undo and pose-preserving detachment.

## Planar face coincidence

In **Сборка**, open the mate dialog and choose **Совмещение плоских граней**. Select the leader and follower occurrences, then choose their planar faces from the exact OCCT catalog. Each label shows the native face number, body-local outward normal and plane point. Curved faces are excluded from the lists. Use **Выбрать ведущую грань в 3D** or **Выбрать ведомую грань в 3D** to pick on the corresponding occurrence in the viewport. The dialog resumes after a successful selection. Press Escape or **Отмена выбора грани** to return to it without picking. The leading face is highlighted in blue and the following face in orange before confirmation. Highlights follow the exact occurrence and its current geometry, respect sections, and are cleared when the dialog closes.

The solver aligns the outward normals in opposition with the minimum rotation and translates the follower along the leader normal to close the gap. The follower origin retains its in-plane coordinates in the leader frame. After confirmation the assembly dependency keeps that relative transform. This mate aligns supporting planes even when their trimmed face areas do not overlap.

Native schema 22 records each reference's occurrence ID, source body ID, face index and SHA-256 digest of its exact BRep, alongside the solved relative transform. Opening an explicit native JSON file revalidates both face ordinals and the saved transform with OCCT before opening a tab. Automatic workspace recovery verifies the saved native structure and the exact snapshot digests synchronously. Source geometry changes or a source swap are rejected while they would invalidate a surviving plane mate. Detach it first to edit the source. Deleting an endpoint removes its mates, retaining the solved position of a surviving follower. Undo/Redo restores the entire edit atomically.

Viewport picks bind to the exact rendered BRep snapshot and a unique native planar face identity. If the rendered group is curved or cannot be mapped unambiguously, choose the face from the exact catalog instead. Section planes exclude clipped hits. If the source body covers its occurrence, hide the source body or use the catalog.

## Assembly bill of materials

In **Сборка**, select **Спецификация сборки** in **Вхождения деталей**. The table groups occurrences by source body ID, shows the total quantity for each part, and breaks down quantities by parent subassembly path. An occurrence at the assembly root counts alongside nested occurrences. The table shows when a referenced source body is unavailable.

**Скачать CSV** exports the rows as UTF-8 to `assembly-bom.csv`. The assembly document, its saved schema, and its Undo history are unchanged.

In **Чертёж**, choose **Спецификация сборки** to insert an editable snapshot on the active sheet. It includes each source's name, total quantity and nested placement breakdown. Double-click the table and select the row and column to edit a plain-text cell. Drawing Undo and Redo apply to insertion and edits. Assembly changes leave existing snapshots intact. A warning flags snapshots with content outside the table or sheet; all rows remain in native JSON, even when a sheet is too small to print the complete table as placed.

New drawing snapshots include an automatic **Поз.** column. Choose **Позиция спецификации**, select a row in a snapshot on the active sheet, and click the arrow tip on the paper. The balloon number follows the selected row of that specific table, including after reopen. The leader placement is independent of 3D geometry. Deleting the source table displays **?** until the table is restored, and the drawing check reports the missing row. After the first check, this diagnostic follows table and balloon edits, Undo, and Redo. Choose the diagnostic to open the owning sheet and select the affected balloon. Use **Перепривязать позицию спецификации** in the diagnostic to choose a replacement row from a table on that sheet. Applying the change keeps the balloon and leader geometry and opens the owning sheet in one Undo step. Cancel leaves the drawing on its current sheet. To change a working link, select one unlocked balloon and use the same command in the drawing toolbar. The picker opens on its current row, and confirming that row leaves the drawing history unchanged. Positions and row identities persist in native CAD schema 23. Reinsert an older snapshot to add position numbers and eligible rows.

Select one linked balloon and choose **Перейти к строке спецификации** to select the source table and read its saved row values. The row view works with locked tables and does not modify the drawing. A broken link cannot be opened until it is repaired.

To find where a row is used, select one BOM table and choose **Выбрать позиции строки спецификации**. Pick a row to select its visible balloons on the active sheet. Choose **Все строки** to select visible balloons linked to any existing row in that table. The command matches the specific table and row, and leaves the drawing history unchanged.

Select a BOM table and choose **Позиции по строкам спецификации** in the drawing toolbox to review its saved rows and the number of visible balloons linked to each row on the current sheet. Rows with no visible balloons show zero. Enable **Только строки без видимых позиций** to review rows that still need balloons. Choose **Скачать CSV** to export the displayed rows and counts as UTF-8. Use the placement button beside a row number to start placing its balloon. Click the arrow tip on the sheet to commit one drawing Undo step, or press Escape to cancel before placement. The filter resets when the report opens again. Formula-like text is escaped for spreadsheet applications. Viewing, filtering and exporting the report leave the drawing unchanged.

Select one unlocked assembly BOM on the active drawing sheet and choose **Обновить спецификацию** to replace its contents from the current assembly. Confirm before replacing manually edited cell text. The table keeps its identity, placement, width and style. Retained parts keep their relative order and new parts follow them. Positions are renumbered and existing balloons still reference the same source row. A balloon whose row was deleted displays **?**. Refreshing from an empty assembly leaves the table header. Drawing Undo restores the previous cells, positions and links in one step.

Choose **Вид сборки** on a drawing sheet to insert a front, top, or right orthographic snapshot at the specified paper scale. The view projects edge polylines from the Open CASCADE inspection result through the solved positions of assembly occurrences. Curves follow the inspection tessellation, and the view includes edges behind other parts. The model stays independent of the saved snapshot. Select one unlocked view and choose **Обновить вид сборки** to recalculate it from the active assembly while retaining the insertion point, orientation, scale, and entity identity. Updates and insertion use drawing Undo. The drawing report flags omitted occurrences without an available exact body and a view outside the sheet. Native CAD schema 24 stores the projected geometry and source document identity. SVG and PDF include the rendered view. DXF exports static lines.

Enable **Скрывать перекрытые рёбра** when creating a view to clip the projected geometry against nearer surface triangles. Partially covered segments are split. Equal-depth edges remain visible within tessellation tolerance. The mode uses the Open CASCADE inspection mesh and applies to front, top, and right views. Native CAD schema 25 records this optional mode, and explicit refresh uses the saved choice. SVG, PDF, and DXF export the stored clipped paths. For inputs exceeding the surface or computation budget, the command reports an error and keeps the prior drawing.

Choose **Показывать скрытые рёбра штрихом** to display the covered portions as dashed lines beside the solid visible portions. Select an existing view and choose **Настроить вид сборки** to switch between all edges, visible edges, and dashed hidden edges. Choosing **Применить** recalculates the paths at the selected orientation and scale, preserving the view identity and placement for Undo. Native CAD schema 26 stores the dashed paths separately. SVG and PDF use a 2 mm dash and 1 mm gap. DXF exports the same pattern as the registered `BENDCORE_HIDDEN` linetype.


### Dimensions on projected assembly edges

On a drawing sheet, choose **Размер ребра сборки**, click a visible projected segment, then click where the dimension line should go. The aligned dimension shows the projected length in model units at any view scale. Use the regular dimension editor to format the annotation. The reference belongs to its source view on the same sheet. A refresh keeps the dimension when the same endpoint pair appears uniquely in the same orientation. If the endpoints move in the view, the segment becomes hidden, or the source is removed, the drawing shows a source error at the annotation and the drawing check reports it. Undo can restore the source. Placement and the reference persist in native CAD schema 27. SVG and PDF render the annotation as shown on the sheet. DXF exports the resolved geometry and label, and reports unresolved dimensions as export warnings.

To repair a stale reference or select a different source, select the dimension and choose **Перепривязать размер ребра**. Click a visible segment on the same sheet. The command keeps the dimension formatting and offset, updates the measurement, and records one Undo step. Escape cancels the command.

**Проверить чертёж** lists broken assembly-edge dimensions with their sheet names. Select the diagnostic to open its sheet and highlight the dimension, or choose **Перепривязать размер ребра** in the report to select its replacement directly. After the first check, the report updates these diagnostics as the drawing changes, including after an initially clean check. Repairing or deleting a broken dimension clears its diagnostic. Undo and Redo follow the current drawing state.
