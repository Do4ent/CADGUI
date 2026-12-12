"""Place and persist a numbered balloon linked to an assembly BOM snapshot."""

import json

import pytest
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_bom import bom_cells
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_bom_balloon_placement_reopen_and_table_deletion_undo(page, tmp_path):
    prepare(page)
    workspace(page)
    command = page.get_by_role('button', name='Позиция спецификации', exact=True)
    expect(command).to_be_disabled()

    prepare(page)
    create_box(page)
    document = save_document(page, tmp_path, 'bom-balloon-source.json')
    source = document['exactModel']['bodies'][0]
    document['exactModel']['bodies'] = [
        {**source, 'id': 'balloon-shaft', 'name': 'Вал', 'visible': False},
        {**source, 'id': 'balloon-flange', 'name': 'Фланец', 'visible': False},
    ]
    document['assemblyInstances'] = [
        {'id': 'shaft-1', 'sourceBodyId': 'balloon-shaft', 'name': 'Вал',
         'position': [0, 0, 0], 'rotation': [0, 0, 0]},
        {'id': 'flange-1', 'sourceBodyId': 'balloon-flange', 'name': 'Фланец',
         'position': [10, 0, 0], 'rotation': [0, 0, 0]},
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    source_file = tmp_path / 'bom-balloon-assembly.json'
    source_file.write_text(json.dumps(document, ensure_ascii=False), encoding='utf-8')
    open_native(source_file)
    workspace(page)
    expect(command).to_be_disabled()

    page.get_by_role('button', name='Спецификация сборки', exact=True).click()
    table = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(table).to_have_count(1)
    expect(command).to_be_enabled()
    command.click()
    dialog = page.get_by_role('dialog', name='Позиция спецификации', exact=True)
    row_picker = dialog.get_by_label('Строка спецификации', exact=True)
    expect(row_picker.locator('option').filter(has_text='Фланец')).to_have_count(1)
    option_value = row_picker.locator('option').filter(has_text='Фланец').get_attribute('value')
    assert option_value
    row_picker.select_option(value=option_value)
    expect(row_picker).to_have_value(option_value)
    dialog.get_by_role('button', name='Выбрать на листе', exact=True).click()
    expect(dialog).not_to_be_visible()

    paper_point = [110, 95]
    client = sheet(page).evaluate(
        '(svg, [x,y]) => { const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]; }',
        paper_point,
    )
    page.mouse.click(*client)
    balloon = sheet(page).locator('[data-annotation-type="balloon"]')
    expect(balloon).to_have_count(1)
    expect(balloon).to_have_text('2')

    saved = save_document(page, tmp_path, 'bom-balloon-saved.json')
    assert saved['schemaVersion'] == 29
    drawing = saved['drawing']
    active_sheet = next(item for item in drawing['sheets'] if item['id'] == drawing['activeSheetId'])
    (snapshot,) = [entity for entity in active_sheet['entities'] if entity['kind'] == 'table']
    (position,) = [entity for entity in active_sheet['entities'] if entity.get('bomPosition')]
    assert bom_cells(snapshot)[0] == ['Поз.', 'Деталь', 'Количество', 'Размещение']
    assert bom_cells(snapshot)[2][:3] == ['2', 'Фланец', '1']
    assert position['bomPosition'] == {'tableId': snapshot['id'], 'sourceBodyId': 'balloon-flange'}
    assert position['leaders'][0]['points'][0] == pytest.approx(paper_point, abs=1)
    assert saved['assemblyInstances'] == document['assemblyInstances']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(balloon).to_have_count(0)
    expect(table).to_have_count(1)
    page.keyboard.press('Control+y')
    expect(balloon).to_have_text('2')

    open_native(tmp_path / 'bom-balloon-saved.json')
    workspace(page)
    expect(balloon).to_have_text('2')
    assert save_document(page, tmp_path, 'bom-balloon-reopened.json')['drawing'] == drawing

    marker_bounds = balloon.bounding_box()
    assert marker_bounds
    start_x = marker_bounds['x'] + marker_bounds['width'] / 2
    start_y = marker_bounds['y'] + marker_bounds['height'] / 2
    page.mouse.move(start_x, start_y)
    page.mouse.down()
    page.mouse.move(start_x + 26, start_y + 18, steps=8)
    page.mouse.up()
    moved = save_document(page, tmp_path, 'bom-balloon-moved.json')
    (moved_position,) = [
        entity for current_sheet in moved['drawing']['sheets'] for entity in current_sheet['entities']
        if entity['id'] == position['id']
    ]
    assert moved_position['x'] > position['x']
    assert moved_position['y'] > position['y']
    assert moved_position['bomPosition'] == position['bomPosition']
    expect(balloon).to_have_text('2')
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert save_document(page, tmp_path, 'bom-balloon-move-undo.json')['drawing'] == drawing

    table.press('Space')
    page.get_by_role('button', name='Удалить текст', exact=True).click()
    expect(table).to_have_count(0)
    expect(balloon).to_have_text('?')
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(table).to_have_count(1)
    expect(balloon).to_have_text('2')
