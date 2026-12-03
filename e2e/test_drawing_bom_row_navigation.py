"""Navigate from a BOM balloon to its exact table and part identity."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_bom_position_navigation_opens_exact_row_without_history(page, tmp_path):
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
        {**source, 'id': 'balloon-flange', 'name': 'Вал', 'visible': False},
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
    insert_bom.click()
    insert_bom.click()
    tables = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(tables).to_have_count(2)
    first_table, second_table = tables.nth(0), tables.nth(1)

    def place(table, source_id, point):
        table.press('Space')
        place_position.click()
        dialog = page.get_by_role('dialog', name='Позиция спецификации', exact=True)
        picker = dialog.get_by_label('Строка спецификации', exact=True)
        picker.select_option(value=source_id)
        dialog.get_by_role('button', name='Выбрать на листе', exact=True).click()
        expect(dialog).not_to_be_visible()
        client = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
            point,
        )
        page.mouse.click(*client)

    place(second_table, 'balloon-flange', [110, 88])
    balloon = sheet(page).locator('[data-annotation-type="balloon"]')
    expect(balloon).to_have_text('2')
    before = save_document(page, tmp_path, 'bom-goto-source-before.json')
    second_id = second_table.get_attribute('data-drawing-id')
    (position,) = [
        entity for current_sheet in before['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('bomPosition')
    ]
    assert position['bomPosition'] == {'tableId': second_id, 'sourceBodyId': 'balloon-flange'}
    glyph = sheet(page).locator(f'[data-drawing-id="{position["id"]}"]')
    goto = toolbar.get_by_role('button', name='Перейти к строке спецификации', exact=True)
    first_table.press('Space')
    expect(goto).to_be_disabled()
    glyph.press('Space')
    expect(goto).to_be_enabled()
    goto.click()
    details = page.get_by_role('dialog', name='Строка спецификации', exact=True)
    expect(details).to_be_visible()
    expect(details).to_contain_text('Поз.')
    expect(details).to_contain_text('Вал')
    expect(details).to_contain_text('balloon-flange')
    expect(details).not_to_contain_text('balloon-shaft')
    expect(details.get_by_role('textbox')).to_have_count(0)
    expect(second_table).to_have_attribute('aria-pressed', 'true')
    expect(first_table).to_have_attribute('aria-pressed', 'false')
    close = details.get_by_role('button', name='Закрыть', exact=True)
    expect(close).to_be_focused()
    close.press('Enter')
    expect(details).not_to_be_visible()
    expect(second_table).to_be_focused()
    assert save_document(page, tmp_path, 'bom-goto-source-cancelled.json')['drawing'] == before['drawing']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    # Navigation allocated no history entry; undo removes the original balloon.
    expect(balloon).to_have_count(0)
    expect(tables).to_have_count(2)
    page.keyboard.press('Control+y')
    expect(balloon).to_have_text('2')

    for current_sheet in before['drawing']['sheets']:
        for entity in current_sheet['entities']:
            if entity['id'] == second_id:
                entity['locked'] = True
    locked_fixture = tmp_path / 'bom-goto-source-locked.json'
    locked_fixture.write_text(json.dumps(before, ensure_ascii=False), encoding='utf-8')
    open_native(locked_fixture)
    workspace(page)
    glyph.press('Space')
    expect(goto).to_be_enabled()
    goto.click()
    expect(details).to_be_visible()
    expect(details).to_contain_text('balloon-flange')
    expect(second_table).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('Escape')
    expect(details).not_to_be_visible()
    expect(second_table).to_be_focused()
