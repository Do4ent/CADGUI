"""Linked shell creation, validation, persistence, and history rebuild."""

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_named_extrusion_caps import resolved_face
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect, panel, select_sketch


def test_named_extrusion_cap_shell_lifecycle(page, tmp_path):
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
    caps.get_by_role('button', name='Конечная грань', exact=True).click()
    resolved_face(caps.get_by_role('status'), f'{extrusion["id"]}/end-cap')

    launch = caps.get_by_role('button', name='Оболочка', exact=True)
    dialog = page.get_by_role('dialog', name='Оболочка', exact=True)
    thickness = dialog.get_by_label('Толщина, мм', exact=True)
    direction = dialog.get_by_label('Направление', exact=True)
    check = dialog.get_by_role('button', name='Проверить', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)

    launch.click()
    expect(thickness).to_have_value('1')
    expect(direction).to_have_value('inward')
    expect(confirm).to_be_disabled()
    thickness.fill('0')
    expect(check).to_be_disabled()
    thickness.fill('8')
    check.click()
    expect(dialog.get_by_role('alert')).to_contain_text('меньше глубины')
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

    filename = 'shell.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['schemaVersion'] == 44
    shell, = saved['sketchModel']['shellFeatures']
    assert shell['id']
    bodies = {body['id']: body for body in saved['exactModel']['bodies']}
    result_id, = bodies.keys() - {source_id}
    assert shell == {
        'id': shell['id'],
        'bodyId': result_id,
        'sourceBodyId': source_id,
        'role': 'end-cap',
        'thickness': 1,
        'direction': 'inward',
    }
    assert bodies[source_id]['visible'] is False
    assert bodies[result_id]['visible'] is True
    assert inspect(page, result_id)['volume'] == pytest.approx(660)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect(page, result_id)['volume'] == pytest.approx(660)

    # The visible shell is terminal. A new cut must default to the hidden extrusion.
    select_sketch(page, sketch_id)
    panel(page).get_by_role('button', name='Вырезать по эскизу', exact=True).click()
    cut = page.get_by_role('dialog', name='Вырезание по эскизу', exact=True)
    expect(cut.get_by_label('Исходное тело', exact=True)).to_have_value(source_id)
    expect(cut.get_by_label('Опора вырезания', exact=True)).to_be_visible()
    cut.get_by_role('button', name='Отмена', exact=True).click()

    shell_row = history.locator(f'[data-history-id="shell:{shell["id"]}"]')
    shell_row.click()
    page.get_by_role('button', name='Изменить оболочку', exact=True).click()
    expect(thickness).to_have_value('1')
    expect(direction).to_have_value('inward')
    thickness.fill('0,5')
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    thickness.fill('1')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    direction.select_option('outward')
    expect(confirm).to_be_disabled()
    check.click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)
    outward = save_document(page, tmp_path, 'outward-shell.json')
    assert outward['sketchModel']['shellFeatures'] == [{**shell, 'direction': 'outward'}]
    assert inspect(page, result_id)['volume'] == pytest.approx(852)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'undo-shell-edit.json')
    assert undone['sketchModel'] == saved['sketchModel']
    assert undone['exactModel'] == saved['exactModel']

    edit_width(page, sketch_id, 24)
    wider = save_document(page, tmp_path, 'wider-shell.json')
    assert wider['sketchModel']['shellFeatures'] == [shell]
    assert inspect(page, result_id)['volume'] == pytest.approx(24 * 12 * 8 - 22 * 10 * 7)

    shell_row.click()
    page.get_by_role('button', name='Удалить оболочку', exact=True).click()
    expect(shell_row).to_have_count(0)
    removed = save_document(page, tmp_path, 'removed-shell.json')
    assert not removed['sketchModel'].get('shellFeatures')
    source, = removed['exactModel']['bodies']
    assert source['id'] == source_id
    assert source['visible'] is True
    assert inspect(page, source_id)['volume'] == pytest.approx(24 * 12 * 8)
