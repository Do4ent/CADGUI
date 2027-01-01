"""Browser acceptance for creating and editing blind, through, countersunk, counterbored, and threaded holes."""

import math

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel, sketch_rows
from test_workspace_ribbon import context_ribbon, ribbon_action


def reopen_document(page, path):
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(path))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')


def test_blind_hole_validation_atomic_history_and_native_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=8)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'hole-base.json')
    extrusion, = base['sketchModel']['extrusions']

    hole = ribbon_action(context_ribbon(page, 'Модель'), 'hole')
    expect(hole).to_be_enabled()
    dialog = page.get_by_role('dialog', name='Отверстие', exact=True)
    target = dialog.get_by_label('Выдавливание', exact=True)
    support = dialog.get_by_label('Опорная грань', exact=True)
    center_x = dialog.get_by_label('Центр X (мм)', exact=True)
    center_y = dialog.get_by_label('Центр Y (мм)', exact=True)
    diameter = dialog.get_by_label('Диаметр (мм)', exact=True)
    depth = dialog.get_by_label('Глубина (мм)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    hole.click()
    expect(target).to_have_value(extrusion['id'])
    expect(support).to_have_value('end-cap')
    center_x.fill('4')
    center_y.fill('3')
    diameter.fill('2')
    depth.fill('4')
    expect(confirm).to_be_disabled()
    depth.fill('2')
    center_x.fill('0.5')
    expect(confirm).to_be_disabled()
    center_x.fill('4')
    expect(confirm).to_be_enabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).to_be_hidden()
    cancelled = save_document(page, tmp_path, 'hole-cancelled.json')
    assert cancelled['sketchModel'] == base['sketchModel']
    assert cancelled['exactModel'] == base['exactModel']

    hole.click()
    center_x.fill('4')
    center_y.fill('3')
    diameter.fill('2')
    depth.fill('2')
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)
    expect(sketch_rows(page)).to_have_count(2)

    created = save_document(page, tmp_path, 'hole-created.json')
    model = created['sketchModel']
    assert model['extrusions'] == [extrusion]
    cut, = model['cuts']
    assert created['schemaVersion'] == 53
    assert cut['blindHole'] is True
    source, = [sketch for sketch in model['sketches'] if sketch['id'] == cut['sketchId']]
    geometry = source['geometry']
    assert geometry['kind'] == 'circle'
    assert source['plane'] == 'XY'
    points = {point['id']: (point['x'], point['y']) for point in source['points']}
    center = points[geometry['center']]
    origin_x, origin_y, _ = source['origin']
    assert (center[0] + origin_x, center[1] + origin_y) == pytest.approx((4, 3))
    assert math.dist(center, points[geometry['rim']]) == pytest.approx(1)
    assert cut['targetBodyId'] == extrusion['bodyId']
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    assert cut['depth'] == 2
    expected_volume = 320 - 2 * math.pi
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(expected_volume, rel=1e-7)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(sketch_rows(page)).to_have_count(1)
    undone = save_document(page, tmp_path, 'hole-undone.json')
    assert undone['schemaVersion'] == base['schemaVersion']
    assert undone['sketchModel'] == base['sketchModel']
    assert undone['exactModel'] == base['exactModel']

    page.keyboard.press('Control+y')
    expect(sketch_rows(page)).to_have_count(2)
    redone = save_document(page, tmp_path, 'hole-redone.json')
    assert redone['schemaVersion'] == 53
    assert redone['sketchModel'] == model
    assert redone['exactModel'] == created['exactModel']

    reopen_document(page, tmp_path / 'hole-redone.json')
    reopened = save_document(page, tmp_path, 'hole-reopened.json')
    assert reopened['schemaVersion'] == created['schemaVersion']
    assert reopened['sketchModel'] == model
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(expected_volume, rel=1e-7)

    panel(page).locator(f'[data-cut-id="{cut["id"]}"]').get_by_role('button').first.click()
    panel(page).get_by_role('button', name='Изменить вырезание', exact=True).click()
    edit = page.get_by_role('dialog', name='Вырезание по эскизу', exact=True)
    expect(edit.get_by_label('Исходное тело', exact=True)).to_be_disabled()
    expect(edit.get_by_label('Опора вырезания', exact=True).locator('option[value=""]')).to_have_count(0)
    edit.get_by_label('Глубина вырезания', exact=True).fill('4')
    expect(edit.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
    expect(edit.get_by_text('Глубина глухого отверстия должна быть меньше толщины детали')).to_be_visible()
    edit.get_by_role('button', name='Отмена', exact=True).click()
    assert save_document(page, tmp_path, 'hole-rejected.json')['sketchModel'] == model

    history_hole = panel(page).locator(f'[data-history-id="cut:{cut["id"]}"]')
    expect(history_hole).to_contain_text('Глухое отверстие')
    history_hole.click()
    edit_hole = panel(page).get_by_role('button', name='Изменить отверстие', exact=True)
    edit_hole.click()
    dialog = page.get_by_role('dialog', name='Изменить отверстие', exact=True)
    target = dialog.get_by_label('Выдавливание', exact=True)
    support = dialog.get_by_label('Опорная грань', exact=True)
    center_x = dialog.get_by_label('Центр X (мм)', exact=True)
    center_y = dialog.get_by_label('Центр Y (мм)', exact=True)
    diameter = dialog.get_by_label('Диаметр (мм)', exact=True)
    depth = dialog.get_by_label('Глубина (мм)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    expect(target).to_be_disabled()
    expect(target).to_have_value(extrusion['id'])
    expect(support).to_have_value('end-cap')
    expect(center_x).to_have_value('4')
    expect(center_y).to_have_value('3')
    expect(diameter).to_have_value('2')
    expect(depth).to_have_value('2')
    expect(confirm).to_be_disabled()

    depth.fill('4')
    expect(confirm).to_be_disabled()
    expect(dialog.get_by_role('alert')).to_contain_text('меньше глубины выдавливания')
    depth.fill('3')
    center_x.fill('0.5')
    expect(confirm).to_be_disabled()
    expect(dialog.get_by_role('alert')).to_contain_text('внутри грани выдавливания')
    center_x.fill('6')
    expect(confirm).to_be_enabled()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    cancelled_edit = save_document(page, tmp_path, 'hole-edit-cancelled.json')
    assert cancelled_edit['sketchModel'] == reopened['sketchModel']
    assert cancelled_edit['exactModel'] == reopened['exactModel']

    edit_hole.click()
    expect(center_x).to_have_value('4')
    expect(depth).to_have_value('2')
    support.select_option('start-cap')
    center_x.fill('6')
    center_y.fill('5')
    diameter.fill('3')
    depth.fill('3')
    preview = dialog.locator('[data-hole-preview]')
    expect(preview).to_be_visible()
    circle = preview.locator('circle')
    expect(circle).to_have_attribute('cx', '6')
    expect(circle).to_have_attribute('cy', '5')
    expect(circle).to_have_attribute('r', '1.5')
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)
    expect(sketch_rows(page)).to_have_count(2)

    edited = save_document(page, tmp_path, 'hole-edited.json')
    edited_model = edited['sketchModel']
    assert edited['schemaVersion'] == 53
    assert edited_model['extrusions'] == [extrusion]
    assert edited_model['cuts'] == [{
        **cut,
        'depth': 3,
        'targetCap': {'featureId': extrusion['id'], 'role': 'start-cap'},
    }]
    assert [sketch['id'] for sketch in edited_model['sketches']] == [
        sketch['id'] for sketch in model['sketches']
    ]
    edited_source = next(sketch for sketch in edited_model['sketches'] if sketch['id'] == source['id'])
    assert edited_source['geometry'] == geometry
    edited_points = {point['id']: (point['x'], point['y']) for point in edited_source['points']}
    edited_center = edited_points[geometry['center']]
    origin_x, origin_y, origin_z = edited_source['origin']
    assert (edited_center[0] + origin_x, edited_center[1] + origin_y, origin_z) == pytest.approx((6, 5, 0))
    assert math.dist(edited_center, edited_points[geometry['rim']]) == pytest.approx(1.5)
    edited_volume = 320 - math.pi * 1.5**2 * 3
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(edited_volume, rel=1e-7)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    edit_undone = save_document(page, tmp_path, 'hole-edit-undone.json')
    assert edit_undone['sketchModel'] == reopened['sketchModel']
    assert edit_undone['exactModel'] == reopened['exactModel']

    page.keyboard.press('Control+y')
    edit_redone = save_document(page, tmp_path, 'hole-edit-redone.json')
    assert edit_redone['sketchModel'] == edited_model
    assert edit_redone['exactModel'] == edited['exactModel']

    reopen_document(page, tmp_path / 'hole-edit-redone.json')
    edit_reopened = save_document(page, tmp_path, 'hole-edit-reopened.json')
    assert edit_reopened['schemaVersion'] == edited['schemaVersion']
    assert edit_reopened['sketchModel'] == edited_model
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(edited_volume, rel=1e-7)


def test_through_hole_follows_thickness_and_converts_to_blind(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=8)
    extrude(page, depth=4)

    ribbon_action(context_ribbon(page, 'Модель'), 'hole').click()
    dialog = page.get_by_role('dialog', name='Отверстие', exact=True)
    hole_type = dialog.get_by_label('Тип отверстия', exact=True)
    expect(hole_type).to_have_value('blind')
    hole_type.select_option('through')
    dialog.get_by_label('Центр X (мм)', exact=True).fill('4')
    dialog.get_by_label('Центр Y (мм)', exact=True).fill('3')
    dialog.get_by_label('Диаметр (мм)', exact=True).fill('2')
    expect(dialog.get_by_label('Глубина (мм)', exact=True)).to_have_count(0)
    section = dialog.get_by_role('img', name='Разрез отверстия', exact=True)
    expect(section).to_be_visible()
    expect(section).to_contain_text('Глубина: 4 мм')
    expect(section).to_contain_text('Сквозной выход')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).to_be_hidden(timeout=120000)

    created = save_document(page, tmp_path, 'through-hole-created.json')
    assert created['schemaVersion'] == 56
    extrusion, = created['sketchModel']['extrusions']
    cut, = created['sketchModel']['cuts']
    assert cut['throughHole'] is True
    assert cut['depth'] == 4
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx((80 - math.pi) * 4, rel=1e-7)

    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()
    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    extrusion_edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    extrusion_edit.get_by_label('Глубина выдавливания', exact=True).fill('7')
    extrusion_edit.get_by_role('button', name='ОК', exact=True).click()
    expect(extrusion_edit).to_be_hidden(timeout=120000)

    rebuilt = save_document(page, tmp_path, 'through-hole-rebuilt.json')
    assert rebuilt['sketchModel']['extrusions'] == [{**extrusion, 'depth': 7}]
    assert rebuilt['sketchModel']['cuts'] == [{**cut, 'depth': 7}]

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'through-hole-undone.json')
    assert undone['sketchModel'] == created['sketchModel']
    assert undone['exactModel'] == created['exactModel']

    page.keyboard.press('Control+y')
    redone = save_document(page, tmp_path, 'through-hole-redone.json')
    assert redone['schemaVersion'] == 56
    assert redone['sketchModel'] == rebuilt['sketchModel']
    assert redone['exactModel'] == rebuilt['exactModel']

    reopen_document(page, tmp_path / 'through-hole-redone.json')
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx((80 - math.pi) * 7, rel=1e-7)
    history_hole = history.locator(f'[data-history-id="cut:{cut["id"]}"]')
    expect(history_hole).to_contain_text('Сквозное отверстие')
    history_hole.click()
    panel(page).get_by_role('button', name='Изменить отверстие', exact=True).click()
    edit = page.get_by_role('dialog', name='Изменить отверстие', exact=True)
    hole_type = edit.get_by_label('Тип отверстия', exact=True)
    expect(hole_type).to_have_value('through')
    hole_type.select_option('blind')
    edit.get_by_label('Глубина (мм)', exact=True).fill('2')
    section = edit.get_by_role('img', name='Разрез отверстия', exact=True)
    expect(section).to_be_visible()
    expect(section).to_contain_text('Глубина: 2 мм')
    expect(section).to_contain_text('Остаток дна: 5 мм')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).to_be_hidden(timeout=120000)

    converted = save_document(page, tmp_path, 'through-hole-converted.json')
    blind, = converted['sketchModel']['cuts']
    assert blind['blindHole'] is True
    assert 'throughHole' not in blind
    assert blind['id'] == cut['id']
    assert blind['sketchId'] == cut['sketchId']
    assert blind['bodyId'] == cut['bodyId']
    assert blind['depth'] == 2
    assert inspect(page, blind['bodyId'])['volume'] == pytest.approx(560 - 2 * math.pi, rel=1e-7)


def test_through_countersink_validation_volume_history_and_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=8)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'countersink-base.json')

    ribbon_action(context_ribbon(page, 'Модель'), 'hole').click()
    dialog = page.get_by_role('dialog', name='Отверстие', exact=True)
    dialog.get_by_label('Тип отверстия', exact=True).select_option('through')
    center_x = dialog.get_by_label('Центр X (мм)', exact=True)
    center_x.fill('4')
    dialog.get_by_label('Центр Y (мм)', exact=True).fill('3')
    dialog.get_by_label('Диаметр (мм)', exact=True).fill('2')
    countersink = dialog.get_by_role('checkbox', name='Зенковка', exact=True)
    expect(countersink).not_to_be_checked()
    countersink.check()
    diameter = dialog.get_by_label('Диаметр зенковки (мм)', exact=True)
    angle = dialog.get_by_label('Угол зенковки (°)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    angle.fill('90')
    diameter.fill('2')
    expect(confirm).to_be_disabled()
    diameter.fill('4')
    angle.fill('180')
    expect(confirm).to_be_disabled()
    angle.fill('20')
    expect(confirm).to_be_disabled()
    angle.fill('90')
    center_x.fill('1.5')
    expect(confirm).to_be_disabled()
    center_x.fill('4')
    expect(confirm).to_be_enabled()
    section = dialog.get_by_role('img', name='Разрез отверстия', exact=True)
    expect(section).to_contain_text('Сквозной выход')
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)

    created = save_document(page, tmp_path, 'countersink-created.json')
    assert created['schemaVersion'] == 57
    assert created['sketchModel']['extrusions'] == base['sketchModel']['extrusions']
    cut, = created['sketchModel']['cuts']
    assert cut['throughHole'] is True
    assert cut['depth'] == 4
    assert cut['countersink'] == {'diameter': 4, 'angle': 90}
    # The through bore already accounts for the cylindrical core of the frustum.
    volume = 320 - math.pi * (4 + 4 / 3)
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'countersink-undone.json')
    assert undone['schemaVersion'] == base['schemaVersion']
    assert undone['sketchModel'] == base['sketchModel']
    assert undone['exactModel'] == base['exactModel']

    page.keyboard.press('Control+y')
    redone = save_document(page, tmp_path, 'countersink-redone.json')
    assert redone['schemaVersion'] == 57
    assert redone['sketchModel'] == created['sketchModel']
    assert redone['exactModel'] == created['exactModel']

    reopen_document(page, tmp_path / 'countersink-redone.json')
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)
    history_hole = panel(page).locator(f'[data-history-id="cut:{cut["id"]}"]')
    expect(history_hole).to_contain_text('Отверстие с зенковкой')
    history_hole.click()
    panel(page).get_by_role('button', name='Изменить отверстие', exact=True).click()
    edit = page.get_by_role('dialog', name='Изменить отверстие', exact=True)
    expect(edit.get_by_label('Тип отверстия', exact=True)).to_have_value('through')
    expect(edit.get_by_role('checkbox', name='Зенковка', exact=True)).to_be_checked()
    edit_diameter = edit.get_by_label('Диаметр зенковки (мм)', exact=True)
    edit_angle = edit.get_by_label('Угол зенковки (°)', exact=True)
    edit_confirm = edit.get_by_role('button', name='ОК', exact=True)
    expect(edit_diameter).to_have_value('4')
    expect(edit_angle).to_have_value('90')
    expect(edit_confirm).to_be_disabled()
    edit_diameter.fill('5')
    edit_angle.fill('120')
    expect(edit_confirm).to_be_enabled()
    edit_confirm.click()
    expect(edit).to_be_hidden(timeout=120000)

    edited = save_document(page, tmp_path, 'countersink-edited.json')
    assert edited['schemaVersion'] == 57
    assert edited['sketchModel']['cuts'] == [{**cut, 'countersink': {'diameter': 5, 'angle': 120}}]
    entry_radius = 2.5
    cone_depth = (entry_radius - 1) / math.tan(math.radians(120 / 2))
    extra_volume = math.pi * cone_depth * (entry_radius**2 + entry_radius - 2) / 3
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(320 - 4 * math.pi - extra_volume, rel=1e-7)


def test_blind_counterbore_validation_volume_reopen_and_switch_to_countersink(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=8)
    extrude(page, depth=4)

    ribbon_action(context_ribbon(page, 'Модель'), 'hole').click()
    dialog = page.get_by_role('dialog', name='Отверстие', exact=True)
    expect(dialog.get_by_label('Тип отверстия', exact=True)).to_have_value('blind')
    center_x = dialog.get_by_label('Центр X (мм)', exact=True)
    center_x.fill('4')
    dialog.get_by_label('Центр Y (мм)', exact=True).fill('3')
    dialog.get_by_label('Диаметр (мм)', exact=True).fill('2')
    dialog.get_by_label('Глубина (мм)', exact=True).fill('3')
    dialog.get_by_role('checkbox', name='Цековка', exact=True).check()
    diameter = dialog.get_by_label('Диаметр цековки (мм)', exact=True)
    depth = dialog.get_by_label('Глубина цековки (мм)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    depth.fill('1')
    diameter.fill('2')
    expect(confirm).to_be_disabled()
    diameter.fill('4')
    depth.fill('0')
    expect(confirm).to_be_disabled()
    depth.fill('3')
    expect(confirm).to_be_disabled()
    depth.fill('1')
    center_x.fill('1.5')
    expect(confirm).to_be_disabled()
    center_x.fill('4')
    expect(confirm).to_be_enabled()
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)

    created = save_document(page, tmp_path, 'counterbore-created.json')
    assert created['schemaVersion'] == 58
    cut, = created['sketchModel']['cuts']
    assert cut['blindHole'] is True
    assert cut['depth'] == 3
    assert cut['counterbore'] == {'diameter': 4, 'depth': 1}
    volume = 320 - math.pi * (2**2 * 1 + 1**2 * 2)
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)

    reopen_document(page, tmp_path / 'counterbore-created.json')
    reopened = save_document(page, tmp_path, 'counterbore-reopened.json')
    assert reopened['schemaVersion'] == 58
    assert reopened['sketchModel'] == created['sketchModel']
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)

    history_hole = panel(page).locator(f'[data-history-id="cut:{cut["id"]}"]')
    expect(history_hole).to_contain_text('Отверстие с цековкой')
    history_hole.click()
    panel(page).get_by_role('button', name='Изменить отверстие', exact=True).click()
    edit = page.get_by_role('dialog', name='Изменить отверстие', exact=True)
    counterbore = edit.get_by_role('checkbox', name='Цековка', exact=True)
    countersink = edit.get_by_role('checkbox', name='Зенковка', exact=True)
    expect(counterbore).to_be_checked()
    expect(countersink).not_to_be_checked()
    expect(edit.get_by_label('Диаметр цековки (мм)', exact=True)).to_have_value('4')
    expect(edit.get_by_label('Глубина цековки (мм)', exact=True)).to_have_value('1')

    countersink.check()
    expect(counterbore).not_to_be_checked()
    counterbore.check()
    expect(countersink).not_to_be_checked()
    countersink.check()
    edit.get_by_label('Диаметр зенковки (мм)', exact=True).fill('4')
    edit.get_by_label('Угол зенковки (°)', exact=True).fill('90')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).to_be_hidden(timeout=120000)

    switched = save_document(page, tmp_path, 'counterbore-switched.json')
    switched_cut, = switched['sketchModel']['cuts']
    assert switched['schemaVersion'] == 57
    assert 'counterbore' not in switched_cut
    assert switched_cut == {
        key: value for key, value in cut.items() if key != 'counterbore'
    } | {'countersink': {'diameter': 4, 'angle': 90}}
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(320 - math.pi * (3 + 4 / 3), rel=1e-7)


def test_through_hole_thread_validation_reopen_and_removal(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=8)
    extrude(page, depth=4)

    ribbon_action(context_ribbon(page, 'Модель'), 'hole').click()
    dialog = page.get_by_role('dialog', name='Отверстие', exact=True)
    dialog.get_by_label('Тип отверстия', exact=True).select_option('through')
    dialog.get_by_label('Центр X (мм)', exact=True).fill('5')
    dialog.get_by_label('Центр Y (мм)', exact=True).fill('4')
    dialog.get_by_role('checkbox', name='Резьба', exact=True).check()
    dialog.get_by_label('Размер резьбы', exact=True).select_option('M6')
    expect(dialog.get_by_label('Диаметр (мм)', exact=True)).to_have_value('5')
    thread_depth = dialog.get_by_label('Глубина резьбы (мм)', exact=True)
    dialog.get_by_label('Направление резьбы', exact=True).select_option('left')
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    thread_depth.fill('5')
    expect(confirm).to_be_disabled()
    marker = dialog.locator('[data-hole-thread-extent]')
    expect(marker).to_have_count(0)
    expect(dialog.locator('[data-hole-preview] circle')).to_have_count(0)
    thread_depth.fill('3')
    expect(confirm).to_be_enabled()
    expect(marker).to_be_visible()
    expect(dialog.locator('[data-hole-section]')).to_contain_text('M6×1 LH')
    # The marker spans the nominal diameter, not the smaller tap drill.
    span = marker.evaluate('el => el.getBBox().width / el.parentElement.querySelector("path").getBBox().width')
    assert span == pytest.approx(6 / 10)
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)

    created = save_document(page, tmp_path, 'threaded-hole-created.json')
    assert created['schemaVersion'] == 59
    cut, = created['sketchModel']['cuts']
    assert cut['throughHole'] is True
    assert cut['depth'] == 4
    assert cut['thread'] == {'size': 'M6', 'depth': 3, 'hand': 'left'}
    volume = 320 - math.pi * 2.5**2 * 4
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)

    reopen_document(page, tmp_path / 'threaded-hole-created.json')
    reopened = save_document(page, tmp_path, 'threaded-hole-reopened.json')
    assert reopened['schemaVersion'] == 59
    assert reopened['sketchModel'] == created['sketchModel']
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)

    history_hole = panel(page).locator(f'[data-history-id="cut:{cut["id"]}"]')
    expect(history_hole).to_contain_text('M6×1 LH')
    history_hole.click()
    panel(page).get_by_role('button', name='Изменить отверстие', exact=True).click()
    edit = page.get_by_role('dialog', name='Изменить отверстие', exact=True)
    thread = edit.get_by_role('checkbox', name='Резьба', exact=True)
    diameter = edit.get_by_label('Диаметр (мм)', exact=True)
    expect(thread).to_be_checked()
    expect(edit.get_by_label('Размер резьбы', exact=True)).to_have_value('M6')
    expect(edit.get_by_label('Глубина резьбы (мм)', exact=True)).to_have_value('3')
    expect(edit.get_by_label('Направление резьбы', exact=True)).to_have_value('left')
    thread.uncheck()
    expect(diameter).to_have_value('5')
    expect(diameter).to_be_editable()
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).to_be_hidden(timeout=120000)

    removed = save_document(page, tmp_path, 'threaded-hole-removed.json')
    assert removed['schemaVersion'] == 56
    assert removed['sketchModel']['cuts'] == [
        {key: value for key, value in cut.items() if key != 'thread'},
    ]
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(volume, rel=1e-7)
    expect(history_hole).not_to_contain_text('M6×1 LH')
