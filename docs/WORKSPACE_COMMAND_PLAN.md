# P1-07 · Workspace command plan

This is a proposed sequence within [Workspaces](IMPLEMENTATION_ROADMAP.md#p1-07--workspaces).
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
| 7 · [Mechanisms (two-drive closure)](reuse/MECHANISMS.md) | Driven hinges, sliders and coaxial mates | Перетащить компонент, Свободное вращение, Свободное скольжение, Замкнуть кинематическую цепь, Проверить механизм | Respect degrees of freedom and limits during dragging. Verify loop residuals and cancellation. |
| 8 · [Drawings and exchange](reuse/DRAWING_REVIEW.md) | Обновить вид сборки, Настроить вид сборки, Размер ребра сборки, Перепривязать размер ребра | Обновить связанные виды, Найти потерянные привязки, Проверить потери при экспорте DXF | Update a group of views without silently reassigning dimensions. Report unresolved references and omitted entities. |
| 9 · Acceptance | Existing command registry, Ribbon and workspace panels | Audit the entry points listed below | Every enabled command performs the advertised action or is clearly unavailable. Verify keyboard access, cancellation, history, save and reopen, build and Chromium CI. |

## Ribbon audit for stage 9

At base 15b0948, [CustomRibbon.tsx](../src/CustomRibbon.tsx) marks these 17
entries as demo. The flag describes that Ribbon entry only. Some workflows
already have working commands in a dedicated panel. Check those paths before
implementing a new command.

| Group | Entry labels |
| --- | --- |
| Построение | Эскиз, Выдавливание, Отверстие, Скругление, Фаска, Оболочка, Массив, Зеркало |
| Сборка | Сечение |
| Эскиз | Размер |
| Чертёж | Лист, Виды |
| Поверхности | Поверхность, Лофт, По траектории |
| Сварка | Сварной шов |
| Анализ | Измерить |

Stages 3, 4 and 5 can proceed independently of route editing with separate
file ownership. Stage 7 depends on stable reference handling from stage 6.
Run the applicable stage 9 checks on each delivery as well as on the
integrated workspace.
