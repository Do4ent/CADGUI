"""Select all valid visible positions of one table without editing the drawing."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_select_all_positions_for_one_bom_skips_hidden_broken_and_other_tables(page, tmp_path):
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
        {**source, 'id': 'all', 'name': 'Фланец', 'visible': False},
    ]
    document['assemblyInstances'] = [
        {'id': 'shaft-1', 'sourceBodyId': 'balloon-shaft', 'name': 'Вал',
         'position': [0, 0, 0], 'rotation': [0, 0, 0]},
        {'id': 'flange-1', 'sourceBodyId': 'all', 'name': 'Фланец',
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

    toolbar = page.locator('.drawing-toolbar')
    insert_bom = toolbar.get_by_role('button', name='Спецификация сборки', exact=True)
    place_position = toolbar.get_by_role('button', name='Позиция спецификации', exact=True)
    select_positions = toolbar.get_by_role('button', name='Выбрать позиции строки спецификации', exact=True)
    expect(select_positions).to_be_disabled()
    insert_bom.click()
    insert_bom.click()
    tables = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(tables).to_have_count(2)
    first_table, second_table = tables.nth(0), tables.nth(1)

    def place(table, part_name, point):
        table.press('Space')
        place_position.click()
        dialog = page.get_by_role('dialog', name='Позиция спецификации', exact=True)
        picker = dialog.get_by_label('Строка спецификации', exact=True)
        option = picker.locator('option').filter(has_text=part_name)
        expect(option).to_have_count(1)
        picker.select_option(value=option.get_attribute('value'))
        dialog.get_by_role('button', name='Выбрать на листе', exact=True).click()
        expect(dialog).not_to_be_visible()
        client = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
            point,
        )
        page.mouse.click(*client)

    place(first_table, 'Вал', [110, 75])
    native = save_document(page, tmp_path, 'all-row-selection-original.json')
    drawing = native['drawing']
    (active,) = [item for item in drawing['sheets'] if item['id'] == drawing['activeSheetId']]
    (template,) = [entity for entity in active['entities'] if entity.get('bomPosition')]
    first_id = first_table.get_attribute('data-drawing-id')
    second_id = second_table.get_attribute('data-drawing-id')
    assert first_id != second_id
    assert template['bomPosition'] == {'tableId': first_id, 'sourceBodyId': 'balloon-shaft'}
    markers = [
        ('chosen-shaft', first_id, 'balloon-shaft', True, False),
        ('chosen-flange', first_id, 'all', True, True),
        ('hidden-shaft', first_id, 'balloon-shaft', False, False),
        ('broken-same-table', first_id, 'missing-body-row', True, False),
        ('other-table-shaft', second_id, 'balloon-shaft', True, False),
    ]
    active['entities'] = [entity for entity in active['entities'] if entity['id'] != template['id']]
    for index, (marker, table_id, source_id, visible, locked) in enumerate(markers):
        active['entities'].append({
            **template, 'id': marker, 'x': 40 + index * 24,
            'overrides': {**template['overrides'], 'visible': visible},
            'locked': locked, 'bomPosition': {'tableId': table_id, 'sourceBodyId': source_id},
            'leaders': [
                {**leader, 'id': f'{marker}-leader-{leader_index}'}
                for leader_index, leader in enumerate(template.get('leaders', []))
            ],
        })
    native_file = tmp_path / 'all-row-selection-fixture.json'
    native_file.write_text(json.dumps(native, ensure_ascii=False), encoding='utf-8')
    open_native(native_file)
    workspace(page)
    expect(sheet(page).locator('[data-annotation-type="balloon"]')).to_have_count(4)

    undo = toolbar.get_by_role('button', name='Отменить чертёж', exact=True)
    expect(undo).to_be_disabled()
    first_table.press('Space')
    select_positions.click()
    dialog = page.get_by_role('dialog', name='Выбрать позиции строки спецификации', exact=True)
    row = dialog.get_by_label('Строка спецификации', exact=True)
    row.select_option(label='Все строки')
    dialog.get_by_role('button', name='Выбрать', exact=True).click()
    expect(dialog).not_to_be_visible()
    selected = sheet(page).locator('[data-drawing-id][aria-pressed="true"]')
    expect(selected).to_have_count(2)
    assert set(selected.evaluate_all('nodes => nodes.map(node => node.dataset.drawingId)')) == {
        'chosen-shaft', 'chosen-flange',
    }
    first_table.press('Space')
    select_positions.click()
    flange_option = row.locator('option').filter(has_text='Фланец')
    row.select_option(value=flange_option.get_attribute('value'))
    dialog.get_by_role('button', name='Выбрать', exact=True).click()
    expect(selected).to_have_count(1)
    expect(selected).to_have_attribute('data-drawing-id', 'chosen-flange')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'all-row-selection-after.json')['drawing'] == drawing
