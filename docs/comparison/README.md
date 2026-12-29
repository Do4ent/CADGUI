# BendCore CAD Pro and SOLIDWORKS 2026 command comparison

[Download the filtered workbook](BendCore-SOLIDWORKS.xlsx?raw=true)

BendCore source revision 82f5a7c. The workbook uses Russian UI labels and preserves the English tool names from [SOLIDWORKS Design Help](https://help.solidworks.com/2026/english/SolidWorks/sldworks/c_solidworks_toolbars.htm).

The comparison below covers selected analogues and proposed commands. The workbook also lists 43 toolbar sections, including repeated labels across sections. Unmapped rows have no verified comparison. They are not a measure of missing functionality. Specification rows are candidates and may overlap with existing functions.

| SOLIDWORKS | BendCore | Status | Scope |
|---|---|---|---|
| [Hole Callout](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-050 | Отключено | Автоматическая выноска |
| [Note](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | Текст, TXT-001 и TXT-002 | Есть аналог | Подписи на листе |
| [Auto Balloon](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | Разместить позиции показанных строк без выносок | Частичный аналог | По строкам спецификации |
| [Multi-jog Leader](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-052 | Частичный аналог | Ломаная выноска |
| [Surface Finish](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-049 | Частичный аналог | Ручное обозначение |
| [Weld Symbol](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-049 | Частичный аналог | Ручное обозначение |
| [Geometric Tolerance](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-048 | Частичный аналог | Ручная рамка, без семантической проверки |
| [Hide/Show Annotations](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | Видимость 3D-заметки | Частичный аналог | Для заметок модели |
| [Datum Feature](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Annotations_Toolbar.htm) | TXT-048 | Частичный аналог | Ручное обозначение базы |
| [Insert Components](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Добавить вхождение | Частичный аналог | Тела текущего документа |
| [Clearance Verification](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Минимальный зазор | Частичный аналог | Только внутри плоского маршрута трубы. Нет общей проверки сборки |
| [Hide/Show Components](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Скрыть, Показать всё | Частичный аналог | Управление видимостью |
| [Mate](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Создать сопряжение | Частичный аналог | Семь режимов, включая шарнир и ползун |
| [Move Component](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Изменить вхождение | Частичный аналог | Числовая трансформация |
| [Rotate Component](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Изменить вхождение | Частичный аналог | Числовое задание поворота |
| [Auto Repair Mate](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Обновить привязку | Предложено | Этап 6, планируется ручная проверка неоднозначностей |
| [Replace Mate Entities](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Assembly_Toolbar.htm) | Заменить потерянную грань | Предложено | Этап 6 |
| [Smart Dimension](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Dimensions_Relations_Toolbar_and_Menus.htm) | Панель размеров | Частичный аналог | Отдельные типы и режимы |
| [Horizontal Dimension](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Dimensions_Relations_Toolbar_and_Menus.htm) | DIM-001 | Есть аналог | Горизонтальный размер |
| [Vertical Dimension](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Dimensions_Relations_Toolbar_and_Menus.htm) | DIM-002 | Есть аналог | Вертикальный размер |
| [Fully Define Sketch](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Dimensions_Relations_Toolbar_and_Menus.htm) | Показать степени свободы | Предложено | Этап 5, только диагностика |
| [Add Relation](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Dimensions_Relations_Toolbar_and_Menus.htm) | Ограничения эскиза | Частичный аналог | Поддерживаемый набор связей |
| [Model View](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Drawing_Toolbar.htm) | Вид сборки | Частичный аналог | Проекция сборки |
| [Projected View](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Drawing_Toolbar.htm) | Вид сборки | Частичный аналог | Поддерживаемые ориентации |
| [Update View](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Drawing_Toolbar.htm) | Обновить вид сборки | Частичный аналог | Обновление выбранного вида |
| [Extruded Boss/Base](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Выдавливание | Частичный аналог | Из поддерживаемых замкнутых эскизов |
| [Revolved Boss/Base](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Вращение эскиза | Частичный аналог | Ограниченный набор осей и профилей |
| [Swept Boss/Base](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Создать маршрут трубы | Частичный аналог | Кольцевое сечение, плоская трасса |
| [Suppress](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Подавить операцию | Частичный аналог | В истории построений |
| [Lofted Boss/Base](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Создать трубную деталь | Частичный аналог | Конический переход |
| [Unsuppress](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Восстановить операцию | Частичный аналог | При доступных зависимостях |
| [Linear Pattern](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Массив | Демо на ленте | Проверка кнопки ленты |
| [Extruded Cut](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Вырезание | Частичный аналог | Вырезание по эскизу |
| [Mirror Feature](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Зеркало | Демо на ленте | Проверка кнопки ленты |
| [Fillet](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Скругление | Частичный аналог | Поддерживаемые именованные рёбра |
| [Chamfer](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Фаска | Частичный аналог | Симметричная |
| [Combine](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Объединение тел, Вычитание тел, Пересечение тел | Частичный аналог | Пара допустимых тел |
| [Shell](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Оболочка | Частичный аналог | Поддерживаемые грани |
| [Draft](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Уклон | Частичный аналог | Поддерживаемые грани и нейтральная плоскость |
| [Simple Hole](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Features_Toolbar.htm) | Внутренний контур эскиза | Частичный аналог | Геометрический аналог без мастера отверстий |
| [Base-Flange/Tab](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Создать листовую деталь | Частичный аналог | Ограниченный профиль |
| [Unfold](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Развернуть деталь | Предложено | Этап 3, произвольная последовательность сгибов |
| [Fold](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Свернуть деталь | Предложено | Этап 3 |
| [Flatten](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Развёртка DXF | Частичный аналог | Один сгиб или Z-профиль |
| [Jog](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Создать Z-профиль | Частичный аналог | Два равных противоположных сгиба |
| [Sketched Bend](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Sheet_Metal_Toolbar.htm) | Добавить сгиб | Предложено | Этап 3 |
| [Select](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Выбор в сцене | Есть аналог | Выбор доступен в рабочей области |
| [Sketch or Exit Sketch](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_sketch_toolbar.htm) | Эскизы с ограничениями | Частичный аналог | 2D-профили |
| [Line](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_sketch_toolbar.htm) | Отрезок | Частичный аналог | Сегмент эскиза |
| [Circle](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_sketch_toolbar.htm) | Окружность | Частичный аналог | Окружность и круговой профиль |
| [Centerpoint Arc](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_sketch_toolbar.htm) | Дуга | Частичный аналог | В составе поддерживаемого контура |
| [New](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Новый документ | Есть аналог | Создание документа |
| [Open](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Импорт документа JSON | Частичный аналог | Нет подтверждения прямого открытия SLDPRT или SLDASM |
| [Rebuild](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Перестроение истории | Частичный аналог | Поддерживаемые операции |
| [Save](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Сохранение документа | Частичный аналог | JSON BendCore |
| [Delete](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Удалить | Есть аналог | Зависит от текущего выбора |
| [Update Drawings](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Обновить связанные виды | Предложено | Этап 8 |
| [Undo](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Отменить | Есть аналог | История текущего рабочего пространства |
| [Redo](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_standard.htm) | Повторить | Есть аналог | Возврат отменённой операции |
| [Swept Surface](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Surfaces_Toolbar.htm) | Поверхность по траектории | Предложено | Этап 4 |
| [Lofted Surface](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Surfaces_Toolbar.htm) | Экспорт наружной поверхности STEP | Частичный аналог | Только переход |
| [Knit Surface](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Surfaces_Toolbar.htm) | Сшить поверхности | Предложено | Этап 4 |
| [Trim Surface](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_Surfaces_Toolbar.htm) | Обрезать поверхность | Предложено | Этап 4 |
| [Bill of Materials](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_table_toolbar.htm) | Спецификация сборки | Частичный аналог | Таблица и позиции сборки |
| [General Table](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_table_toolbar.htm) | TXT-007 · Таблица | Частичный аналог | Текстовая сетка |
| [Spell Checker](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_tools_toolbar.htm) | TXT-078 | Есть аналог | Локальная проверка ru/en |
| [Measure](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_tools_toolbar.htm) | Фактический зазор | Частичный аналог | Специализированное измерение в маршруте |
| [Check](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_tools_toolbar.htm) | Проверить тело | Частичный аналог | Проверка точного тела |
| [Find and Replace Annotation](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_tools_toolbar.htm) | Поиск и замена текста | Частичный аналог | Текст чертежа |
| [Zoom to Fit](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_view_toolbar.htm) | Вписать модель | Есть аналог | Масштабирование вида |
| [Weld Bead](https://help.solidworks.com/2026/english/SolidWorks/sldworks/r_weldments_toolbar.htm) | Сварной шов | Демо на ленте | 3D-модель шва отличается от обозначения на листе |
