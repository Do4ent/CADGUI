"""Sketch Mirror through the contextual Ribbon and native document lifecycle."""

from math import sqrt

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect, model, panel, select_sketch, sketch_rows
from test_workspace_ribbon import context_ribbon, ribbon_action


def document_content(document):
    # Undo and redo are edits, so their modification timestamps advance.
    return {key: value for key, value in document.items() if key != 'modifiedAt'}


def test_sketch_mirror_validates_previews_and_saves_an_independent_copy(page, tmp_path):
    page.keyboard.press('Alt+3')
    mirror = ribbon_action(context_ribbon(page, 'Эскиз'), 'mirror')
    expect(mirror).to_be_disabled()
    source_id = create_sketch(page, plane='XZ')
    select_sketch(page, source_id)
    before = save_document(page, tmp_path, 'before-mirror.json')
    source = model(before)['sketches'][0]

    expect(mirror).to_be_enabled()
    mirror.click()
    dialog = page.get_by_role('dialog', name='Зеркало эскиза', exact=True)
    axis = dialog.get_by_label('Ось отражения', exact=True)
    offset = dialog.get_by_label('Смещение оси (мм)', exact=True)
    name = dialog.get_by_label('Имя копии', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    expect(axis).to_have_value('v')
    expect(offset).to_have_value('0')
    default_name = name.input_value()
    assert default_name.strip() and default_name != source['name']

    for invalid_offset in ('', '1e309'):
        offset.fill(invalid_offset)
        expect(confirm).to_be_disabled()
    offset.fill('5')
    name.fill('   ')
    expect(confirm).to_be_disabled()
    name.fill(source['name'])
    expect(confirm).to_be_disabled()
    name.fill('Отражённый профиль')
    expect(confirm).to_be_enabled()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(sketch_rows(page)).to_have_count(1)
    assert save_document(page, tmp_path, 'cancelled-mirror.json') == before

    mirror.click()
    preview = dialog.locator('[data-mirror-preview]')
    axis_line = preview.locator('[data-mirror-axis-line]')
    source_path = preview.locator('[data-mirror-source-path]')
    copy_path = preview.locator('[data-mirror-copy-path]')
    expect(preview).to_be_visible()
    initial_geometry = copy_path.get_attribute('d')
    original_geometry = source_path.get_attribute('d')
    offset.fill('2,5')
    expect(axis_line).to_have_attribute('x1', '2.5')
    offset.fill('5')
    axis.select_option('u')
    expect(axis_line).to_have_attribute('y1', '-5')
    axis.select_option('v')
    expect(axis_line).to_have_attribute('x1', '5')
    assert copy_path.get_attribute('d') != initial_geometry
    expect(source_path).to_have_attribute('d', original_geometry)
    expect(sketch_rows(page)).to_have_count(1)
    name.fill('Отражённый профиль')
    confirm.click()
    expect(dialog).to_be_hidden()
    expect(sketch_rows(page)).to_have_count(2)

    filename = 'mirrored-sketch.json'
    after = save_document(page, tmp_path, filename)
    copy = next(sketch for sketch in model(after)['sketches'] if sketch['id'] != source_id)
    assert copy['name'] == 'Отражённый профиль'
    assert copy['plane'] == source['plane']
    assert copy['origin'] == source['origin']
    assert copy['closed'] is True
    reflected_points = sorted((point['x'], point['y']) for point in copy['points'])
    for actual, expected in zip(reflected_points, [(8, 0), (8, 3), (10, 0), (10, 3)], strict=True):
        assert actual == pytest.approx(expected)
    signed_dimensions = {row['kind']: row['value'] for row in copy['constraints']
                         if row['kind'] in ('dx', 'dy')}
    assert signed_dimensions == {'dx': -2, 'dy': 3}
    assert model(after) == {**model(before), 'sketches': [source, copy]}
    assert after['exactModel'] == before['exactModel']

    page.keyboard.press('Control+z')
    expect(sketch_rows(page)).to_have_count(1)
    assert document_content(save_document(page, tmp_path, 'mirror-undone.json')) == document_content(before)
    page.keyboard.press('Control+y')
    expect(sketch_rows(page)).to_have_count(2)
    assert document_content(save_document(page, tmp_path, 'mirror-redone.json')) == document_content(after)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(2)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect(sketch_rows(page)).to_have_count(2)
    assert model(save_document(page, tmp_path, 'mirror-reopened.json')) == model(after)

    edit_width(page, source_id, 4)
    edited_source, retained_copy = model(save_document(page, tmp_path, 'mirror-source-edited.json'))['sketches']
    assert next(row for row in edited_source['constraints'] if row['kind'] == 'dx')['value'] == 4
    assert retained_copy == copy

    select_sketch(page, copy['id'])
    extrude(page, depth=4)
    extruded = save_document(page, tmp_path, 'mirror-extruded.json')
    feature, = model(extruded)['extrusions']
    assert feature['sketchId'] == copy['id']
    solid = inspect(page, feature['bodyId'])
    assert solid['volume'] == pytest.approx(24, rel=1e-9)
    assert solid['bounds'][0] == pytest.approx([8, -4, 0], abs=1e-6)
    assert solid['bounds'][1] == pytest.approx([10, 0, 3], abs=1e-6)

    select_sketch(page, copy['id'])
    panel(page).get_by_role('button', name='Редактировать эскиз', exact=True).click()
    editor = page.get_by_role('dialog', name='Редактор эскиза', exact=True)
    width = editor.get_by_label('Ширина эскиза', exact=True)
    expect(width).to_have_value('2')
    width.fill('5')
    editor.get_by_role('button', name='ОК', exact=True).click()
    expect(editor).to_be_hidden(timeout=120000)
    updated = model(save_document(page, tmp_path, 'mirror-copy-edited.json'))
    updated_source, updated_copy = updated['sketches']
    assert updated_source == edited_source
    assert next(row for row in updated_copy['constraints'] if row['kind'] == 'dx')['value'] == -5
    assert updated['extrusions'] == [feature]
    assert inspect(page, feature['bodyId'])['volume'] == pytest.approx(60, rel=1e-9)


def test_sketch_mirror_across_an_oblique_line_preserves_editable_dimensions(page, tmp_path):
    page.keyboard.press('Alt+3')
    ribbon = context_ribbon(page, 'Эскиз')
    source_id = create_sketch(page)
    select_sketch(page, source_id)
    before = save_document(page, tmp_path, 'before-oblique-mirror.json')
    source, = model(before)['sketches']

    ribbon_action(ribbon, 'mirror').click()
    dialog = page.get_by_role('dialog', name='Зеркало эскиза', exact=True)
    dialog.get_by_label('Ось отражения', exact=True).select_option('line')
    angle = dialog.get_by_label('Угол оси', exact=True)
    offset = dialog.get_by_label('Смещение оси (мм)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    preview = dialog.locator('[data-mirror-preview]')
    for invalid_angle in ('', '1e309', '-181', '181'):
        angle.fill(invalid_angle)
        expect(angle).to_have_attribute('aria-invalid', 'true')
        expect(confirm).to_be_disabled()
        expect(preview).to_have_count(0)
    angle.fill('45')
    offset.fill('-2')
    expect(confirm).to_be_enabled()
    expect(preview).to_be_visible()
    axis_line = preview.locator('[data-mirror-axis-line]')
    x1, y1, x2, y2 = (float(axis_line.get_attribute(attr)) for attr in ('x1', 'y1', 'x2', 'y2'))
    assert abs(x2 - x1) > 0
    shift = 2 * sqrt(2)
    # SVG negates sketch Y, so the preview axis satisfies x + y = 2√2.
    assert (x1 + y1, x2 + y2) == pytest.approx((shift, shift), abs=1e-6)
    expect(sketch_rows(page)).to_have_count(1)
    confirm.click()
    expect(dialog).to_be_hidden()
    expect(sketch_rows(page)).to_have_count(2)

    mirrored = save_document(page, tmp_path, 'oblique-mirror.json')
    assert mirrored['schemaVersion'] == 54
    original, copy = mirrored['sketchModel']['sketches']
    assert original == source
    assert copy['id'] != source_id
    assert copy['closed'] is True
    assert copy['constraintAngle'] == pytest.approx(90)
    for old_point, new_point in zip(source['points'], copy['points'], strict=True):
        assert (new_point['x'], new_point['y']) == pytest.approx(
            (old_point['y'] + shift, old_point['x'] - shift), abs=1e-6,
        )

    select_sketch(page, copy['id'])
    extrude(page, depth=4)
    feature, = save_document(page, tmp_path, 'oblique-extruded.json')['sketchModel']['extrusions']
    assert feature['sketchId'] == copy['id']
    body_id = feature['bodyId']
    solid = inspect(page, body_id)
    assert solid['volume'] == pytest.approx(24, rel=1e-9)
    assert solid['bounds'][0] == pytest.approx((shift, -shift, 0), abs=1e-6)
    assert solid['bounds'][1] == pytest.approx((3 + shift, 2 - shift, 4), abs=1e-6)

    select_sketch(page, copy['id'])
    ribbon_action(ribbon, 'dimension').click()
    dimension = page.get_by_role('dialog', name='Размер эскиза', exact=True)
    dimension.get_by_label('Размер', exact=True).select_option('width')
    value = dimension.get_by_label('Значение', exact=True)
    expect(value).to_have_value('2')
    value.fill('5')
    dimension.get_by_role('button', name='ОК', exact=True).click()
    expect(dimension).to_be_hidden(timeout=120000)
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)

    filename = 'oblique-width-edited.json'
    edited = save_document(page, tmp_path, filename)
    assert edited['schemaVersion'] == 54
    state = edited['sketchModel']
    original, edited_copy = state['sketches']
    assert original == source
    assert edited_copy['constraintAngle'] == copy['constraintAngle']
    assert next(row for row in edited_copy['constraints'] if row['id'] == 'width')['value'] == 5
    assert state['extrusions'] == [feature]

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(2, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    reopened = save_document(page, tmp_path, 'oblique-reopened.json')
    assert reopened['schemaVersion'] == 54
    assert reopened['sketchModel'] == state
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)
