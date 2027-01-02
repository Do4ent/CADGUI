# P1-07 · Workspace command plan

This sequence records the nine stages in [Workspaces](IMPLEMENTATION_ROADMAP.md#p1-07--workspaces-verified-for-documented-scope).
It does not change the eight roadmap packages or the product maturity estimate.
Russian labels in the proposed column are working names. Entries can be dialog
actions, automatic feedback or menu commands. Acceptance applies to the
specific behavior in the last column.

| Stage | Available baseline | Proposed commands or delivery | Acceptance check |
| --- | --- | --- | --- |
| 1 · Tube dimension | Создать маршрут трубы, Редактировать маршрут трубы, Минимальный зазор | Automatic gap dimension in the preview (delivered in #174) | The line joins the two measured outer points, follows changes and disappears at contact. |
| 2 · Route editing (delivered in #176) | Добавить гиб, Удалить гиб | Выбрать ближайшие участки, Перейти к гибу, Вставить гиб, Переместить гиб | Select the correct rows from the dimension. Insert and reorder bends without losing their individual parameters. |
| 3 · Sheet metal (ordered strips) | Создать листовую деталь, Создать Z-профиль, Развёртка DXF | Добавить сгиб, Редактировать сгиб, Развернуть деталь, Свернуть деталь, Экспортировать линии сгиба в DXF | Use Создать многосгибную деталь for 1–16 parallel bends. Verify the blank length and every DXF bend line against [independent measurements](../tests/sheet-metal/README.md#ordered-strip). |
| 4 · [Circular surfaces](reuse/SURFACES.md) | Экспорт наружной поверхности STEP for a reducer | Поверхность по сечениям, Поверхность по траектории, Обрезать поверхность, Сшить поверхности | Check boundaries, continuity, area and STEP round trips. Report open seams. |
| 5 · [Sketch diagnostics](reuse/SKETCH_CONFLICTS.md#on-demand-checks-for-rejected-drafts) | Automatic explanations for supported contradictions | Найти конфликтующие ограничения, Показать степени свободы, Выделить зависимые элементы | Isolate coupled nonlinear failures. Check explanations against a nearby solvable control. |
| 6 · [Associative coaxial mates](reuse/CYLINDER_LINKS.md) | Face selection captures an axis snapshot | Привязать ось к грани, Обновить привязку, Заменить потерянную грань | Rebuild after geometry changes. Stop on ambiguous references and preserve the last valid pose. |
| 7 · [Mechanisms (two-drive closure)](reuse/MECHANISMS.md) | Driven hinges, sliders and coaxial mates | Перетащить компонент, Свободное вращение, Свободное скольжение, Замкнуть кинематическую цепь, Проверить механизм, Контроль столкновений, Проверить траекторию, Адаптивное уточнение | Respect degrees of freedom and limits during dragging. Verify loop residuals and cancellation. |
| 8 · [Drawings and exchange](reuse/DRAWING_REVIEW.md) | Обновить вид сборки, Настроить вид сборки, Размер ребра сборки, Перепривязать размер ребра | Обновить связанные виды, Найти потерянные привязки, Проверить потери при экспорте DXF | Update a group of views without silently reassigning dimensions. Report unresolved references and omitted entities. |
| 9 · Acceptance | Existing command registry, Ribbon and workspace panels | Audit the entry points listed below | Every enabled command performs the advertised action or is clearly unavailable. Verify keyboard access, cancellation, history, save and reopen, build and Chromium CI. |

## Ribbon audit for stage 9

At base 15b0948, the Ribbon marked 17 entries as demos. All 17 now
route to existing operations under their normal prerequisites.
Command availability is shared by the main
Ribbon, its menu, quick access and the contextual strip. Saved layouts keep
their existing command IDs.

| Entry | Action and limits |
| --- | --- |
| Эскиз | Open the sketch editor with the standard rectangle draft. Escape discards the draft. |
| Выдавливание | Open extrusion for the selected sketch. The editor validates the profile. |
| Отверстие | [Blind](WORKSPACE_EXTENSIONS.md#blind-circular-hole) or [through hole](WORKSPACE_EXTENSIONS.md#through-holes) on a terminal rectangular XY extrusion. Use [Изменить отверстие](WORKSPACE_EXTENSIONS.md#edit-a-blind-hole) to edit the center, diameter, cap, type, blind depth and optional [countersink](WORKSPACE_EXTENSIONS.md#countersinks) or [counterbore](WORKSPACE_EXTENSIONS.md#counterbores) together. [Metric thread annotations](WORKSPACE_EXTENSIONS.md#metric-thread-annotations) select the tap drill. |
| Скругление | Select an unambiguous linked edge in the Boolean history inspector. |
| Фаска | Use the same edge selection to open chamfer parameters. |
| Оболочка | Select a resolved extrusion cap in the history inspector. |
| Массив | [Linear assembly pattern](WORKSPACE_EXTENSIONS.md#linear-assembly-pattern) along a world axis with signed spacing, independent copies and [optional exact interference checks](WORKSPACE_EXTENSIONS.md#exact-interference-in-the-pattern-preview). |
| Зеркало | [Mirror a sketch](WORKSPACE_EXTENSIONS.md#sketch-mirror) about U, V or a line defined by angle and signed offset in its local plane. Optionally link the copy to the source. |
| Сечение | Toggle viewport clipping between XY and off. Use the viewport selector to change planes. |
| Размер | [Edit a saved sketch dimension](WORKSPACE_EXTENSIONS.md#sketch-dimension) and preview the solved shape. Create constraints in the sketch editor. |
| Лист | Switch to the drawing and add one sheet in drawing history. |
| Виды | Open assembly projection settings when an occurrence has an exact body. |
| Поверхность | Choose a circular loft or sweep. |
| Лофт | Open circular loft parameters. |
| По траектории | Open circular sweep parameters. |
| Сварной шов | Place a manual weld annotation on the drawing. No weld geometry is generated. |
| Измерить | Inspect the selected exact body's area, bounds and solid volume where applicable. |

Use the Сборка context strip for Лист and Виды. Drawing commands use
the drawing toolbar while the drawing is active. The model commands reuse
the enabled controls of the mounted sketch and exact-body panels. A hidden
or unavailable panel can make its actions unavailable.

The acceptance suite covers the availability policy, keyboard launch,
cancellation, sections, surface dialogs, weld annotations, sheet undo/redo
and JSON reopen. See [Chromium cases](../e2e/test_workspace_ribbon.py)
and [policy checks](../src/components/ribbon/workspaceActions.test.cjs).
