"""Repair a broken BOM position from the report without moving its balloon."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_relink_broken_bom_position_from_other_sheet_preserves_balloon(page, tmp_path):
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

    source_sheet = sheet(page).get_attribute('data-sheet-id')
    before = save_document(page, tmp_path, 'bom-position-before-relink.json')

    def native_balloon(document):
        (entity,) = [
            entity for current_sheet in document['drawing']['sheets'] for entity in current_sheet['entities']
            if entity.get('bomPosition')
        ]
        return entity

    original = native_balloon(before)
    report = page.get_by_role('region', name='Проверка чертежа', exact=True)
    report.get_by_role('button', name='Проверить чертёж', exact=True).click()
    issue = report.locator('li[data-diagnostic-code="broken-bom-position"]')
    expect(issue).to_have_count(0)

    table.press('Space')
    page.get_by_role('button', name='Удалить текст', exact=True).click()
    expect(balloon).to_have_text('?')
    expect(issue).to_have_count(1)
    repair = issue.get_by_role('button', name='Перепривязать позицию спецификации', exact=True)
    expect(repair).to_be_disabled()

    page.get_by_role('button', name='Спецификация сборки', exact=True).click()
    expect(table).to_have_count(1)
    (replacement,) = [
        entity for current_sheet in save_document(page, tmp_path, 'bom-position-replacement.json')['drawing']['sheets']
        if current_sheet['id'] == source_sheet
        for entity in current_sheet['entities'] if entity.get('bom')
    ]
    assert replacement['id'] != original['bomPosition']['tableId']
    expect(balloon).to_have_text('?')

    page.get_by_role('button', name='Добавить лист', exact=True).click()
    expect(sheet(page)).not_to_have_attribute('data-sheet-id', source_sheet)
    other_sheet = sheet(page).get_attribute('data-sheet-id')
    page.get_by_role('button', name='Спецификация сборки', exact=True).click()
    expect(table).to_have_count(1)
    expect(repair).to_be_enabled()
    repair.click()
    expect(sheet(page)).to_have_attribute('data-sheet-id', other_sheet)
    relink = page.get_by_role('dialog', name='Перепривязать позицию спецификации', exact=True)
    expect(relink).to_be_visible()
    expect(relink.get_by_label('Таблица спецификации', exact=True)).to_have_count(0)
    relink.get_by_role('button', name='Отмена', exact=True).click()
    expect(relink).not_to_be_visible()
    expect(sheet(page)).to_have_attribute('data-sheet-id', other_sheet)
    expect(balloon).to_have_count(0)
    expect(issue).to_have_count(1)
    assert native_balloon(save_document(page, tmp_path, 'bom-position-cancelled.json')) == original

    repair.click()
    row_picker = relink.get_by_label('Строка спецификации', exact=True)
    shaft = row_picker.locator('option').filter(has_text='Вал')
    expect(shaft).to_have_count(1)
    row_picker.select_option(value=shaft.get_attribute('value'))
    relink.get_by_role('button', name='Применить', exact=True).click()
    expect(relink).not_to_be_visible()
    expect(sheet(page)).to_have_attribute('data-sheet-id', source_sheet)
    expect(balloon).to_have_text('1')
    expect(issue).to_have_count(0)

    updated = native_balloon(save_document(page, tmp_path, 'bom-position-relinked.json'))
    assert updated['bomPosition'] == {'tableId': replacement['id'], 'sourceBodyId': 'balloon-shaft'}
    for key in ('id', 'x', 'y', 'width', 'height', 'rotation', 'styleId', 'overrides', 'leaders'):
        assert updated.get(key) == original.get(key)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(sheet(page)).to_have_attribute('data-sheet-id', other_sheet)
    expect(balloon).to_have_count(0)
    expect(issue).to_have_count(1)
    assert native_balloon(save_document(page, tmp_path, 'bom-position-relink-undone.json')) == original
    page.keyboard.press('Control+y')
    expect(sheet(page)).to_have_attribute('data-sheet-id', source_sheet)
    expect(balloon).to_have_text('1')
    expect(issue).to_have_count(0)
