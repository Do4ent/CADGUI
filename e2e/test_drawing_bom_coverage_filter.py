"""Filter and export only drawing BOM rows without visible markers."""

import csv
import json

from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_bom_coverage_missing_positions_filter_controls_csv_and_resets(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'bom-coverage-source.json')
    body = source['exactModel']['bodies'][0]
    source['exactModel']['bodies'] = [
        {**body, 'id': source_id, 'name': part_name, 'visible': False}
        for source_id, part_name in [('shaft', 'Вал'), ('flange', 'Фланец')]
    ]
    source['assemblyInstances'] = [
        {'id': f'coverage-{source_id}', 'sourceBodyId': source_id, 'name': part_name,
         'position': [position, 0, 0], 'rotation': [0, 0, 0]}
        for source_id, part_name, position in [('shaft', 'Вал', 0), ('flange', 'Фланец', 12)]
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path, document):
        path.write_text(json.dumps(document, ensure_ascii=False), encoding='utf-8')
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)
        workspace(page)

    open_native(tmp_path / 'bom-coverage-fixture.json', source)
    toolbar = page.locator('.drawing-toolbar')
    toolbar.get_by_role('button', name='Спецификация сборки', exact=True).click()
    table = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(table).to_have_count(1)
    toolbar.get_by_role('button', name='Позиция спецификации', exact=True).click()
    picker = page.get_by_role('dialog', name='Позиция спецификации', exact=True)
    picker.get_by_label('Строка спецификации', exact=True).select_option(value='shaft')
    picker.get_by_role('button', name='Выбрать на листе', exact=True).click()
    expect(picker).not_to_be_visible()
    client = sheet(page).evaluate(
        '(svg) => {const p = new DOMPoint(110, 75).matrixTransform(svg.getScreenCTM());return [p.x,p.y]}'
    )
    page.mouse.click(*client)
    expect(sheet(page).locator('[data-annotation-type="balloon"]')).to_have_count(1)
    document = save_document(page, tmp_path, 'bom-coverage-editable.json')
    drawing = document['drawing']
    (active,) = [item for item in drawing['sheets'] if item['id'] == drawing['activeSheetId']]
    (native_table,) = [entity for entity in active['entities'] if entity.get('bom')]
    (position,) = [entity for entity in active['entities'] if entity.get('bomPosition')]
    native_table['rows'][1][1] = [
        {'runs': [{'text': 'Вал "А", Ø10'}]},
        {'runs': [{'text': 'вторая строка'}]},
    ]
    active['entities'].append({
        **position, 'id': 'hidden-marker-for-csv',
        'overrides': {**position['overrides'], 'visible': False},
        'leaders': [
            {**leader, 'id': f'csv-hidden-leader-{index}'}
            for index, leader in enumerate(position.get('leaders', []))
        ],
    })
    open_native(tmp_path / 'bom-coverage-edited.json', document)
    expect(sheet(page).locator('[data-annotation-type="balloon"]')).to_have_count(1)
    undo = toolbar.get_by_role('button', name='Отменить чертёж', exact=True)
    expect(undo).to_be_disabled()
    table.press('Space')
    page.locator('.drawing-toolbox').get_by_role(
        'button', name='Позиции по строкам спецификации', exact=True,
    ).click()
    report = page.get_by_role('dialog', name='Позиции по строкам спецификации', exact=True)
    expect(report).to_be_visible()
    coverage_table = report.get_by_role('table')
    displayed = coverage_table.get_by_role('row').evaluate_all(
        'rows => rows.map(row => Array.from(row.cells, cell => cell.textContent))'
    )
    assert displayed == [
        ['Поз.', 'Деталь', 'Количество', 'Размещение', 'Видимые позиции'],
        ['1', 'Вал "А", Ø10\nвторая строка', '1', 'Корень сборки × 1', '1'],
        ['2', 'Фланец', '1', 'Корень сборки × 1', '0'],
    ]

    missing = report.get_by_role('checkbox', name='Только строки без видимых позиций', exact=True)
    expect(missing).not_to_be_checked()
    missing.check()
    expect(report.get_by_text('Показано строк: 1 из 2 · Без видимых позиций: 1', exact=True)).to_be_visible()
    expect(coverage_table.get_by_role('row')).to_have_count(2)
    expect(coverage_table.get_by_text('Фланец', exact=True)).to_be_visible()
    expect(coverage_table.get_by_text('Вал "А", Ø10', exact=False)).to_have_count(0)

    def downloaded_rows(name):
        with page.expect_download() as downloaded:
            report.get_by_role('button', name='Скачать CSV', exact=True).click()
        assert downloaded.value.suggested_filename == 'позиции-спецификации.csv'
        csv_file = tmp_path / name
        downloaded.value.save_as(csv_file)
        with csv_file.open(encoding='utf-8', newline='') as stream:
            return list(csv.reader(stream))

    assert downloaded_rows('drawing-bom-filtered.csv') == [displayed[0], displayed[2]]
    expect(report).to_be_visible()
    report.get_by_role('button', name='Закрыть', exact=True).click()
    coverage = page.locator('.drawing-toolbox').get_by_role(
        'button', name='Позиции по строкам спецификации', exact=True,
    )
    coverage.click()
    expect(missing).not_to_be_checked()
    expect(coverage_table.get_by_role('row')).to_have_count(3)
    assert downloaded_rows('drawing-bom-reset.csv') == displayed
    report.get_by_role('button', name='Закрыть', exact=True).click()
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-filter-after.json')['drawing'] == drawing

    active['entities'].append({
        **position, 'id': 'visible-flange-for-filter',
        'bomPosition': {**position['bomPosition'], 'sourceBodyId': 'flange'},
        'leaders': [
            {**leader, 'id': f'filter-flange-leader-{index}'}
            for index, leader in enumerate(position.get('leaders', []))
        ],
    })
    open_native(tmp_path / 'bom-filter-all-covered.json', document)
    table.press('Space')
    coverage.click()
    expect(missing).not_to_be_checked()
    missing.check()
    expect(report.get_by_text('Все строки имеют видимые позиции', exact=True)).to_be_visible()
    expect(report.get_by_text('Показано строк: 0 из 2 · Без видимых позиций: 0', exact=True)).to_be_visible()
    assert downloaded_rows('drawing-bom-no-missing.csv') == [displayed[0]]
    report.get_by_role('button', name='Закрыть', exact=True).click()
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-filter-empty-after.json')['drawing'] == drawing
