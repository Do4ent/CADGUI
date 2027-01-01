# BendCore CAD Pro

React + TypeScript + Three.js mechanical CAD prototype with a bounded Open CASCADE WASM exact-solid backend.

In the exact model panel, choose **Создать листовую деталь** to form one bend. Enter tangent lengths, width, thickness, inside radius, bend angle and ANSI K-factor. Select the body to edit it or download **Развёртка DXF** with separate CUT and BEND layers. See the [FreeCAD reference measurements](tests/sheet-metal/README.md).

When a sketch edit fails, **Конфликт ограничений** lists the relevant IDs, points and dimensions. **Конфликт** marks existing rows involved in the rejected edit. Correct the proposed value or cancel to keep the last accepted sketch and body. **Избыточное** marks a linear constraint already implied by earlier entries. [Supported conflicts](docs/reuse/SKETCH_CONFLICTS.md) include inconsistent projections, equal lengths, impossible triangles, directed angles and tangency. Other failures retain the solver message.

In **История построения**, use ↑ and ↓ to move, Home and End to jump, or type the beginning of a label. Press Enter or Space to select the focused item. Large trees render a scrolling window of rows. Dense exact meshes share an acceleration structure across assembly instances. See [large model checks](tests/scale/README.md).

In feature history, use the earlier, later or target commands to place a cut before an independent extrusion or rotation. Each input must precede its consumers. The combined order survives Undo, Redo and native JSON reopen. Reset restores the previous group orders.

Select a linked fusion, body intersection or subtraction in feature history and choose **Проверить связи**. Pick a source face or edge to see its current result elements. The inspector recomputes the mapping on demand and shows every split target. Recheck after editing or reopening the model. This operation leaves the document and downstream references unchanged.

Select a sketch cut in feature history or a Boolean operation with a derived input, then choose **Проверить цепочку** to follow a named extrusion face or edge through the preceding operations. The inspector reports the longest path and all confirmed result positions. An unknown path is distinct from a deletion. Every intermediate result must match the model.

### Parametric tubes and reducer surfaces

Open **Точная геометрия → Создать трубную деталь** and choose the part type. Select a saved body and choose **Редактировать трубную деталь** to change its dimensions. The body ID, color and visibility survive edits. Undo and Redo restore the dimensions and exact geometry together. Existing downstream sketch operations and planar references can prevent an edit that would invalidate their inputs.

- **Гнутая труба** starts at the origin along +X and turns toward +Y. Enter the outside diameter, wall, centerline bend radius, angle (1° to 180°) and two straight lengths measured to the tangent points. Cut length is the sum of both straight sections and the centerline arc. It excludes machine compensation, trim and springback.
- **Конический переход** connects concentric circular sections along +Z with constant radial wall thickness. Enter the two outside diameters and the axial length. **Экспорт наружной поверхности STEP** exports the open outer skin alone. Use **Экспорт STEP** for the complete hollow solid. The solid importer rejects open surfaces.

[Geometry and persistence checks](docs/reuse/TUBES.md) cover the supported parameter limits and document schema 36.

### Drawing exchange and editing

In the drawing workspace, **Импорт DXF** reads millimetre ASCII DXF. **Экспорт DXF** preserves supported circles, arcs, straight dimensions and plain table cells. Choose **Совместимый DXF R2000** in the DXF command for line and text output. Check the warnings for flattened objects. A sheet with linked BOM data stays intact when importing to a new sheet. See the [exchange limits and fixtures](tests/fixtures/dxf/README.md).

For a shaft and bore, choose **Сборка → Создать сопряжение → Соосность**. Select a leader and follower, then choose a cylindrical face on each by diameter or in 3D. The follower takes the shortest rotation to align the axes. At zero offset the follower cylinder midpoint keeps its position along the leader axis. Enter **Осевое смещение (мм)** to move along the displayed leader direction. Negative values reverse the motion. Set **Угол поворота (°)** from −180 to +180 to turn the follower about the same line. Positive angles follow the right-hand rule around the displayed axis. **Изменить смещение и угол** updates both values relative to the original alignment. For example, changing +5 to +2 moves the follower back 3 mm without changing its angle. Enable **Ограничить осевой ход** to set inclusive lower and upper offsets in millimetres. For example, a range of −3.5 to +2.5 permits 6 mm of travel. Equal values hold the offset at that position while still allowing angle edits. Clear the checkbox to remove the limits. Enable **Ограничить угол поворота** to restrict rotation separately. Both endpoints are included. A range of −30° to +90° allows a 120° turn. Equal endpoints hold the angle without locking travel. The limits must be ordered within −180° to +180°. Schema 42 mates support offset edits and travel limits without rotation. Schema 41 mates have no stored axis and remain fixed. Editing a source face later does not recompute the alignment.

Choose **Сборка → Создать сопряжение → Ползун** to slide a follower while keeping its orientation relative to the leader. The current pose defines zero. Select X, Y, Z or enter a nonzero direction in the leader frame. Enter a signed distance in **Осевое смещение (мм)** and optionally enable **Ограничить осевой ход**. Both endpoints are allowed. Use **Изменить смещение ползуна** to change the direction, distance or limits. Enter zero to return to the captured pose. The slider is driven by numeric input and does not support free dragging.

When creating a slider or editing it with **Изменить смещение ползуна**, choose **Обратить направление** to reverse the axis while keeping the entered offset and travel limits. For example, with limits of 0 to 20 mm, a 5 mm offset can move the follower 5 mm along negative X. Press the button again to restore the original direction. The preview shows the resulting position. Press **ОК** to apply the edit in one undoable step or **Esc** to discard it. The saved axis reopens as a custom direction. The button starts unpressed because it reverses the currently stored direction.

To derive a slider direction from geometry, enable **Ось по нормали к грани** when creating or editing a slider. Select **Ведущая грань** from the list or use **Выбрать ведущую грань в 3D**. Positive travel follows the outward normal, negative travel reverses it. The slider stores the direction in the leader frame. It follows the leader when it rotates, but later changes to the face do not recalculate the direction.

For a slider that travels parallel to a shaft or bore, enable **Ось по цилиндрической грани** when creating or editing a slider. Select **Цилиндрическая грань ведущего** by diameter or use **Выбрать цилиндрическую грань в 3D**. The slider copies the axis direction and keeps the current spacing and orientation. Enter negative travel to reverse the motion. Use **Соосность** if the two parts need to share a centerline.

To replace an existing slider direction, open **Изменить смещение ползуна** and select a face on the leader. The preview uses the original zero pose, current offset and travel limits. Press **Esc** during a 3D pick to return to the dialog. Press **ОК** to apply the change in one undoable step. Reopening shows the saved direction as a custom vector. Select a face again to update it after a geometry change.

In **Сборка → Создать сопряжение**, choose **Шарнир** to rotate a follower about an axis in the leader frame. Choose X, Y, Z or **Произвольное направление**. For a tilted axis enter a nonzero direction such as (0, 3, 4). Set **Точка оси** in leader coordinates (mm) to move that line through the hinge pin. The default is (0, 0, 0). The current placement defines zero. Enter a signed angle from −180° to 180° and check the predicted coordinates before confirming.

To run a hinge perpendicular to a flat surface, enable **Ось по нормали к грани** when creating or editing it. Select **Ведущая грань** from the list or use **Выбрать ведущую грань в 3D**. Enter **Точка оси** in the leader frame. The normal sets the direction only, so the axis can pass through any point you specify. Confirming saves the current direction and point. Select the face again after a geometry change to update them.

To place the hinge at the selected face’s area centroid, check **Точка оси в центре грани**. Enter **Смещение от центра X/Y/Z** in millimeters along the leader’s local axes. Selecting another plane updates the center and keeps the offsets. Reversing the normal leaves the point unchanged. Uncheck to restore the previous manual coordinates. Editing a coordinate directly switches to manual entry and retains the other two adjusted coordinates. A centroid can lie inside a hole or outside a concave face. Confirmation stores the numeric point and direction.

Choose **Обратить направление** while creating or editing a hinge to reverse rotation around the same line. For example, with limits of 0° to 110°, reversing the axis lets a lid open the other way at 90°. The point, angle and limits stay fixed. Press again to restore the original direction. A reversed axis reopens as a custom vector with the button off.

**Изменить угол шарнира** reuses the saved zero pose. To replace the rotation axis, enable **Ось по цилиндрической грани** in that dialog. Select a leader cylinder by diameter or in 3D. Check the axis point, direction and predicted position. Confirm to replace the point and direction in a single undoable edit. The angle and limits stay unchanged unless you edit them. To restrict a lid to 0°–110°, enable **Ограничить угол поворота** and enter 0 and 110. Both endpoints are allowed. Clear the checkbox to remove the restriction. To use a shaft or bore, enable **Ось по цилиндрической грани** when creating the hinge. Select the leader face by diameter or click **Выбрать цилиндрическую грань в 3D**. The resulting axis is a snapshot. Later changes to the source face do not move it. [Joint behavior and verification](tests/ansatz/README.md).

In **Фиксированное сопряжение**, select the leader and follower to inspect the offset before accepting. X, Y and Z are measured in millimetres along the leader's axes, even across different subassemblies. The angle is the smallest rotation between orientations in degrees. Display rounding does not change the stored transform.

When you edit an extrusion, planar assembly mates follow uniquely identified caps and polygon walls, including those preserved by sketch cuts and linked body Booleans. The cutter profile follows its sketch plane or named extrusion cap. For a blind pocket, choose **Дно вырезания** in the chain inspector to trace the tool end separately from the surrounding face. A planar mate on that floor follows depth edits. A through cut removes the floor and blocks the edit until the mate is detached.

For a straight profile segment, choose **Стенка вырезания** in the chain inspector. The sketch name and endpoint IDs distinguish walls, including those around an island. A mate follows a wall when the segment moves or the depth changes. Removing the segment or cutting the wall away blocks the edit. Curved walls are outside the planar mate workflow. The inspector traces edges between named walls, along the pocket floor and at the opening. For a through cut it distinguishes the entry and exit contours by the supporting faces. If multiple edges share the same pair of faces, the inspector leaves them unnamed.

Undo restores both the geometry and the placement. If a support face splits, **Выбор опорной грани** lists verified planar fragments by center coordinates in local millimeters. Choose a fragment for each affected mate and check its normal before confirming. Cancel returns to the draft without changing the assembly. Previously split faces require confirmation on subsequent geometry changes. Merged, missing or unverified references block the edit. Reopening a file still checks the saved geometry and placement.

### Draft a side of a polygon extrusion

Select the extrusion in feature history. Under **Грани выдавливания**, choose **Боковая грань** by its sketch endpoints. Click **Уклон** once the side resolves. Choose the start or end cap under **Нейтральная грань**. The section there stays fixed. A positive angle narrows the body toward the opposite cap. A negative angle widens it. Use a nonzero angle strictly between −90° and 90°.

**Проверить** computes the solid, volume and area. **ОК** commits one linked operation. Select it in history to **Изменить уклон** or **Удалить уклон**. Schema 34 records the source body, polygon sketch, endpoint IDs, neutral cap role and angle. Rebuild and reopen resolve both faces on the current solid. An ambiguous reference or failed draft cancels the edit.

The command handles one planar outer wall of a closed polygon extrusion. Its result is terminal. Multiple walls, curved profiles and arbitrary neutral planes remain outside this command.

### Hollow an extrusion

Select an extrusion in feature history. Under **Грани выдавливания**, choose **Начальная грань** or **Конечная грань** to identify the face to remove. Once the face resolves, click **Оболочка**. Set the wall thickness in millimeters and choose **Внутрь** to preserve the outside dimensions or **Наружу** to build outside the source. **Проверить** computes the exact solid, volume and surface area. Changing either parameter requires another check. **ОК** creates the linked result and hides the source in one undo step.

In history, **Изменить оболочку** updates thickness or direction. **Удалить оболочку** reveals the source when it has no other consumers. Schema 33 stores the source body and cap role. Reopening or changing the profile or depth resolves that cap again. If the cap is ambiguous or the offset fails, the edit is rejected.

This command opens one end of a single extrusion and uses sharp wall intersections. The shell is terminal in the parametric graph. Wall thickness must leave room for the cavity. Some concave profiles cannot be offset outward by OCCT.

### Fillet and chamfer a named edge

For a closed polygon extrusion, select the extrusion in feature history and choose **Проверить рёбра**. Under **Ребро выдавливания**, select a rim by cap and wall or a corner by its two walls. A rectangular prism exposes 12 distinct edges. Only unique outer edges are available. Inner loops and curved profiles are outside this selector.

For a sketch cut or a linked Boolean with a traceable input, choose **Проверить цепочку** and pick a named edge with one confirmed continuation.

Choose **Скругление ребра** or **Фаска ребра**. Enter a constant radius or symmetric setback in millimeters. **Проверить** builds the exact solid and reports its volume and surface area. Editing the dimension invalidates the check. **ОК** adds a linked feature and hides its input in one undo step. Cancel leaves the model unchanged.

Select the feature in history and choose **Изменить скругление** or **Изменить фаску** to verify a new size and update the same result body. **Удалить обработку ребра** removes the result and reveals the input if no other feature consumes it. Editing the input or reopening the document resolves the named edge again. A missing, split or merged edge blocks the rebuild before any changes are committed.

Schema 32 introduced linked edge modifiers for derived bodies. Schema 35 adds direct extrusion sources. The saved key identifies a pair of named faces. The kernel resolves the current edge index on each rebuild. Older independent results have no recorded edge key and stay independent. Each command processes one edge of one solid. Its output is terminal in the parametric graph. Existing assembly occurrences retain their original body references.

Merged workflows include exact primitives and boolean snapshots, STEP geometry exchange, constrained sketches, source-linked extrusion/revolution/cuts/fusion, drawing text/tables/dimensions, visual 3D notes, document tabs and recovery. Shared parameter dialogs, keyboard-accessible Ribbon menus and a cancellable Ribbon editor are available. See [delivery status](docs/DELIVERY_STATUS.md), [parallel delivery plan](docs/PARALLEL_DELIVERY_PLAN.md) and [completion specification](docs/PROJECT_COMPLETION_SPEC.md) for scope and acceptance limits.

Legacy display components remain separate from exact OCCT bodies. Legacy pipe wall thickness is validated but not persisted/rendered. Exact geometry uses the dedicated modeling panels; demo Ribbon commands are labelled. Assembly mates, surface modeling, sheet-metal unfolding, general feature suppression/reordering and persistent topological naming remain outstanding. Drawing dimensions use supported 2D sources; 3D notes do not provide semantic PMI.

[Workspace recovery](docs/reuse/WORKSPACE_RECOVERY.md) moves large sessions to IndexedDB and keeps a backup generation. When recovery pauses, check the open tabs and export JSON before choosing **Возобновить автосохранение**. Native JSON retains source definitions and BREP. STEP transfers static geometry with documented losses.

## Run and check

Use Node.js 22 and Python 3.12, matching CI. On branches with the committed lockfile:

```bash
npm ci
npm test
npm run build
npm run dev
```

Use a dedicated virtual environment for browser tests so unrelated pytest plugins stay out of collection. On Linux or macOS, install Chromium and start the production preview.

```bash
python -m venv "$HOME/.venvs/cadgui"
source "$HOME/.venvs/cadgui/bin/activate"
python -m pip install -r e2e/requirements.txt
python -m playwright install --with-deps chromium
npm run build
npm run preview -- --port 4173 --strictPort
```

In another terminal:

```bash
source "$HOME/.venvs/cadgui/bin/activate"
BENDCORE_URL=http://127.0.0.1:4173 python -m pytest e2e/ -v
```

`CHROMIUM_PATH` selects an existing Chromium executable. Run the full `e2e/` directory to include new suites. `npm test` covers static, functional and module checks; it does not replace browser tests.

The original CI baseline was [`920fe95`, CI 41439426314](https://github.com/Do4ent/CADGUI/actions/runs/41439426314). Later verification is recorded per delivery; passing an older commit does not verify a newer head. Required checks must pass before integration.

### Workspace command coverage

The [workspace audit](docs/WORKSPACE_COMMAND_PLAN.md#ribbon-audit-for-stage-9)
lists the 17 former Ribbon demos. All 17 now use working commands, including
[blind and through holes with optional countersinks, counterbores and metric thread annotations, linear assembly patterns, sketch mirrors and dimension editing](docs/WORKSPACE_EXTENSIONS.md).
Choose Эскиз → Размер to change a saved dimensional constraint and preview the solved profile.
The roadmap tracks acceptance of the documented prototype scope. General CAD
feature coverage is assessed separately.
