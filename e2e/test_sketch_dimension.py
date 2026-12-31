"""Edit a driving sketch dimension through the contextual Ribbon and rebuild its solid."""

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, model, select_sketch
from test_sketch_mirror import document_content
from test_workspace_ribbon import context_ribbon, ribbon_action


def test_sketch_dimension_rebuilds_an_extrusion_and_persists_atomically(page, tmp_path):
    prepare(page)
    page.keyboard.press('Alt+3')
    dimension = ribbon_action(context_ribbon(page, 'Эскиз'), 'dimension')
    expect(dimension).to_be_disabled()
    sketch_id = create_sketch(page, width=2, height=3)
    extrude(page, depth=4)
    before = save_document(page, tmp_path, 'before-dimension.json')
    feature, = model(before)['extrusions']
    assert feature['sketchId'] == sketch_id
    body_id = feature['bodyId']
    assert inspect(page, body_id)['volume'] == pytest.approx(24, rel=1e-9)

    select_sketch(page, sketch_id)
    expect(dimension).to_be_enabled()
    dimension.click()
    dialog = page.get_by_role('dialog', name='Размер эскиза', exact=True)
    selector = dialog.get_by_label('Размер', exact=True)
    value = dialog.get_by_label('Значение', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    unit = dialog.locator('.bc-parameter-unit')
    preview = dialog.locator('[data-sketch-dimension-preview]')
    source_path = preview.locator('[data-sketch-dimension-source-path]')
    edited_path = preview.locator('[data-sketch-dimension-edited-path]')

    selector.select_option('height')
    expect(value).to_have_value('3')
    selector.select_option('width')
    expect(value).to_have_value('2')
    expect(unit).to_be_visible()
    expect(unit).to_have_text('мм')
    expect(confirm).to_be_disabled()
    for invalid in ('', '0', '-1', 'abc', '1e309'):
        value.fill(invalid)
        expect(confirm).to_be_disabled()
        expect(value).to_have_attribute('aria-invalid', 'true')
    value.fill('2')
    expect(confirm).to_be_disabled()
    expect(edited_path).to_have_count(0)

    value.fill('4')
    expect(confirm).to_be_enabled()
    expect(preview).to_be_visible()
    expect(source_path).to_be_visible()
    expect(edited_path).to_be_visible()
    original_geometry = source_path.get_attribute('d')
    first_draft = edited_path.get_attribute('d')
    assert first_draft != original_geometry
    value.fill('5,5')
    expect(confirm).to_be_enabled()
    expect(source_path).to_have_attribute('d', original_geometry)
    expect(edited_path).not_to_have_attribute('d', first_draft)
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    assert save_document(page, tmp_path, 'cancelled-dimension.json') == before

    dimension.click()
    selector.select_option('width')
    expect(value).to_have_value('2')
    value.fill('5,5')
    confirm.click()
    expect(dialog).to_be_hidden(timeout=120000)
    filename = 'edited-dimension.json'
    after = save_document(page, tmp_path, filename)
    sketch, = model(after)['sketches']
    assert sketch['id'] == sketch_id
    dimensions = {row['id']: row['value'] for row in sketch['constraints'] if row['id'] in ('width', 'height')}
    assert dimensions == {'width': 5.5, 'height': 3}
    assert model(after)['extrusions'] == [feature]
    assert before['exactModel']['bodies'][0]['brep'] != after['exactModel']['bodies'][0]['brep']
    assert inspect(page, body_id)['volume'] == pytest.approx(66, rel=1e-9)

    page.keyboard.press('Control+z')
    assert document_content(save_document(page, tmp_path, 'dimension-undone.json')) == document_content(before)
    assert inspect(page, body_id)['volume'] == pytest.approx(24, rel=1e-9)
    page.keyboard.press('Control+y')
    assert document_content(save_document(page, tmp_path, 'dimension-redone.json')) == document_content(after)
    assert inspect(page, body_id)['volume'] == pytest.approx(66, rel=1e-9)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(2, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert model(save_document(page, tmp_path, 'dimension-reopened.json')) == model(after)
    assert inspect(page, body_id)['volume'] == pytest.approx(66, rel=1e-9)
