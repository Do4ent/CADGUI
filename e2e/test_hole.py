"""Browser acceptance for a blind hole created through the Model Ribbon."""

import math

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel, sketch_rows
from test_workspace_ribbon import context_ribbon, ribbon_action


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

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'hole-redone.json'),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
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
