"""Chamfer a directly named extrusion edge and rebuild its linked result."""

import re

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect


def test_named_extrusion_edge_chamfer_survives_reopen_and_rebuild(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page, width=20, height=12)
    extrude(page, depth=8)
    before = save_document(page, tmp_path, 'box.json')
    extrusion, = before['sketchModel']['extrusions']
    source_id = extrusion['bodyId']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()

    edges = page.get_by_role('region', name='Рёбра выдавливания', exact=True)
    edges.get_by_role('button', name='Проверить рёбра', exact=True).click()
    selector = edges.get_by_role('combobox', name='Ребро выдавливания', exact=True)
    options = selector.locator('option')
    expect(options).to_have_count(13, timeout=120000)
    edge = options.filter(has_text=re.compile(r'(?=.*Конечная грань)(?=.*p2 → p3)'))
    expect(edge).to_have_count(1)
    selector.select_option(value=edge.get_attribute('value'))
    edges.get_by_role('button', name='Фаска ребра', exact=True).click()

    dialog = page.get_by_role('dialog', name='Фаска ребра', exact=True)
    size = dialog.get_by_label('Размер фаски, мм', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    size.fill('1')
    expect(confirm).to_be_disabled()
    dialog.get_by_role('button', name='Проверить', exact=True).click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)

    filename = 'chamfered-box.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['schemaVersion'] == 35
    modifier, = saved['sketchModel']['edgeModifiers']
    assert modifier['id']
    assert modifier['edgeKey']
    assert modifier['kind'] == 'chamfer'
    assert modifier['sourceBodyId'] == source_id
    assert modifier['size'] == 1
    result_id = modifier['bodyId']
    bodies = {body['id']: body for body in saved['exactModel']['bodies']}
    assert bodies.keys() == {source_id, result_id}
    assert bodies[source_id]['visible'] is False
    assert bodies[result_id]['visible'] is True
    # The chamfer removes a 1 mm² / 2 triangular section along the 12 mm edge.
    removed_volume = 12 / 2
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - removed_volume)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - removed_volume)

    edit_width(page, sketch_id, 24)
    wider = save_document(page, tmp_path, 'wider-box.json')
    assert wider['sketchModel']['edgeModifiers'] == [modifier]
    assert inspect(page, result_id)['volume'] == pytest.approx(24 * 12 * 8 - removed_volume)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'undo-width.json')
    assert undone['sketchModel'] == saved['sketchModel']
    assert undone['exactModel'] == saved['exactModel']
