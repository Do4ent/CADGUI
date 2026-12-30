"""Planar tube route editing and native-document round trip with real OCCT."""
import json
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import inspect_first, panel, prepare, rows, stats
from test_regression import browser, page
from test_tube import apply_tube


def route_dialog(page, edit=False):
    title = ('Редактировать' if edit else 'Создать') + ' маршрут трубы'
    panel(page).get_by_role('button', name=title, exact=True).click()
    dialog = page.get_by_role('dialog', name=title, exact=True)
    expect(dialog).to_be_visible()
    return dialog


def bend(dialog, number):
    return dialog.get_by_role('group', name=f'Гиб {number}', exact=True)


def tube_bodies(document):
    return document['exactModel']['bodies']


def assert_route_metrics(page, length):
    result = stats(page)
    cut_length = panel(page).locator('[data-tube-length]')
    expect(cut_length).to_be_visible()
    assert float(cut_length.get_attribute('data-tube-length')) == pytest.approx(length)
    assert result['volume'] == pytest.approx(math.pi * 36 * length, rel=1e-6)


def assert_clearance_dimension(preview, diameter, direction):
    line = preview.locator('line[data-testid="tube-clearance-line"]')
    label = preview.locator('text[data-testid="tube-clearance-label"]')
    # A vertical SVG line can have a zero-width bounding box even with a visible stroke.
    expect(preview).to_be_visible()
    expect(line).to_have_count(1)
    expect(line).to_have_css('visibility', 'visible')
    assert line.evaluate('line => getComputedStyle(line).stroke') != 'none'
    expect(label).to_be_visible()
    expect(label).to_have_text(f'{80 - diameter} мм')

    x1, y1, x2, y2 = (float(line.get_attribute(name)) for name in ('x1', 'y1', 'x2', 'y2'))
    half_diameter = diameter / 2
    expected_y = sorted((-direction * half_diameter, -direction * (80 - half_diameter)))
    assert sorted((y1, y2)) == pytest.approx(expected_y)
    assert x1 == pytest.approx(x2)
    # Either endpoint order and any position along the overlapping runs are valid.
    assert 20 - 1e-6 <= x1 <= 60 + 1e-6


def test_tube_route_create_edit_undo_redo_reopen(page, tmp_path):
    prepare(page)
    dialog = route_dialog(page)
    expect(bend(dialog, 1).get_by_role('button', name='Удалить гиб')).to_be_disabled()
    add = dialog.get_by_role('button', name='Добавить гиб', exact=True)
    add.click()
    add.click()
    bend(dialog, 2).get_by_role('button', name='Удалить гиб').click()
    expect(bend(dialog, 3)).to_have_count(0)
    angle = bend(dialog, 2).get_by_label('Угол гиба', exact=True)
    angle.fill('0')
    expect(dialog.get_by_role('button', name='Создать', exact=True)).to_be_disabled()
    expect(angle).to_have_attribute('aria-invalid', 'true')
    angle.fill('-60')
    apply_tube(dialog)
    expect(rows(page)).to_have_count(1)
    original, = tube_bodies(save_document(page, tmp_path, 'route-original.json'))
    assert original['tubeRoute'] == {
        'diameter': 20, 'wall': 2, 'inlet': 60,
        'bends': [
            {'radius': 40, 'angle': 90, 'straight': 40},
            {'radius': 40, 'angle': -60, 'straight': 40},
        ],
    }
    assert_route_metrics(page, 140 + 40 * math.radians(150))

    dialog = route_dialog(page, edit=True)
    bend(dialog, 2).get_by_label('Угол гиба', exact=True).fill('-45')
    bend(dialog, 2).get_by_label('Длина прямого участка', exact=True).fill('35,5')
    apply_tube(dialog, edit=True)
    edited = save_document(page, tmp_path, 'route-edited.json')
    body, = tube_bodies(edited)
    assert body['id'] == original['id'] and body['brep'] != original['brep']
    assert body['tubeRoute']['bends'][1] == {'radius': 40, 'angle': -45, 'straight': 35.5}
    edited_length = 135.5 + 40 * math.radians(135)
    assert_route_metrics(page, edited_length)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert tube_bodies(save_document(page, tmp_path, 'route-undo.json')) == [original]
    page.keyboard.press('Control+y')
    assert tube_bodies(save_document(page, tmp_path, 'route-redo.json')) == [body]

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'route.json', 'mimeType': 'application/json', 'buffer': json.dumps(edited).encode(),
    })
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    assert inspect_first(page)['volume'] == pytest.approx(math.pi * 36 * edited_length, rel=1e-6)
    dialog = route_dialog(page, edit=True)
    expect(bend(dialog, 1).get_by_label('Угол гиба', exact=True)).to_have_value('90')
    expect(bend(dialog, 2).get_by_label('Угол гиба', exact=True)).to_have_value('-45')
    expect(bend(dialog, 2).get_by_label('Длина прямого участка', exact=True)).to_have_value('35.5')
    dialog.get_by_role('button', name='Отмена', exact=True).click()


def test_tube_route_insert_and_reorder_bends(page):
    prepare(page)
    dialog = route_dialog(page)
    labels = ('Радиус гиба', 'Угол гиба', 'Длина прямого участка')
    original = ('45', '-60', '35,5')
    for label, value in zip(labels, original):
        bend(dialog, 1).get_by_label(label, exact=True).fill(value)

    def assert_bend_values(number, values):
        for label, value in zip(labels, values):
            expect(bend(dialog, number).get_by_label(label, exact=True)).to_have_value(value)

    bend(dialog, 1).get_by_role('button', name='Вставить гиб', exact=True).click()
    inserted_fields = [bend(dialog, 1).get_by_label(label, exact=True) for label in labels]
    inserted = tuple(field.input_value() for field in inserted_fields)
    assert inserted != original
    assert_bend_values(2, original)
    expect(bend(dialog, 3)).to_have_count(0)

    up = 'Переместить гиб вверх'
    down = 'Переместить гиб вниз'
    expect(bend(dialog, 1).get_by_role('button', name=up, exact=True)).to_be_disabled()
    expect(bend(dialog, 2).get_by_role('button', name=down, exact=True)).to_be_disabled()
    bend(dialog, 2).get_by_role('button', name=up, exact=True).click()
    assert_bend_values(1, original)
    assert_bend_values(2, inserted)
    bend(dialog, 1).get_by_role('button', name=down, exact=True).click()
    assert_bend_values(1, inserted)
    assert_bend_values(2, original)


def test_tube_route_preview_rejects_self_intersection_and_recovers(page):
    prepare(page)
    dialog = route_dialog(page)
    preview = dialog.get_by_role('img', name='Предпросмотр маршрута трубы', exact=True)
    confirm = dialog.get_by_role('button', name='Создать', exact=True)
    conflict_warning = dialog.get_by_role('alert').filter(has_text='Самопересечение')
    highlighted = preview.locator('[data-conflict="true"]')
    inlet = dialog.get_by_label('Длина входного участка', exact=True)
    angle = bend(dialog, 1).get_by_label('Угол гиба', exact=True)
    add = dialog.get_by_role('button', name='Добавить гиб', exact=True)

    expect(preview).to_be_visible()
    aspect_ratio = """svg => {
        const bounds = svg.getBBox();
        const view = svg.viewBox.baseVal;
        if (view.width <= 0 || view.height <= 0 ||
            bounds.x < view.x || bounds.y < view.y ||
            bounds.x + bounds.width > view.x + view.width ||
            bounds.y + bounds.height > view.y + view.height) return 0;
        return bounds.width / bounds.height;
    }"""
    initial_ratio = preview.evaluate(aspect_ratio)
    assert initial_ratio > 0
    inlet.fill('600')
    assert preview.evaluate(aspect_ratio) > initial_ratio
    inlet.fill('60')

    angle.fill('0')
    expect(preview).to_have_count(0)
    expect(dialog.get_by_test_id('tube-clearance-line')).to_have_count(0)
    expect(dialog.get_by_test_id('tube-clearance-label')).to_have_count(0)
    expect(confirm).to_be_disabled()
    angle.fill('90')
    expect(preview).to_be_visible()
    expect(confirm).to_be_enabled()

    # Four left turns bring the end of the route back to the inlet.
    for number in range(2, 5):
        add.click()
        bend(dialog, number).get_by_label('Угол гиба', exact=True).fill('90')
    expect(preview).to_be_visible()
    expect(conflict_warning).to_be_visible()
    expect(conflict_warning).to_contain_text('4')
    expect(highlighted).to_have_count(2)
    expect(dialog.get_by_test_id('tube-clearance')).to_have_text('0 мм')
    expect(dialog.get_by_test_id('tube-clearance-line')).to_have_count(0)
    expect(dialog.get_by_test_id('tube-clearance-label')).to_have_count(0)
    expect(confirm).to_be_disabled()
    expect(rows(page)).to_have_count(0)

    for number in (4, 3, 2):
        bend(dialog, number).get_by_role('button', name='Удалить гиб').click()
    expect(preview).to_be_visible()
    expect(conflict_warning).to_have_count(0)
    expect(highlighted).to_have_count(0)
    expect(confirm).to_be_enabled()
    apply_tube(dialog)
    expect(rows(page)).to_have_count(1)
    assert_route_metrics(page, 100 + 20 * math.pi)


def test_tube_route_minimum_clearance_create_reopen_and_clear(page, tmp_path):
    prepare(page)
    dialog = route_dialog(page)
    angle = bend(dialog, 1).get_by_label('Угол гиба', exact=True)
    diameter = dialog.get_by_label('Наружный диаметр', exact=True)
    minimum = dialog.get_by_label('Минимальный зазор', exact=True)
    actual = dialog.get_by_test_id('tube-clearance')
    preview = dialog.get_by_role('img', name='Предпросмотр маршрута трубы', exact=True)
    warning = dialog.get_by_text('Недостаточный зазор', exact=False)
    confirm = dialog.get_by_role('button', name='Создать', exact=True)

    # The parallel legs are 80 mm apart on center with a 20 mm outside diameter.
    angle.fill('180')
    expect(actual).to_contain_text('60')
    expect(actual).to_contain_text('мм')
    assert_clearance_dimension(preview, diameter=20, direction=1)
    selected_paths = preview.locator('path[data-selected="true"]')
    expect(selected_paths).to_have_count(0)
    preview.get_by_test_id('tube-clearance-label').click()
    expect(selected_paths).to_have_count(2)
    go_to_bend = dialog.get_by_role('button', name='Перейти к гибу 1', exact=True)
    go_to_inlet = dialog.get_by_role('button', name='Перейти к входному участку', exact=True)
    expect(go_to_bend).to_be_visible()
    expect(go_to_inlet).to_be_visible()
    go_to_bend.click()
    expect(bend(dialog, 1).get_by_label('Длина прямого участка', exact=True)).to_be_focused()
    go_to_inlet.click()
    expect(dialog.get_by_label('Длина входного участка', exact=True)).to_be_focused()
    angle.fill('-180')
    expect(selected_paths).to_have_count(0)
    assert_clearance_dimension(preview, diameter=20, direction=-1)
    diameter.fill('30')
    expect(actual).to_have_text('50 мм')
    assert_clearance_dimension(preview, diameter=30, direction=-1)

    diameter.fill('20')
    angle.fill('180')
    minimum.fill('60,1')
    expect(warning).to_be_visible()
    assert_clearance_dimension(preview, diameter=20, direction=1)
    expect(confirm).to_be_disabled()
    expect(rows(page)).to_have_count(0)

    minimum.fill('60')
    expect(warning).to_have_count(0)
    expect(confirm).to_be_enabled()
    assert_clearance_dimension(preview, diameter=20, direction=1)
    apply_tube(dialog)
    expect(rows(page)).to_have_count(1)
    saved = save_document(page, tmp_path, 'route-with-minimum-clearance.json')
    body, = tube_bodies(saved)
    assert saved['schemaVersion'] == 49
    assert body['tubeRoute']['minClearance'] == 60

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'route-with-minimum-clearance.json', 'mimeType': 'application/json',
        'buffer': json.dumps(saved).encode(),
    })
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    inspect_first(page)
    dialog = route_dialog(page, edit=True)
    minimum = dialog.get_by_label('Минимальный зазор', exact=True)
    expect(minimum).to_have_value('60')
    minimum.fill('0')
    apply_tube(dialog, edit=True)

    reset = save_document(page, tmp_path, 'route-without-minimum-clearance.json')
    assert reset['schemaVersion'] == 48
    cleared, = tube_bodies(reset)
    assert cleared['brep'] == body['brep']
    assert cleared['id'] == body['id']
    assert cleared['tubeRoute'] == {
        key: value for key, value in body['tubeRoute'].items() if key != 'minClearance'
    }
