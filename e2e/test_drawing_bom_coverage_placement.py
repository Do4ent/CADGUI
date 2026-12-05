"""Place a balloon for the exact BOM table and row from its coverage report."""

import csv
import json

from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_place_exact_bom_row_from_coverage_report(page, tmp_path):
    prepare(page)
    create_box(page)
    document = save_document(page, tmp_path, 'bom-coverage-place-source.json')
    body = document['exactModel']['bodies'][0]
    parts = [('shaft', 'Вал', 0), ('flange', 'Фланец', 12), ('ring', 'Кольцо', 24), ('nut', 'Гайка', 36)]
    document['exactModel']['bodies'] = [
        {**body, 'id': source_id, 'name': name, 'visible': False}
        for source_id, name, _ in parts
    ]
    document['assemblyInstances'] = [
        {'id': f'occurrence-{source_id}', 'sourceBodyId': source_id, 'name': name,
         'position': [x, 0, 0], 'rotation': [0, 0, 0]}
        for source_id, name, x in parts
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path, native):
        path.write_text(json.dumps(native, ensure_ascii=False), encoding='utf-8')
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)
        workspace(page)

    open_native(tmp_path / 'bom-coverage-place-assembly.json', document)
    toolbar = page.locator('.drawing-toolbar')
    insert = toolbar.get_by_role('button', name='Спецификация сборки', exact=True)
    insert.click()
    insert.click()
    tables = sheet(page).get_by_role('button', name='Спецификация сборки', exact=True)
    expect(tables).to_have_count(2)
    first_id = tables.nth(0).get_attribute('data-drawing-id')
    second_id = tables.nth(1).get_attribute('data-drawing-id')
    assert first_id and second_id and first_id != second_id

    document = save_document(page, tmp_path, 'bom-coverage-place-drawing.json')
    drawing = document['drawing']
    open_native(tmp_path / 'bom-coverage-place-fixture.json', document)
    undo = toolbar.get_by_role('button', name='Отменить чертёж', exact=True)
    expect(undo).to_be_disabled()

    coverage = page.locator('.drawing-toolbox').get_by_role(
        'button', name='Позиции по строкам спецификации', exact=True,
    )
    dialog = page.get_by_role('dialog', name='Позиции по строкам спецификации', exact=True)
    filter_missing = dialog.get_by_role('checkbox', name='Только строки без видимых позиций', exact=True)
    flange = dialog.get_by_role('row').filter(has_text='Фланец')
    start_flange = flange.get_by_role('button', name='Разместить позицию 2', exact=True)
    placement_prompt = page.get_by_text('Укажите точку выноски на листе', exact=False)
    balloons = sheet(page).locator('[data-annotation-type="balloon"]')

    def open_report(table_id):
        table = sheet(page).locator(f'[data-drawing-id="{table_id}"]')
        if table.get_attribute('aria-pressed') != 'true':
            table.press('Space')
        coverage.click()
        expect(dialog).to_be_visible()

    def download_report(filename):
        with page.expect_download() as downloaded:
            dialog.get_by_role('button', name='Скачать CSV', exact=True).click()
        path = tmp_path / filename
        downloaded.value.save_as(path)
        with path.open(encoding='utf-8', newline='') as stream:
            return list(csv.reader(stream))

    header = ['Поз.', 'Деталь', 'Количество', 'Размещение', 'Видимые позиции']
    shaft = ['1', 'Вал', '1', 'Корень сборки × 1', '0']
    uncovered_flange = ['2', 'Фланец', '1', 'Корень сборки × 1', '0']
    ring = ['3', 'Кольцо', '1', 'Корень сборки × 1', '0']
    nut = ['4', 'Гайка', '1', 'Корень сборки × 1', '0']
    open_report(second_id)
    filter_missing.check()
    assert download_report('bom-placement-before.csv') == [header, shaft, uncovered_flange, ring, nut]
    skip = page.get_by_role('button', name='Пропустить текущую строку', exact=True)
    start_flange.click()
    expect(dialog).not_to_be_visible()
    expect(placement_prompt).to_be_visible()
    expect(skip).not_to_be_visible()
    expect(sheet(page)).to_be_focused()
    page.keyboard.press("Escape")
    expect(placement_prompt).not_to_be_visible()
    expect(balloons).to_have_count(0)
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-place-cancelled.json')['drawing'] == drawing

    open_report(second_id)
    start_flange.click()
    expect(placement_prompt).to_be_visible()
    client = sheet(page).evaluate(
        '(svg) => {const p = new DOMPoint(110, 95).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
    )
    page.mouse.click(*client)
    expect(placement_prompt).not_to_be_visible()
    expect(balloons).to_have_count(1)
    expect(balloons).to_have_text('2')
    placed = save_document(page, tmp_path, 'bom-coverage-place-completed.json')['drawing']
    (active,) = [item for item in placed['sheets'] if item['id'] == placed['activeSheetId']]
    (balloon,) = [entity for entity in active['entities'] if entity.get('bomPosition')]
    assert balloon['bomPosition'] == {'tableId': second_id, 'sourceBodyId': 'flange'}

    open_report(first_id)
    assert download_report('bom-placement-other-table.csv') == [header, shaft, uncovered_flange, ring, nut]
    dialog.get_by_role('button', name='Закрыть', exact=True).click()
    open_report(second_id)
    assert download_report('bom-placement-after.csv') == [header, shaft, [*uncovered_flange[:-1], '1'], ring, nut]
    filter_missing.check()
    expect(flange).to_have_count(0)
    expect(dialog.get_by_text('Показано строк: 3 из 4 · Без видимых позиций: 3', exact=True)).to_be_visible()
    assert download_report('bom-placement-filtered.csv') == [header, shaft, ring, nut]
    dialog.get_by_role('button', name='Закрыть', exact=True).click()

    start_sequence = dialog.get_by_role(
        'button', name='Разместить позиции показанных строк без выносок', exact=True,
    )
    search = dialog.get_by_role('textbox', name='Поиск по позиции или детали', exact=True)
    order = dialog.get_by_role('combobox', name='Порядок строк', exact=True)

    def start_matching_sequence():
        open_report(second_id)
        search.fill('Фланец')
        expect(start_sequence).to_be_disabled()
        search.fill('А')
        order.select_option(label='Сначала меньше видимых позиций')
        expect(start_sequence).to_be_enabled()
        start_sequence.click()
        expect(dialog).not_to_be_visible()
        expect(placement_prompt).to_be_visible()

    def place_at(point):
        client_point = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [p.x,p.y]}',
            point,
        )
        page.mouse.click(*client_point)

    start_matching_sequence()
    expect(sheet(page)).to_be_focused()
    expect(page.get_by_text('Позиция 1 · 1 из 2 · Вал', exact=False)).to_be_visible()
    place_at([138, 72])
    expect(balloons).to_have_text(['2', '1'])
    expect(placement_prompt).to_be_visible()
    expect(page.get_by_text('Позиция 4 · 2 из 2 · Гайка', exact=False)).to_be_visible()
    place_at([163, 72])
    expect(balloons).to_have_text(['2', '1', '4'])
    expect(placement_prompt).not_to_be_visible()
    sequence = save_document(page, tmp_path, 'bom-coverage-sequence.json')['drawing']
    active = next(item for item in sequence['sheets'] if item['id'] == sequence['activeSheetId'])
    assert [entity['bomPosition'] for entity in active['entities'] if entity.get('bomPosition')] == [
        {'tableId': second_id, 'sourceBodyId': source_id} for source_id in ['flange', 'shaft', 'nut']
    ]
    undo.click()
    expect(balloons).to_have_text(['2', '1'])
    undo.click()
    expect(balloons).to_have_text(['2'])

    start_matching_sequence()
    place_at([138, 72])
    expect(balloons).to_have_text(['2', '1'])
    expect(placement_prompt).to_be_visible()
    page.keyboard.press('Escape')
    expect(placement_prompt).not_to_be_visible()
    place_at([163, 72])
    expect(balloons).to_have_text(['2', '1'])
    undo.click()
    expect(balloons).to_have_text(['2'])

    start_matching_sequence()
    place_at([138, 72])
    expect(balloons).to_have_text(['2', '1'])
    expect(placement_prompt).to_be_visible()
    undo.click()
    expect(placement_prompt).not_to_be_visible()
    place_at([163, 72])
    expect(balloons).to_have_text(['2'])

    undo.click()
    expect(balloons).to_have_count(0)
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-place-undone.json')['drawing'] == drawing


    def start_uncovered_sequence():
        open_report(second_id)
        start_sequence.click()
        expect(dialog).not_to_be_visible()
        expect(sheet(page)).to_be_focused()

    def expect_step(position, part_name):
        expect(page.get_by_text(
            f'Позиция {position} · {position} из 4 · {part_name}', exact=False,
        )).to_be_visible()
        expect(skip).to_be_enabled()

    start_uncovered_sequence()
    for position, part_name in enumerate(['Вал', 'Фланец', 'Кольцо', 'Гайка'], start=1):
        expect_step(position, part_name)
        skip.click()
        expect(sheet(page)).to_be_focused()
        expect(balloons).to_have_count(0)
        expect(undo).to_be_disabled()
    expect(placement_prompt).not_to_be_visible()
    place_at([138, 72])
    expect(balloons).to_have_count(0)
    assert save_document(page, tmp_path, 'bom-coverage-all-skipped.json')['drawing'] == drawing

    start_uncovered_sequence()
    expect_step(1, 'Вал')
    skip.press('Enter')
    expect(sheet(page)).to_be_focused()
    expect_step(2, 'Фланец')
    place_at([138, 72])
    expect(balloons).to_have_text(['2'])
    expect_step(3, 'Кольцо')
    skip.click()
    expect(sheet(page)).to_be_focused()
    expect_step(4, 'Гайка')
    skip.click()
    expect(sheet(page)).to_be_focused()
    expect(placement_prompt).not_to_be_visible()
    skipped = save_document(page, tmp_path, 'bom-coverage-skip-and-place.json')['drawing']
    active = next(item for item in skipped['sheets'] if item['id'] == skipped['activeSheetId'])
    (balloon,) = [entity for entity in active['entities'] if entity.get('bomPosition')]
    assert balloon['bomPosition'] == {'tableId': second_id, 'sourceBodyId': 'flange'}
    undo.click()
    expect(balloons).to_have_count(0)
    expect(undo).to_be_disabled()
    assert save_document(page, tmp_path, 'bom-coverage-skip-undone.json')['drawing'] == drawing
