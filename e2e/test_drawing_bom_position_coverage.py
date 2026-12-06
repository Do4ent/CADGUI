"""Report and select visible linked BOM positions without editing the drawing."""

import csv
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
    parts = [('balloon-shaft', 'Вал'), ('all', 'Фланец'), ('ring', 'Кольцо'), ('nut', 'Гайка')]
    document['exactModel']['bodies'] = [
        {**source, 'id': source_id, 'name': name, 'visible': False}
        for source_id, name in parts
    ]
    document['assemblyInstances'] = [
        {'id': f'occurrence-{index}', 'sourceBodyId': source_id, 'name': name,
         'position': [10 * index, 0, 0], 'rotation': [0, 0, 0]}
        for index, (source_id, name) in enumerate(parts)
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
        ('chosen-ring', first_id, 'ring', True, False),
        ('hidden-shaft', first_id, 'balloon-shaft', False, False),
        ('hidden-flange', first_id, 'all', False, False),
        ('broken-same-table', first_id, 'missing-body-row', True, False),
        ('other-table-shaft', second_id, 'balloon-shaft', True, False),
        ('other-table-flange', second_id, 'all', True, False),
        ('other-table-flange-second', second_id, 'all', True, False),
        ('other-table-flange-third', second_id, 'all', True, False),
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
    first_snapshot = next(entity for entity in active['entities'] if entity['id'] == first_id)
    first_snapshot['rows'][4][1] = [{'runs': [{'text': 'Гайка левая'}]}]
    native_file = tmp_path / 'all-row-selection-fixture.json'
    native_file.write_text(json.dumps(native, ensure_ascii=False), encoding='utf-8')
    open_native(native_file)
    workspace(page)
    balloons = sheet(page).locator('[data-annotation-type="balloon"]')
    expect(balloons).to_have_count(8)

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
    order = dialog.get_by_role('combobox', name='Порядок строк', exact=True)
    expect(order).to_have_value('saved')
    headers = coverage_table.get_by_role('columnheader').all_text_contents()
    body_rows = coverage_table.get_by_role('row').filter(has=page.get_by_role('cell'))

    def expect_order(filename, expected_positions):
        expect(body_rows).to_have_count(len(expected_positions))
        displayed = body_rows.evaluate_all(
            'rows => rows.map(row => Array.from(row.cells, cell => cell.textContent))'
        )
        assert [row[0] for row in displayed] == expected_positions
        with page.expect_download() as downloaded:
            dialog.get_by_role('button', name='Скачать CSV', exact=True).click()
        csv_file = tmp_path / filename
        downloaded.value.save_as(csv_file)
        with csv_file.open(encoding='utf-8', newline='') as stream:
            assert list(csv.reader(stream)) == [headers, *displayed]

    expect_order('coverage-default.csv', ['1', '2', '3', '4'])
    order.select_option(label='Сначала меньше видимых позиций')
    expect_order('coverage-ascending.csv', ['2', '4', '3', '1'])
    order.select_option(label='Сначала больше видимых позиций')
    expect_order('coverage-descending.csv', ['1', '3', '2', '4'])
    filtered = dialog.get_by_role('checkbox', name='Только строки без видимых позиций', exact=True)
    filtered.check()
    expect_order('coverage-filtered-sorted.csv', ['2', '4'])
    order.select_option(label='Сначала меньше видимых позиций')
    expect_order('coverage-filtered-reordered.csv', ['2', '4'])
    search = dialog.get_by_role('textbox', name='Поиск по позиции или детали', exact=True)
    expect(search).to_have_value('')
    filtered.uncheck()
    search.fill('  А  ')
    expect_order('coverage-search-ascending.csv', ['2', '4', '1'])
    filtered.check()
    expect_order('coverage-search-filtered.csv', ['2', '4'])
    search.fill('  ЛЕВ  ')
    expect_order('coverage-search-snapshot-part.csv', ['4'])
    expect(coverage_table.get_by_role('cell', name='Гайка левая', exact=True)).to_be_visible()
    search.fill('4')
    expect_order('coverage-search-position.csv', ['4'])
    search.fill('Корень')
    expect(dialog.get_by_text('Нет строк, соответствующих поиску', exact=True)).to_be_visible()
    expect_order('coverage-search-empty.csv', [])

    multiple = dialog.get_by_role(
        'checkbox', name='Только строки с двумя и более видимыми позициями', exact=True,
    )
    expect(multiple).not_to_be_checked()
    search.fill('  А  ')
    order.select_option(label='Сначала больше видимых позиций')
    multiple.check()
    expect(filtered).not_to_be_checked()
    expect_order('coverage-multiple.csv', ['1'])
    expect(shaft.get_by_role('cell').last).to_have_text('2')
    search.fill('Кольцо')
    expect_order('coverage-only-one-marker-excluded.csv', [])
    search.fill('')
    filtered.check()
    expect(multiple).not_to_be_checked()
    expect_order('coverage-zero-replaces-multiple.csv', ['2', '4'])
    multiple.check()
    expect(filtered).not_to_be_checked()
    expect_order('coverage-multiple-replaces-zero.csv', ['1'])


    dialog.get_by_role('button', name='Закрыть', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(first_table).to_have_attribute('aria-pressed', 'true')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-after.json')['drawing'] == drawing

    second_table.press('Space')
    coverage.click()
    assert shaft.get_by_role('cell').all_text_contents() == ['1', 'Вал', '1', 'Корень сборки × 1', '1']
    assert flange.get_by_role('cell').all_text_contents() == ['2', 'Фланец', '1', 'Корень сборки × 1', '3']
    expect(multiple).not_to_be_checked()
    multiple.check()
    expect_order('coverage-more-than-two.csv', ['2'])
    expect(flange.get_by_role('cell').last).to_have_text('3')
    page.keyboard.press('Escape')
    expect(dialog).not_to_be_visible()
    expect(second_table).to_have_attribute('aria-pressed', 'true')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-second-table.json')['drawing'] == drawing


    first_table.press('Space')
    coverage.click()
    expect(order).to_have_value('saved')
    expect(filtered).not_to_be_checked()
    expect(multiple).not_to_be_checked()
    expect(search).to_have_value('')
    expect_order('coverage-reopened.csv', ['1', '2', '3', '4'])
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
    native_events = []
    protocol = page.context.new_cdp_session(page)
    protocol.send('Page.enable')
    protocol.on('Page.downloadWillBegin', lambda event: native_events.append(
        ('downloadWillBegin', event['suggestedFilename']),
    ))
    protocol.on('Page.downloadProgress', lambda event: native_events.append(
        ('downloadProgress', event['state']),
    ))
    page.on('console', lambda message: native_events.append(
        ('console', message.type, message.text),
    ) if message.type in ['error', 'warning'] else None)
    page.evaluate('''() => {
        const events = window.qaDownloadEvents = [];
        const clicked = new Map();
        const clickAnchor = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
            clicked.set(this.href, performance.now());
            events.push(['anchor', this.download, this.isConnected, navigator.userActivation.isActive]);
            return clickAnchor.call(this);
        };
        const releaseUrl = URL.revokeObjectURL;
        URL.revokeObjectURL = function (url) {
            if (clicked.has(url)) events.push(['release', Math.round(performance.now() - clicked.get(url))]);
            return releaseUrl.call(this, url);
        };
    }''')
    try:
        assert save_document(page, tmp_path, 'bom-coverage-selected.json')['drawing'] == drawing
    finally:
        print('BOM save protocol', native_events)
        print('BOM save dispatch', page.evaluate('window.qaDownloadEvents'))
        print('BOM save status', page.get_by_text('Сохранён JSON', exact=False).all_text_contents()[-1:])
        protocol.detach()


    first_table.press('Space')
    coverage.click()
    select_displayed = dialog.get_by_role(
        'button', name='Выбрать позиции показанных строк', exact=True,
    )
    expect(select_displayed).to_be_enabled()
    filtered.check()
    expect(select_displayed).to_be_disabled()
    filtered.uncheck()
    search.fill('Корень')
    expect(select_displayed).to_be_disabled()
    search.fill('Фланец')
    expect(select_displayed).to_be_disabled()
    search.fill('Кольцо')
    expect(select_displayed).to_be_enabled()
    select_displayed.click()
    expect(dialog).not_to_be_visible()
    expect(selected_balloons).to_have_count(1)
    expect(selected_balloons).to_have_attribute('data-drawing-id', 'chosen-ring')
    expect(selected_balloons).to_be_focused()

    first_table.press('Space')
    coverage.click()
    order.select_option(label='Сначала меньше видимых позиций')
    select_displayed.press('Enter')
    expect(dialog).not_to_be_visible()
    expect(selected_balloons).to_have_count(3)
    assert selected_balloons.evaluate_all(
        'markers => markers.map(marker => marker.dataset.drawingId)'
    ) == ['chosen-shaft', 'chosen-shaft-locked', 'chosen-ring']
    expect(selected_balloons.first).to_be_focused()
    expect(first_table).to_have_attribute('aria-pressed', 'false')
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-bulk-selected.json')['drawing'] == drawing
