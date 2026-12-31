"""Opt-in sketch mirror links through the ribbon and native document lifecycle."""

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect, panel, select_sketch, sketch_rows
from test_workspace_ribbon import context_ribbon, ribbon_action


def test_linked_mirror_rebuilds_and_can_be_detached(page, tmp_path):
    page.keyboard.press('Alt+3')
    ribbon = context_ribbon(page, 'Эскиз')
    source_id = create_sketch(page)
    select_sketch(page, source_id)
    ribbon_action(ribbon, 'mirror').click()
    dialog = page.get_by_role('dialog', name='Зеркало эскиза', exact=True)
    linked = dialog.get_by_role('checkbox', name='Связать с исходным эскизом', exact=True)
    expect(linked).not_to_be_checked()
    linked.check()
    dialog.get_by_label('Имя копии', exact=True).fill('Связанный профиль')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).to_be_hidden(timeout=120000)
    expect(sketch_rows(page)).to_have_count(2)

    created = save_document(page, tmp_path, 'linked-mirror-created.json')
    assert created['schemaVersion'] == 55
    source, copy = created['sketchModel']['sketches']
    assert source['id'] == source_id
    assert copy['name'] == 'Связанный профиль'
    assert copy['mirrorLink']['sourceId'] == source_id
    copy_id = copy['id']

    select_sketch(page, copy_id)
    edit = panel(page).get_by_role('button', name='Редактировать эскиз', exact=True)
    expect(edit).to_be_disabled()
    expect(ribbon_action(ribbon, 'dimension')).to_be_disabled()
    extrude(page, depth=4)
    baseline = save_document(page, tmp_path, 'linked-mirror-extrusion.json')['sketchModel']
    feature, = baseline['extrusions']
    assert feature['sketchId'] == copy_id
    body_id = feature['bodyId']
    assert inspect(page, body_id)['volume'] == pytest.approx(24, rel=1e-9)

    edit_width(page, source_id, 4)
    filename = 'linked-mirror-edited.json'
    edited = save_document(page, tmp_path, filename)['sketchModel']
    assert edited['extrusions'] == [feature]
    assert edited['sketches'][1]['mirrorLink'] == copy['mirrorLink']
    assert inspect(page, body_id)['volume'] == pytest.approx(48, rel=1e-9)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert save_document(page, tmp_path, 'linked-mirror-undone.json')['sketchModel'] == baseline
    assert inspect(page, body_id)['volume'] == pytest.approx(24, rel=1e-9)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert save_document(page, tmp_path, 'linked-mirror-redone.json')['sketchModel'] == edited
    assert inspect(page, body_id)['volume'] == pytest.approx(48, rel=1e-9)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(2, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    reopened = save_document(page, tmp_path, 'linked-mirror-reopened.json')
    assert reopened['schemaVersion'] == 55
    assert reopened['sketchModel'] == edited
    assert inspect(page, body_id)['volume'] == pytest.approx(48, rel=1e-9)

    edit_width(page, source_id, 5)
    before_delete = save_document(page, tmp_path, 'linked-mirror-before-delete.json')['sketchModel']
    _, updated_copy = before_delete['sketches']
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)

    select_sketch(page, source_id)
    panel(page).get_by_role('button', name='Удалить эскиз и тела', exact=True).click()
    expect(sketch_rows(page)).to_have_count(1, timeout=120000)
    frozen = save_document(page, tmp_path, 'linked-mirror-source-deleted.json')['sketchModel']
    independent_copy = {key: value for key, value in updated_copy.items() if key != 'mirrorLink'}
    assert frozen['sketches'] == [independent_copy]
    assert frozen['extrusions'] == [feature]
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(sketch_rows(page)).to_have_count(2)
    assert save_document(page, tmp_path, 'linked-mirror-delete-undone.json')['sketchModel'] == before_delete

    select_sketch(page, copy_id)
    expect(edit).to_be_disabled()
    panel(page).get_by_role('button', name='Разорвать связь', exact=True).click()
    expect(edit).to_be_enabled(timeout=120000)
    expect(ribbon_action(ribbon, 'dimension')).to_be_enabled()
    detached = save_document(page, tmp_path, 'linked-mirror-detached.json')['sketchModel']
    assert detached['sketches'] == [before_delete['sketches'][0], independent_copy]
    assert detached['extrusions'] == [feature]
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)

    edit_width(page, source_id, 6)
    assert inspect(page, body_id)['volume'] == pytest.approx(60, rel=1e-9)
    edit_width(page, copy_id, 7)
    assert inspect(page, body_id)['volume'] == pytest.approx(84, rel=1e-9)
