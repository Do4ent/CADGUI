"""Relink a selected, still valid BOM position directly from the drawing toolbar."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_direct_relink_healthy_bom_position_noop_and_history(page, tmp_path):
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

    def native_balloon(file_name):
        drawing = save_document(page, tmp_path, file_name)['drawing']
        (entity,) = [
            entity for current_sheet in drawing['sheets'] for entity in current_sheet['entities']
            if entity.get('bomPosition')
        ]
        return entity

    original = native_balloon('healthy-balloon.json')
    glyph = sheet(page).locator(f'[data-drawing-id="{original["id"]}"]')
    repair = page.locator('.drawing-toolbar').get_by_role(
        'button', name='Перепривязать позицию спецификации', exact=True,
    )
    relink = page.get_by_role('dialog', name='Перепривязать позицию спецификации', exact=True)
    picker = relink.get_by_label('Строка спецификации', exact=True)
    apply = relink.get_by_role('button', name='Применить', exact=True)

    table.press('Space')
    expect(repair).to_be_disabled()
    glyph.press('Control+Space')
    expect(table).to_have_attribute('aria-pressed', 'true')
    expect(glyph).to_have_attribute('aria-pressed', 'true')
    expect(repair).to_be_disabled()
    table.press('Control+Space')
    expect(table).to_have_attribute('aria-pressed', 'false')
    expect(glyph).to_have_attribute('aria-pressed', 'true')
    expect(repair).to_be_enabled()
    repair.click()
    expect(picker.locator('option:checked')).to_contain_text('Фланец')
    expect(apply).to_be_enabled()
    apply.click()
    expect(relink).not_to_be_visible()
    assert native_balloon('healthy-balloon-noop.json') == original

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    # The no-op consumes no Undo step: the balloon's original placement is undone.
    expect(balloon).to_have_count(0)
    expect(table).to_have_count(1)
    page.keyboard.press('Control+y')
    expect(balloon).to_have_text('2')

    glyph.press('Space')
    expect(repair).to_be_enabled()
    repair.click()
    shaft = picker.locator('option').filter(has_text='Вал')
    expect(shaft).to_have_count(1)
    picker.select_option(value=shaft.get_attribute('value'))
    apply.click()
    expect(relink).not_to_be_visible()
    expect(balloon).to_have_text('1')
    updated = native_balloon('healthy-balloon-relinked.json')
    assert updated['bomPosition'] == {
        'tableId': original['bomPosition']['tableId'], 'sourceBodyId': 'balloon-shaft',
    }
    for key in ('id', 'x', 'y', 'width', 'height', 'rotation', 'styleId', 'overrides', 'leaders'):
        assert updated.get(key) == original.get(key)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(balloon).to_have_text('2')
    assert native_balloon('healthy-balloon-relink-undone.json') == original
    page.keyboard.press('Control+y')
    expect(balloon).to_have_text('1')
