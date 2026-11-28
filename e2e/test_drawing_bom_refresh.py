"""Refresh one drawing BOM while preserving its identity and linked balloons."""

import json

from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_bom import bom_cells
from test_kernel import create_box, prepare
from test_regression import browser, page


def saved_table(document):
    drawing = document['drawing']
    (table,) = [
        entity for current_sheet in drawing['sheets'] for entity in current_sheet['entities']
        if entity.get('bom')
    ]
    return table


def test_refresh_drawing_bom_reconciles_links_and_is_one_undo_step(page, tmp_path):
    prepare(page)
    create_box(page)
    document = save_document(page, tmp_path, 'bom-refresh-source.json')
    source = document['exactModel']['bodies'][0]
    document['exactModel']['bodies'] = [
        {**source, 'id': source_id, 'name': name, 'visible': False}
        for source_id, name in [('shaft', 'Вал'), ('flange', 'Фланец'), ('new-body', 'Втулка')]
    ]
    document['assemblyInstances'] = [
        {'id': f'{source_id}-1', 'sourceBodyId': source_id, 'name': name,
         'position': [index * 10, 0, 0], 'rotation': [0, 0, 0]}
        for index, (source_id, name) in enumerate([('shaft', 'Вал'), ('flange', 'Фланец')])
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    source_file = tmp_path / 'bom-refresh-assembly.json'
    source_file.write_text(json.dumps(document, ensure_ascii=False), encoding='utf-8')
    open_native(source_file)
    workspace(page)
    refresh = page.get_by_role('button', name='Обновить спецификацию', exact=True)
    expect(refresh).to_be_disabled()
    page.get_by_role('button', name='Спецификация сборки', exact=True).click()
    table = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(table).to_have_count(1)

    def place_balloon(part_name, point):
        page.locator('button').get_by_text('Позиция спецификации', exact=True).click()
        dialog = page.get_by_role('dialog', name='Позиция спецификации', exact=True)
        picker = dialog.get_by_label('Строка спецификации', exact=True)
        option = picker.locator('option').filter(has_text=part_name)
        picker.select_option(value=option.get_attribute('value'))
        dialog.get_by_role('button', name='Выбрать на листе', exact=True).click()
        client = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
            point,
        )
        page.mouse.click(*client)

    place_balloon('Вал', [70, 85])
    place_balloon('Фланец', [120, 85])
    original = save_document(page, tmp_path, 'bom-refresh-original.json')
    original_table = saved_table(original)
    references = {
        entity['bomPosition']['sourceBodyId']: entity['id']
        for current_sheet in original['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('bomPosition')
    }

    def balloon(source_id):
        return sheet(page).locator(
            f'[data-drawing-id="{references[source_id]}"] [data-annotation-type="balloon"]'
        )

    expect(balloon('shaft')).to_have_text('1')
    expect(balloon('flange')).to_have_text('2')

    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('[data-assembly-occurrence="shaft-1"]').get_by_role(
        'button', name='Удалить вхождение', exact=True,
    ).click()
    page.get_by_role('dialog', name='Удаление вхождения', exact=True).get_by_role(
        'button', name='Удалить', exact=True,
    ).click()
    add_occurrence(page, 'flange', 'Фланец дополнительный', [20, 0, 0], [0, 0, 0])
    add_occurrence(page, 'new-body', 'Втулка новая', [30, 0, 0], [0, 0, 0])

    workspace(page)
    table.press('Space')
    expect(refresh).to_be_enabled()
    refresh.click()
    dialog = page.get_by_role('dialog', name='Обновить спецификацию', exact=True)
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(balloon('shaft')).to_have_text('1')
    expect(balloon('flange')).to_have_text('2')
    assert save_document(page, tmp_path, 'bom-refresh-cancelled.json')['drawing'] == original['drawing']

    refresh.click()
    dialog.get_by_role('button', name='Обновить', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(balloon('shaft')).to_have_text('?')
    expect(balloon('flange')).to_have_text('1')
    refreshed = save_document(page, tmp_path, 'bom-refresh-updated.json')
    refreshed_table = saved_table(refreshed)
    assert refreshed_table['id'] == original_table['id']
    header, retained, added = bom_cells(refreshed_table)
    assert header == ['Поз.', 'Деталь', 'Количество', 'Размещение']
    assert retained[:3] == ['1', 'Фланец', '2']
    assert added[:3] == ['2', 'Втулка', '1']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(balloon('shaft')).to_have_text('1')
    expect(balloon('flange')).to_have_text('2')
    assert save_document(page, tmp_path, 'bom-refresh-undone.json')['drawing'] == original['drawing']

    open_native(tmp_path / 'bom-refresh-updated.json')
    workspace(page)
    expect(balloon('shaft')).to_have_text('?')
    expect(balloon('flange')).to_have_text('1')
    assert saved_table(save_document(page, tmp_path, 'bom-refresh-reopened.json')) == refreshed_table
