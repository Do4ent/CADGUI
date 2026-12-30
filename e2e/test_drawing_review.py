"""Review regressions for drawing links, DXF preflight and imported entities."""
import json
import pytest
from playwright.sync_api import expect
from test_regression import browser, page
from test_drawing import workspace, sheet, entities, command_dialog, save_document
from test_drawing_assembly_view import projected_extent
from test_kernel import create_box, prepare


def import_drawing(page, drawing):
    page.get_by_role('button', name='Импорт чертежа JSON', exact=True).click()
    page.get_by_label('Файл инструментария чертежа', exact=True).set_input_files({
        'name': 'review-drawing.json', 'mimeType': 'application/json',
        'buffer': json.dumps(drawing).encode(),
    })


def line_drawing(page, tmp_path):
    page.locator('.drawing-toolbar').get_by_role('button', name='Опорная линия', exact=True).click()
    drawing = save_document(page, tmp_path)['drawing']
    return drawing, drawing['sheets'][0]['entities'][0]


def test_balloon_leader_add_remove_preserves_symbol_number(page, tmp_path):
    workspace(page)
    dialog = command_dialog(page, 'TXT-056')
    dialog.get_by_label('Номер позиции', exact=True).fill('17')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    graphic = entities(page).last.locator('[data-annotation-type="balloon"]')
    expect(graphic).to_contain_text('17')
    branch = command_dialog(page, 'TXT-051')
    branch.get_by_label('Действие ветви', exact=True).select_option('add')
    branch.get_by_label('X', exact=True).fill('10')
    branch.get_by_label('Y', exact=True).fill('10')
    branch.get_by_role('button', name='ОК', exact=True).click()
    expect(graphic).to_contain_text('17')
    added = save_document(page, tmp_path, 'with-leader.json')['drawing']['sheets'][0]['entities'][-1]
    assert added['kind'] == 'symbol'
    assert added['annotation']['number'] == '17'
    assert len(added['leaders']) == 1
    branch = command_dialog(page, 'TXT-051')
    branch.get_by_label('Действие ветви', exact=True).select_option('remove')
    branch.get_by_role('button', name='ОК', exact=True).click()
    expect(graphic).to_contain_text('17')
    removed = save_document(page, tmp_path, 'without-leader.json')['drawing']['sheets'][0]['entities'][-1]
    assert removed['kind'] == 'symbol'
    assert removed['annotation']['number'] == '17'
    assert not removed['leaders']


def test_imported_negative_local_line_can_be_box_selected_at_its_visible_geometry(page, tmp_path):
    workspace(page)
    drawing, line = line_drawing(page, tmp_path)
    line.update(x=120, y=100)
    line['geometry']['points'] = [[-80, -40], [-20, -10]]
    import_drawing(page, drawing)
    target = sheet(page).locator(f'[data-drawing-id="{line["id"]}"]')
    expect(target).to_have_attribute('aria-pressed', 'false')
    points = sheet(page).evaluate('(svg) => [[30,50],[80,80]].map(([x,y]) => { const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return {x:p.x,y:p.y}; })')
    page.mouse.move(points[0]['x'], points[0]['y'])
    page.mouse.down()
    page.mouse.move(points[1]['x'], points[1]['y'], steps=8)
    page.mouse.up()
    expect(target).to_have_attribute('aria-pressed', 'true')
    page.get_by_role('button', name='Размер линии', exact=True).click()
    expect(entities(page)).to_have_count(2)
    saved = save_document(page, tmp_path, 'negative-line-dimension.json')['drawing']
    dimension = saved['sheets'][0]['entities'][-1]
    assert dimension['annotation']['sourceId'] == line['id']
    assert saved['sheets'][0]['entities'][0]['geometry']['points'] == [[-80, -40], [-20, -10]]


@pytest.mark.parametrize('points', [[], None, [[0, 0], [0, 0]]], ids=['empty', 'omitted', 'zero-length'])
def test_invalid_imported_line_dimension_reports_inline_error_and_ui_recovers(page, tmp_path, points):
    workspace(page)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    drawing, line = line_drawing(page, tmp_path)
    if points is None:
        del line['geometry']['points']
    else:
        line['geometry']['points'] = points
    import_drawing(page, drawing)
    target = sheet(page).locator(f'[data-drawing-id="{line["id"]}"]')
    expect(target).to_have_attribute('aria-pressed', 'false')
    target.locator('[data-drawing-ui="true"]').click()
    page.get_by_role('button', name='Размер линии', exact=True).click()
    error = page.get_by_role('alert')
    expect(error).to_contain_text('ненулевой длины' if points else 'две точки')
    expect(entities(page)).to_have_count(1)
    assert not errors
    page.locator('.drawing-toolbar').get_by_role('button', name='Опорная линия', exact=True).click()
    page.get_by_role('button', name='Размер линии', exact=True).click()
    expect(entities(page)).to_have_count(3)
    expect(entities(page).last.locator('[data-annotation-type="dimension"]')).to_contain_text('100')
    assert not errors


@pytest.mark.parametrize('layout', ['horizontal', 'vertical', 'arc'])
def test_imported_rich_run_uses_explicit_font_fallback_in_actual_svg(page, tmp_path, layout):
    workspace(page)
    drawing, entity = line_drawing(page, tmp_path)
    entity['kind'] = 'text'
    del entity['geometry']
    entity['paragraphs'] = [{'runs': [{'text': 'Mapped', 'format': {'fontFamily': 'MissingFont'}}]}]
    drawing['properties']['fontFallback:MissingFont'] = 'DejaVu Sans'
    if layout == 'vertical':
        entity['overrides']['writingMode'] = 'vertical'
    elif layout == 'arc':
        entity['arc'] = {'radius': 30, 'startAngle': 0, 'clockwise': True, 'inside': False}
    import_drawing(page, drawing)
    mapped = entities(page).last.locator('tspan').filter(has_text='Mapped').first
    expect(mapped).to_have_attribute('font-family', 'DejaVu Sans')
    expect(sheet(page)).to_contain_text('Mapped')


def test_review_refreshes_linked_views_across_sheets_and_reports_exchange_losses(page, tmp_path):
    prepare(page)
    create_box(page, size=(2, 3, 4))
    workspace(page)
    page.locator('.drawing-toolbar').get_by_role('button', name='Опорная линия', exact=True).click()
    source = save_document(page, tmp_path, 'review-source.json')
    body = source['exactModel']['bodies'][0]
    body['visible'] = False
    source['assemblyInstances'] = [{
        'id': 'review-box', 'name': 'Корпус', 'sourceBodyId': body['id'],
        'position': [0, 0, 0], 'rotation': [0, 0, 0],
    }]
    original_sheet_id = source['drawing']['activeSheetId']
    nonprinting_line = source['drawing']['sheets'][0]['entities'][0]
    nonprinting_line['overrides']['printable'] = False
    source_file = tmp_path / 'review-assembly.json'
    source_file.write_text(json.dumps(source, ensure_ascii=False), encoding='utf-8')
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(source_file))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    workspace(page)

    def insert_view(orientation):
        page.get_by_role('button', name='Вид сборки', exact=True).click()
        dialog = page.get_by_role('dialog', name='Вид сборки', exact=True)
        dialog.get_by_label('Проекция', exact=True).select_option(orientation)
        dialog.get_by_label('Масштаб', exact=True).fill('2')
        dialog.get_by_role('button', name='Вставить', exact=True).click()
        expect(sheet(page).locator(f'[data-assembly-view="{orientation}"]')).to_have_count(1, timeout=120000)

    def read_drawing(name):
        drawing = save_document(page, tmp_path, name)['drawing']
        views = {
            entity['assemblyView']['orientation']: entity
            for drawing_sheet in drawing['sheets']
            for entity in drawing_sheet['entities']
            if entity.get('assemblyView')
        }
        return drawing, views

    insert_view('front')
    _, front_only = read_drawing('review-front.json')
    front = front_only['front']
    page.get_by_role('button', name='Размер ребра сборки', exact=True).click()

    def click_paper(x, y):
        client = sheet(page).evaluate(
            '(svg,[x,y]) => {const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()); return [p.x,p.y]}',
            [x, y],
        )
        page.mouse.click(*client)

    click_paper(front['x'] + 2, front['y'])
    click_paper(front['x'] + 2, front['y'] - 9)
    graphic = sheet(page).locator('[data-dimension-kind="aligned"]')
    expect(graphic).to_have_attribute('data-dimension-value', '2')

    page.get_by_role('button', name='Добавить лист', exact=True).click()
    expect(sheet(page)).not_to_have_attribute('data-sheet-id', original_sheet_id)
    insert_view('right')
    page.get_by_label('Лист чертежа', exact=True).select_option(original_sheet_id)
    before, original_views = read_drawing('review-before.json')
    (dimension,) = [
        entity for entity in before['sheets'][0]['entities'] if entity.get('dimension', {}).get('assemblyEdge')
    ]
    assert projected_extent(original_views['front']) == pytest.approx([4, 6], abs=1e-6)
    assert projected_extent(original_views['right']) == pytest.approx([8, 6], abs=1e-6)

    expect(page.get_by_role('region', name='Проверка чертежа', exact=True)).to_have_count(1)
    tools = page.get_by_role('region', name='Связи и экспорт', exact=True)
    expect(tools.get_by_role('button')).to_have_count(3)
    lost_links = 'Найти потерянные привязки'
    preflight = 'Проверить потери при экспорте DXF'

    def open_review(name):
        page.get_by_role('button', name=name, exact=True).click()
        dialog = page.get_by_role('dialog', name=name, exact=True)
        expect(dialog).to_be_visible()
        return dialog

    def close_review(dialog):
        dialog.get_by_role('button', name='Закрыть', exact=True).click()
        expect(dialog).not_to_be_visible()

    dimension_row = f'li[data-entity-id="{dimension["id"]}"]'
    links_dialog = open_review(lost_links)
    expect(links_dialog.locator(dimension_row)).to_have_count(0)
    close_review(links_dialog)

    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('[data-assembly-occurrence="review-box"]').get_by_role(
        'button', name='Изменить вхождение', exact=True,
    ).click()
    occurrence_dialog = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    occurrence_dialog.get_by_label('Поворот Z', exact=True).fill('90')
    occurrence_dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(occurrence_dialog).not_to_be_visible()
    workspace(page)
    expect(graphic).to_have_attribute('data-dimension-value', '2')
    stale, _ = read_drawing('review-stale.json')
    assert stale == before

    page.get_by_role('button', name='Обновить связанные виды', exact=True).click()
    expect(page.get_by_text('Обновлено видов: 2', exact=False)).to_be_visible(timeout=120000)
    error = sheet(page).locator(f'[data-drawing-id="{dimension["id"]}"] [data-dimension-error]')
    expect(error).to_have_count(1)
    updated, refreshed_views = read_drawing('review-refreshed.json')
    assert projected_extent(refreshed_views['front']) == pytest.approx([6, 4], abs=1e-6)
    assert projected_extent(refreshed_views['right']) == pytest.approx([8, 4], abs=1e-6)
    for orientation, original in original_views.items():
        refreshed = refreshed_views[orientation]
        for field in ('id', 'x', 'y'):
            assert refreshed[field] == original[field]
    refreshed_dimension = next(entity for entity in updated['sheets'][0]['entities'] if entity['id'] == dimension['id'])
    assert refreshed_dimension == dimension

    links_dialog = open_review(lost_links)
    expect(links_dialog.locator(dimension_row)).to_contain_text('Размер ребра сборки')
    close_review(links_dialog)

    downloads = []
    def record_download(download):
        downloads.append(download)

    page.on('download', record_download)
    dxf_dialog = open_review(preflight)
    expect(dxf_dialog.locator(
        f'li[data-entity-id="{nonprinting_line["id"]}"][data-loss="omitted"]',
    )).to_contain_text('Опорная линия')
    expect(dxf_dialog.locator(
        f'li[data-entity-id="{front["id"]}"][data-loss="degraded"]',
    )).to_contain_text('Связь со сборкой теряется')
    close_review(dxf_dialog)
    assert not downloads
    page.remove_listener('download', record_download)
    reviewed, _ = read_drawing('review-after-preflight.json')
    assert reviewed == updated

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(graphic).to_have_attribute('data-dimension-value', '2')
    undone, _ = read_drawing('review-undo.json')
    assert undone == stale
    links_dialog = open_review(lost_links)
    expect(links_dialog.locator(dimension_row)).to_have_count(0)
    close_review(links_dialog)
