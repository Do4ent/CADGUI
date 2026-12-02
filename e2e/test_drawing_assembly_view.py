"""Exact occurrence geometry projects to an editable drawing snapshot."""

import json

import pytest
from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def saved_assembly_view(document):
    (view,) = [
        entity for current_sheet in document['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('assemblyView')
    ]
    return view


def projected_extent(view):
    points = [point for path in view['assemblyView']['paths'] for point in path]
    return [max(point[axis] for point in points) - min(point[axis] for point in points) for axis in range(2)]


def test_draw_exact_assembly_view_refresh_after_occurrence_motion(page, tmp_path):
    prepare(page)
    workspace(page)
    insert = page.get_by_role('button', name='Вид сборки', exact=True)
    refresh = page.get_by_role('button', name='Обновить вид сборки', exact=True)
    expect(insert).to_be_disabled()
    expect(refresh).to_be_disabled()

    prepare(page)
    create_box(page, size=(2, 3, 4))
    source_doc = save_document(page, tmp_path, 'projection-source.json')
    source = source_doc['exactModel']['bodies'][0]
    source['visible'] = False
    source_doc['assemblyInstances'] = [
        {'id': 'projection-fixed', 'sourceBodyId': source['id'], 'name': 'Опора',
         'position': [0, 0, 0], 'rotation': [0, 0, 0]},
        {'id': 'projection-moving', 'sourceBodyId': source['id'], 'name': 'Подвижная деталь',
         'position': [20, 0, 0], 'rotation': [0, 0, 90]},
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    source_file = tmp_path / 'assembly-for-drawing-view.json'
    source_file.write_text(json.dumps(source_doc, ensure_ascii=False), encoding='utf-8')
    open_native(source_file)
    workspace(page)
    expect(insert).to_be_enabled()
    insert.click()
    dialog = page.get_by_role('dialog', name='Вид сборки', exact=True)
    dialog.get_by_label('Проекция', exact=True).select_option('front')
    dialog.get_by_label('Масштаб', exact=True).fill('2')
    dialog.get_by_role('button', name='Вставить', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(sheet(page).locator('[data-drawing-id]')).to_have_count(1, timeout=120000)

    original = save_document(page, tmp_path, 'projection-original.json')
    original_view = saved_assembly_view(original)
    assert original['schemaVersion'] == 26
    assert original_view['assemblyView']['orientation'] == 'front'
    assert original_view['assemblyView']['scale'] == 2
    # Front view (XY) of stationary width 2 and rotated box [17,20] spans [0,20].
    assert projected_extent(original_view) == pytest.approx([40, 6], abs=1e-6)

    page.get_by_role('button', name='Сборка', exact=True).click()
    occurrence = page.locator('[data-assembly-occurrence="projection-moving"]')
    occurrence.get_by_role('button', name='Изменить вхождение', exact=True).click()
    edit = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    edit.get_by_label('Смещение X', exact=True).fill('30')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible()

    workspace(page)
    view = sheet(page).locator(f'[data-drawing-id="{original_view["id"]}"]')
    expect(view).to_have_count(1)
    assert saved_assembly_view(save_document(page, tmp_path, 'projection-stale.json')) == original_view
    view.press('Space')
    expect(refresh).to_be_enabled()
    refresh.click()
    # The asynchronous rebuild preserves the selected entity and its anchor.
    expect(page.get_by_text('Обновлён вид сборки', exact=False)).to_be_visible(timeout=120000)
    expect(refresh).to_be_enabled()
    refreshed = save_document(page, tmp_path, 'projection-refreshed.json')
    refreshed_view = saved_assembly_view(refreshed)
    assert refreshed_view['id'] == original_view['id']
    assert (refreshed_view['x'], refreshed_view['y']) == (original_view['x'], original_view['y'])
    assert projected_extent(refreshed_view) == pytest.approx([60, 6], abs=1e-6)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert saved_assembly_view(save_document(page, tmp_path, 'projection-undo.json')) == original_view

    open_native(tmp_path / 'projection-refreshed.json')
    workspace(page)
    expect(view).to_have_count(1)
    assert saved_assembly_view(save_document(page, tmp_path, 'projection-reopened.json')) == refreshed_view
