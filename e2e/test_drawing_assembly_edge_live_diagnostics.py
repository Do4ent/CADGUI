"""Track loss and repair of an assembly edge in an already-open report."""

import json
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_view import saved_assembly_view
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_open_drawing_report_tracks_new_lost_edge_undo_redo_and_repair(page, tmp_path):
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
    report = page.get_by_role('region', name='Проверка чертежа', exact=True)
    report.get_by_role('button', name='Проверить чертёж', exact=True).click()
    issue = report.locator('li[data-diagnostic-code="broken-assembly-edge-dimension"]')
    expect(issue).to_have_count(0)

    view_node = sheet(page).locator(f'[data-drawing-id="{view["id"]}"]')
    view_node.press('Space')
    page.get_by_role('button', name='Настроить вид сборки', exact=True).click()
    dialog.get_by_label('Проекция', exact=True).select_option(value='right')
    dialog.get_by_role('button', name='Применить', exact=True).click()
    expect(view_node.locator('[data-assembly-view="right"]')).to_have_count(1, timeout=120000)
    error = sheet(page).locator('[data-dimension-error]')
    expect(error).to_have_count(1)
    expect(issue).to_have_count(1)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(view_node.locator('[data-assembly-view="front"]')).to_have_count(1)
    expect(graphic).to_have_attribute('data-dimension-value', '2')
    expect(issue).to_have_count(0)

    page.keyboard.press('Control+y')
    expect(view_node.locator('[data-assembly-view="right"]')).to_have_count(1)
    expect(error).to_have_count(1)
    expect(issue).to_have_count(1)
    issue.get_by_role('button', name='Перепривязать размер ребра', exact=True).click()
    click_paper(view['x'] + 4, view['y'])
    expect(graphic).to_have_attribute('data-dimension-value', '4')
    expect(error).to_have_count(0)
    expect(issue).to_have_count(0)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(error).to_have_count(1)
    expect(issue).to_have_count(1)
    page.keyboard.press('Control+y')
    expect(graphic).to_have_attribute('data-dimension-value', '4')
    expect(issue).to_have_count(0)

    view_node.press('Space')
    page.get_by_role('button', name='Удалить текст', exact=True).click()
    expect(view_node).to_have_count(0)
    expect(issue).to_have_count(1)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(view_node).to_have_count(1)
    expect(graphic).to_have_attribute('data-dimension-value', '4')
    expect(issue).to_have_count(0)
