"""Select positions linked to one BOM table row without writing drawing history."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_select_bom_row_positions_is_scoped_and_non_mutating(page, tmp_path):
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

    place(first_table, 'Вал', [65, 68])
    place(first_table, 'Вал', [115, 68])
    place(first_table, 'Фланец', [165, 68])
    place(second_table, 'Вал', [210, 68])
    saved = save_document(page, tmp_path, 'bom-row-selection-before.json')
    drawing = saved['drawing']
    (active,) = [item for item in drawing['sheets'] if item['id'] == drawing['activeSheetId']]
    linked = [entity for entity in active['entities'] if entity.get('bomPosition')]
    assert len(linked) == 4
    first_table_id = first_table.get_attribute('data-drawing-id')
    second_table_id = second_table.get_attribute('data-drawing-id')

    def choose_positions(table, part_name):
        table.press('Space')
        expect(select_positions).to_be_enabled()
        select_positions.click()
        dialog = page.get_by_role('dialog', name='Выбрать позиции строки спецификации', exact=True)
        row = dialog.get_by_label('Строка спецификации', exact=True)
        option = row.locator('option').filter(has_text=part_name)
        expect(option).to_have_count(1)
        row.select_option(value=option.get_attribute('value'))
        dialog.get_by_role('button', name='Выбрать', exact=True).click()
        expect(dialog).not_to_be_visible()

    choose_positions(first_table, 'Вал')
    matching = {
        entity['id'] for entity in linked
        if entity['bomPosition'] == {'tableId': first_table_id, 'sourceBodyId': 'balloon-shaft'}
    }
    assert len(matching) == 2
    selected = sheet(page).locator('[data-drawing-id][aria-pressed="true"]')
    expect(selected).to_have_count(2)
    expect(page.get_by_text('Выбрано позиций спецификации: 2', exact=False)).to_be_visible()
    assert set(selected.evaluate_all("nodes => nodes.map(node => node.dataset.drawingId)")) == matching
    assert not matching.intersection(
        entity['id'] for entity in linked if entity['bomPosition']['tableId'] == second_table_id
    )

    choose_positions(second_table, 'Фланец')
    expect(selected).to_have_count(0)
    expect(page.get_by_text('На листе нет видимых позиций выбранной строки', exact=False)).to_be_visible()
    assert save_document(page, tmp_path, 'bom-row-selection-after.json')['drawing'] == drawing

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    # Selection-only commands allocate no history entry: Undo removes final placement.
    expect(sheet(page).locator('[data-annotation-type="balloon"]')).to_have_count(3)

    hidden_id, locked_id = sorted(matching)
    for entity in linked:
        if entity['id'] == hidden_id:
            entity['overrides']['visible'] = False
        elif entity['id'] == locked_id:
            entity['locked'] = True
    filtered_fixture = tmp_path / 'bom-row-selection-visibility.json'
    filtered_fixture.write_text(json.dumps(saved, ensure_ascii=False), encoding='utf-8')
    open_native(filtered_fixture)
    workspace(page)
    choose_positions(first_table, 'Вал')
    expect(selected).to_have_count(1)
    expect(selected).to_have_attribute('data-drawing-id', locked_id)
    expect(page.get_by_text('Выбрано позиций спецификации: 1', exact=False)).to_be_visible()
