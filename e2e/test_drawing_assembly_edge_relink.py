"""Repair a stale projected-edge reference without replacing its dimension."""

import json
import math

import pytest
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_view import saved_assembly_view
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_relink_stale_assembly_edge_keeps_style_and_supports_undo(page, tmp_path):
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
    assert saved['schemaVersion'] == 27
    (dimension,) = [
        entity for current_sheet in saved['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('dimension', {}).get('assemblyEdge')
    ]
    reference = dimension['dimension']['assemblyEdge']
    assert reference['viewId'] == view['id']
    assert reference['orientation'] == 'front'
    assert math.dist(*reference['endpoints']) == pytest.approx(2)
    assert dimension['dimension']['refs'] == []

    dimension['dimension']['format']['prefix'] = 'L='
    dimension['dimension']['format']['suffix'] = ' мм'
    dimension['dimension']['style']['color'] = '#123456'
    styled = tmp_path / 'assembly-edge-dimension-styled.json'
    styled.write_text(json.dumps(saved, ensure_ascii=False), encoding='utf-8')
    open_native(styled)
    workspace(page)
    expect(graphic).to_have_attribute('data-dimension-value', '2')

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

    dimension_entity = sheet(page).locator(f'[data-drawing-id="{dimension["id"]}"]')
    dimension_entity.press('Space')
    relink = page.get_by_role('button', name='Перепривязать размер ребра', exact=True)
    expect(relink).to_be_enabled()
    before = save_document(page, tmp_path, 'assembly-edge-before-relink.json')
    relink.click()
    page.keyboard.press('Escape')
    expect(error).to_have_count(1)
    assert save_document(page, tmp_path, 'assembly-edge-relink-cancelled.json')['drawing'] == before['drawing']

    relink.click()
    click_paper(view['x'] + 3, view['y'])
    expect(error).to_have_count(0)
    expect(dimension_entity.locator('[data-dimension-kind="aligned"]')).to_have_attribute(
        'data-dimension-value', '3',
    )
    expect(dimension_entity).to_contain_text('L=3')

    fixed = save_document(page, tmp_path, 'assembly-edge-relinked.json')
    (fixed_dimension,) = [
        entity for current_sheet in fixed['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('dimension', {}).get('assemblyEdge')
    ]
    assert fixed_dimension['id'] == dimension['id']
    fixed_definition = fixed_dimension['dimension']
    for key in ('style', 'format', 'offset'):
        assert fixed_definition[key] == dimension['dimension'][key]
    assert fixed_definition['assemblyEdge']['viewId'] == view['id']
    assert math.dist(*fixed_definition['assemblyEdge']['endpoints']) == pytest.approx(3)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(error).to_have_count(1)
    assert save_document(page, tmp_path, 'assembly-edge-relink-undo.json')['drawing'] == before['drawing']

    open_native(tmp_path / 'assembly-edge-relinked.json')
    workspace(page)
    expect(dimension_entity.locator('[data-dimension-kind="aligned"]')).to_have_attribute(
        'data-dimension-value', '3',
    )
    assert save_document(page, tmp_path, 'assembly-edge-relink-reopened.json')['drawing'] == fixed['drawing']
