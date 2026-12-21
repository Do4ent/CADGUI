"""Linked draft creation, validation, persistence, and history rebuild."""

import math

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_named_extrusion_caps import resolved_face
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect


def test_named_extrusion_side_draft_lifecycle(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page, width=20, height=12)
    extrude(page, depth=8)
    before = save_document(page, tmp_path, 'box.json')
    extrusion, = before['sketchModel']['extrusions']
    source_id = extrusion['bodyId']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    extrusion_row = history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]')
    extrusion_row.click()
    caps = page.get_by_role('region', name='Грани выдавливания', exact=True)
    caps.get_by_role('combobox', name='Боковая грань', exact=True).select_option(label='p2 → p3')
    resolved_face(caps.get_by_role('status'), f'{extrusion["id"]}/side/p2/p3')

    launch = caps.get_by_role('button', name='Уклон', exact=True)
    dialog = page.get_by_role('dialog', name='Уклон', exact=True)
    angle = dialog.get_by_label('Угол, °', exact=True)
    neutral_role = dialog.get_by_label('Нейтральная грань', exact=True)
    check = dialog.get_by_role('button', name='Проверить', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    launch.click()
    expect(angle).to_have_value('5')
    expect(neutral_role).to_have_value('start-cap')
    expect(confirm).to_be_disabled()
    angle.fill('0')
    expect(check).to_be_disabled()
    angle.fill('90')
    expect(check).to_be_disabled()
    expect(confirm).to_be_disabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    cancelled = save_document(page, tmp_path, 'cancelled.json')
    assert cancelled['exactModel'] == before['exactModel']
    assert cancelled['sketchModel'] == before['sketchModel']

    launch.click()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)

    filename = 'draft.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['schemaVersion'] == 39
    draft, = saved['sketchModel']['draftFeatures']
    assert draft['id']
    bodies = {body['id']: body for body in saved['exactModel']['bodies']}
    result_id, = bodies.keys() - {source_id}
    assert draft == {
        'id': draft['id'],
        'bodyId': result_id,
        'sourceBodyId': source_id,
        'sketchId': sketch_id,
        'startId': 'p2',
        'endId': 'p3',
        'neutralRole': 'start-cap',
        'angle': 5,
    }
    assert bodies[source_id]['visible'] is False
    assert bodies[result_id]['visible'] is True
    # The draft removes a triangular wedge along the 12 mm side.
    wedge_volume = 12 * 8**2 * math.tan(math.radians(5)) / 2
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - wedge_volume)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - wedge_volume)

    draft_row = history.locator(f'[data-history-id="draft:{draft["id"]}"]')
    draft_row.click()
    page.get_by_role('button', name='Изменить уклон', exact=True).click()
    expect(angle).to_have_value('5')
    expect(neutral_role).to_have_value('start-cap')
    neutral_role.select_option('end-cap')
    angle.fill('-5')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)
    edited = save_document(page, tmp_path, 'edited-draft.json')
    assert edited['sketchModel']['draftFeatures'] == [
        {**draft, 'neutralRole': 'end-cap', 'angle': -5},
    ]
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 + wedge_volume)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'undo-draft-edit.json')
    assert undone['sketchModel'] == saved['sketchModel']
    assert undone['exactModel'] == saved['exactModel']

    edit_width(page, sketch_id, 24)
    wider = save_document(page, tmp_path, 'wider-draft.json')
    assert wider['sketchModel']['draftFeatures'] == [draft]
    assert inspect(page, result_id)['volume'] == pytest.approx(24 * 12 * 8 - wedge_volume)

    draft_row.click()
    page.get_by_role('button', name='Удалить уклон', exact=True).click()
    expect(draft_row).to_have_count(0)
    removed = save_document(page, tmp_path, 'removed-draft.json')
    assert not removed['sketchModel'].get('draftFeatures')
    source, = removed['exactModel']['bodies']
    assert source['id'] == source_id
    assert source['visible'] is True
    assert inspect(page, source_id)['volume'] == pytest.approx(24 * 12 * 8)
