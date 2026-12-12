"""Navigate and repair a lost projected-edge dimension from the drawing report."""

import json
import re
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_view import saved_assembly_view
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_drawing_report_navigates_to_lost_edge_dimension_and_relinks(page, tmp_path):
    prepare(page)
    workspace(page)
    dimension_command = page.get_by_role('button', name='Размер ребра сборки', exact=True)
    expect(dimension_command).to_be_disabled()

    prepare(page)
    create_box(page, size=(2, 3, 4))
    fixture = save_document(page, tmp_path, 'edge-dimension-source.json')
    source = fixture['exactModel']['bodies'][0]
    source['visible'] = False
    fixture['assemblyInstances'] = [{
        'id': 'dimension-box', 'name': 'Корпус', 'sourceBodyId': source['id'],
        'position': [0, 0, 0], 'rotation': [0, 0, 0],
    }]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    fixture_file = tmp_path / 'assembly-for-edge-dimension.json'
    fixture_file.write_text(json.dumps(fixture, ensure_ascii=False), encoding='utf-8')
    open_native(fixture_file)
    workspace(page)
    page.get_by_role('button', name='Вид сборки', exact=True).click()
    dialog = page.get_by_role('dialog', name='Вид сборки', exact=True)
    dialog.get_by_label('Проекция', exact=True).select_option('front')
    dialog.get_by_label('Масштаб', exact=True).fill('2')
    dialog.get_by_role('button', name='Вставить', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(sheet(page).locator('[data-assembly-view="front"]')).to_have_count(1, timeout=120000)
    view = saved_assembly_view(save_document(page, tmp_path, 'edge-before-dimension.json'))

    def click_paper(x, y):
        client = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
            [x, y],
        )
        page.mouse.click(*client)

    expect(dimension_command).to_be_enabled()
    dimension_command.click()
    click_paper(view['x'] + 2, view['y'])
    click_paper(view['x'] + 2, view['y'] - 9)

    graphic = sheet(page).locator('[data-dimension-kind="aligned"]')
    expect(graphic).to_have_count(1)
    expect(graphic).to_have_attribute('data-dimension-value', '2')
    saved = save_document(page, tmp_path, 'assembly-edge-dimension.json')
    (dimension,) = [
        entity for current_sheet in saved['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('dimension', {}).get('assemblyEdge')
    ]

    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('[data-assembly-occurrence="dimension-box"]').get_by_role(
        'button', name='Изменить вхождение', exact=True,
    ).click()
    edit = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    edit.get_by_label('Поворот Z', exact=True).fill('90')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible()

    workspace(page)
    expect(graphic).to_have_attribute('data-dimension-value', '2')
    sheet(page).locator(f'[data-drawing-id="{view["id"]}"]').press('Space')
    page.get_by_role('button', name='Обновить вид сборки', exact=True).click()
    expect(page.get_by_text('Обновлён вид сборки', exact=False)).to_be_visible(timeout=120000)
    error = sheet(page).locator(f'[data-drawing-id="{dimension["id"]}"] [data-dimension-error]')
    expect(error).to_have_count(1)
    expect(graphic).to_have_count(0)

    stale = save_document(page, tmp_path, 'assembly-lost-edge.json')
    target_sheet = stale['drawing']['activeSheetId']
    stale['drawing']['sheets'].append({
        **stale['drawing']['sheets'][0], 'id': 'other-sheet', 'name': 'Пустой лист', 'entities': [],
    })
    stale['drawing']['activeSheetId'] = 'other-sheet'
    file_path = tmp_path / 'assembly-lost-edge-cross-sheet.json'
    file_path.write_text(json.dumps(stale, ensure_ascii=False), encoding='utf-8')
    open_native(file_path)
    workspace(page)
    expect(sheet(page)).to_have_attribute('data-sheet-id', 'other-sheet')
    expect(error).to_have_count(0)

    report = page.get_by_role('region', name='Проверка чертежа', exact=True)
    check = report.get_by_role('button', name='Проверить чертёж', exact=True)
    check.click()
    issue = report.locator('li[data-diagnostic-code="broken-assembly-edge-dimension"]')
    goto = issue.get_by_role('button', name=re.compile(r'^Размер ребра сборки:'))
    fix = issue.get_by_role('button', name='Перепривязать размер ребра', exact=True)
    expect(issue).to_have_count(1)
    goto.click()
    expect(sheet(page)).to_have_attribute('data-sheet-id', target_sheet)
    glyph = sheet(page).locator(f'[data-drawing-id="{dimension["id"]}"]')
    expect(glyph).to_have_attribute('aria-pressed', 'true')
    expect(error).to_have_count(1)

    page.get_by_label('Лист чертежа', exact=True).select_option(value='other-sheet')
    expect(sheet(page)).to_have_attribute('data-sheet-id', 'other-sheet')
    check.click()
    fix.click()
    expect(sheet(page)).to_have_attribute('data-sheet-id', target_sheet)
    expect(glyph).to_have_attribute('aria-pressed', 'true')
    # The sheet change renders before the relink effect enables paper clicks
    # and inserts the placement prompt above the sheet.
    expect(page.get_by_text('Укажите новое видимое ребро', exact=False)).to_be_visible()
    click_paper(view['x'] + 3, view['y'])
    expect(error).to_have_count(0)
    expect(glyph.locator('[data-dimension-kind="aligned"]')).to_have_attribute(
        'data-dimension-value', '3',
    )
    expect(issue).to_have_count(0)
