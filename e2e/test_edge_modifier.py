"""Exact fillet and chamfer from a named rectangular pocket opening edge."""

import math
import re

import pytest
from playwright.sync_api import expect

from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect, start_sketch


def create_pocket(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'plate.json')
    extrusion, = base['sketchModel']['extrusions']

    profile = start_sketch(page, width=2, height=2)
    profile.get_by_label('Начало X', exact=True).fill('3')
    profile.get_by_label('Начало Y', exact=True).fill('3')
    profile.get_by_role('button', name='ОК', exact=True).click()
    expect(profile).not_to_be_visible(timeout=120000)

    editor = cut_dialog(page, extrusion['bodyId'], depth=2)
    editor.get_by_label('Опора вырезания', exact=True).select_option('end-cap')
    editor.get_by_role('button', name='ОК', exact=True).click()
    expect(editor).not_to_be_visible(timeout=120000)
    return save_document(page, tmp_path, 'pocket.json')


def select_opening_edge(page, cut_id):
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="cut:{cut_id}"]').click()
    trace = page.get_by_role('region', name='Цепочка связей', exact=True)
    trace.get_by_role('button', name='Проверить цепочку', exact=True).click()
    source = trace.get_by_role('combobox', name='Исходный элемент вырезания', exact=True)
    expect(source).to_be_enabled(timeout=120000)
    edge = source.locator('option[value^="edge:"]').filter(
        has_text='Конечная грань',
    ).filter(has_text=re.compile(r'(?=.*Стенка вырезания)(?=.*p2 → p3)'))
    expect(edge).to_have_count(1)
    source.select_option(value=edge.get_attribute('value'))
    expect(trace.get_by_role('status')).to_contain_text(re.compile(r'Рёбра результата: №\d+\.'))
    return trace


@pytest.mark.parametrize(
    'kind,title,edit_label,parameter,removed_area_factor',
    [
        pytest.param(
            'fillet', 'Скругление ребра', 'Изменить скругление', 'Радиус, мм',
            1 - math.pi / 4, id='fillet',
        ),
        pytest.param(
            'chamfer', 'Фаска ребра', 'Изменить фаску', 'Размер фаски, мм',
            0.5, id='chamfer',
        ),
    ],
)
def test_named_pocket_edge_modifier_checks_size_and_survives_reopen(
    page, tmp_path, kind, title, edit_label, parameter, removed_area_factor,
):
    before = create_pocket(page, tmp_path)
    cut, = before['sketchModel']['cuts']
    source_body_id = cut['bodyId']
    source_volume = 10 * 10 * 4 - 2 * 2 * 2
    assert inspect(page, source_body_id)['volume'] == pytest.approx(source_volume, abs=1e-6)

    trace = select_opening_edge(page, cut['id'])
    launch = trace.get_by_role('button', name=title, exact=True)
    dialog = page.get_by_role('dialog', name=title, exact=True)
    size = dialog.get_by_label(parameter, exact=True)
    check = dialog.get_by_role('button', name='Проверить', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    launch.click()
    expect(size).to_have_value('0.25')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    size.fill('0.5')
    expect(confirm).to_be_disabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert save_document(page, tmp_path, 'cancelled.json') == before

    launch.click()
    size.fill('0.5')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)

    filename = 'modified.json'
    modified = save_document(page, tmp_path, filename)
    original_bodies = {body['id']: body for body in before['exactModel']['bodies']}
    result_bodies = {body['id']: body for body in modified['exactModel']['bodies']}
    result_id, = result_bodies.keys() - original_bodies.keys()
    assert modified['schemaVersion'] == 33
    assert {
        key: value for key, value in modified['sketchModel'].items() if key != 'edgeModifiers'
    } == before['sketchModel']
    modifier, = modified['sketchModel']['edgeModifiers']
    assert modifier['id']
    assert modifier['edgeKey']
    assert modifier['kind'] == kind
    assert modifier['sourceBodyId'] == source_body_id
    assert modifier['bodyId'] == result_id
    assert modifier['size'] == 0.5
    assert result_bodies[source_body_id] == {**original_bodies[source_body_id], 'visible': False}
    assert result_bodies[result_id]['visible'] is True
    assert result_bodies[result_id]['brep'] != original_bodies[source_body_id]['brep']
    assert {
        body_id: result_bodies[body_id]
        for body_id in original_bodies if body_id != source_body_id
    } == {body_id: body for body_id, body in original_bodies.items() if body_id != source_body_id}
    # The modified section is constant along the 2 mm opening edge.
    expected_volume = source_volume - 2 * 0.5**2 * removed_area_factor
    assert inspect(page, result_id)['volume'] == pytest.approx(expected_volume, abs=1e-6)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'undone.json')
    for key in ('exactModel', 'sketchModel', 'modelAnnotations', 'items'):
        assert undone[key] == before[key]

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect(page, result_id)['volume'] == pytest.approx(expected_volume, abs=1e-6)
    reopened = save_document(page, tmp_path, 'reopened.json')
    assert reopened['sketchModel'] == modified['sketchModel']
    assert reopened['exactModel'] == modified['exactModel']

    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="edge-modifier:{modifier["id"]}"]').click()
    page.get_by_role('button', name=edit_label, exact=True).click()
    expect(size).to_have_value('0.5')
    size.fill('0.75')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)

    resized = save_document(page, tmp_path, 'resized.json')
    assert resized['sketchModel'] == {
        **reopened['sketchModel'], 'edgeModifiers': [{**modifier, 'size': 0.75}],
    }
    resized_bodies = {body['id']: body for body in resized['exactModel']['bodies']}
    assert resized_bodies.keys() == result_bodies.keys()
    assert resized_bodies[result_id]['visible'] is True
    assert resized_bodies[result_id]['brep'] != result_bodies[result_id]['brep']
    resized_volume = source_volume - 2 * 0.75**2 * removed_area_factor
    assert inspect(page, result_id)['volume'] == pytest.approx(resized_volume, abs=1e-6)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undo_resize = save_document(page, tmp_path, 'undo-resize.json')
    assert undo_resize['sketchModel'] == reopened['sketchModel']
    assert undo_resize['exactModel'] == reopened['exactModel']

    edit_width(page, cut['sketchId'], 3)
    wider = save_document(page, tmp_path, 'wider-pocket.json')
    assert wider['sketchModel']['edgeModifiers'] == [modifier]
    wider_bodies = {body['id']: body for body in wider['exactModel']['bodies']}
    assert wider_bodies.keys() == result_bodies.keys()
    # Moving wall p2 → p3 keeps the opening edge 2 mm long.
    wider_volume = 10 * 10 * 4 - 3 * 2 * 2 - 2 * 0.5**2 * removed_area_factor
    assert inspect(page, result_id)['volume'] == pytest.approx(wider_volume, abs=1e-6)

    row = history.locator(f'[data-history-id="edge-modifier:{modifier["id"]}"]')
    row.click()
    page.get_by_role('button', name='Удалить обработку ребра', exact=True).click()
    expect(row).to_have_count(0)
    removed = save_document(page, tmp_path, 'removed.json')
    assert not removed['sketchModel'].get('edgeModifiers')
    remaining = {body['id']: body for body in removed['exactModel']['bodies']}
    assert remaining.keys() == original_bodies.keys()
    assert remaining[source_body_id] == {**wider_bodies[source_body_id], 'visible': True}
