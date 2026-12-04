"""Report and select visible linked BOM positions without editing the drawing."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_bom_position_coverage_counts_each_row_and_keeps_drawing_unchanged(page, tmp_path):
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
    coverage = page.locator('.drawing-toolbox').get_by_role(
        'button', name='Позиции по строкам спецификации', exact=True,
    )
    expect(coverage).to_be_disabled()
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
        ('chosen-shaft-locked', first_id, 'balloon-shaft', True, True),
        ('hidden-shaft', first_id, 'balloon-shaft', False, False),
        ('hidden-flange', first_id, 'all', False, False),
        ('broken-same-table', first_id, 'missing-body-row', True, False),
        ('other-table-shaft', second_id, 'balloon-shaft', True, False),
        ('other-table-flange', second_id, 'all', True, False),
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
    balloons = sheet(page).locator('[data-annotation-type="balloon"]')
    expect(balloons).to_have_count(5)

    undo = toolbar.get_by_role('button', name='Отменить чертёж', exact=True)
    expect(undo).to_be_disabled()
    first_table.press('Space')
    expect(coverage).to_be_enabled()
    coverage.click()
    dialog = page.get_by_role('dialog', name='Позиции по строкам спецификации', exact=True)
    expect(dialog).to_be_visible()
    scroll_region = dialog.get_by_role('region', name='Строки и видимые позиции', exact=True)
    expect(scroll_region).to_have_attribute('tabindex', '0')
    coverage_table = scroll_region.get_by_role('table')
    expect(coverage_table.get_by_role('columnheader', name='Видимые позиции', exact=True)).to_be_visible()
    assert coverage_table.get_by_role('columnheader').all_text_contents() == [
        'Поз.', 'Деталь', 'Количество', 'Размещение', 'Видимые позиции',
    ]
    shaft = coverage_table.get_by_role('row').filter(has_text='Вал')
    flange = coverage_table.get_by_role('row').filter(has_text='Фланец')
    assert shaft.get_by_role('cell').all_text_contents() == ['1', 'Вал', '1', 'Корень сборки × 1', '2']
    assert flange.get_by_role('cell').all_text_contents() == ['2', 'Фланец', '1', 'Корень сборки × 1', '0']
    dialog.get_by_role('button', name='Закрыть', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(first_table).to_have_attribute('aria-pressed', 'true')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-after.json')['drawing'] == drawing

    second_table.press('Space')
    coverage.click()
    assert shaft.get_by_role('cell').all_text_contents() == ['1', 'Вал', '1', 'Корень сборки × 1', '1']
    assert flange.get_by_role('cell').all_text_contents() == ['2', 'Фланец', '1', 'Корень сборки × 1', '1']
    page.keyboard.press('Escape')
    expect(dialog).not_to_be_visible()
    expect(second_table).to_have_attribute('aria-pressed', 'true')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-second-table.json')['drawing'] == drawing


    first_table.press('Space')
    coverage.click()
    select_shaft = shaft.get_by_role('button', name='Выбрать позиции строки 1', exact=True)
    select_flange = flange.get_by_role('button', name='Выбрать позиции строки 2', exact=True)
    expect(select_shaft).to_be_enabled()
    expect(select_flange).to_be_disabled()
    select_shaft.press('Enter')
    expect(dialog).not_to_be_visible()
    selected_balloons = sheet(page).locator('[data-drawing-id][aria-pressed="true"]').filter(
        has=page.locator('[data-annotation-type="balloon"]'),
    )
    expect(selected_balloons).to_have_count(2)
    assert selected_balloons.evaluate_all(
        'markers => markers.map(marker => marker.dataset.drawingId)'
    ) == ['chosen-shaft', 'chosen-shaft-locked']
    expect(selected_balloons.first).to_be_focused()
    expect(first_table).to_have_attribute('aria-pressed', 'false')

    second_table.press('Space')
    coverage.click()
    select_shaft.click()
    expect(dialog).not_to_be_visible()
    expect(selected_balloons).to_have_count(1)
    expect(selected_balloons).to_have_attribute('data-drawing-id', 'other-table-shaft')
    expect(selected_balloons).to_be_focused()
    expect(second_table).to_have_attribute('aria-pressed', 'false')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-selected.json')['drawing'] == drawing
