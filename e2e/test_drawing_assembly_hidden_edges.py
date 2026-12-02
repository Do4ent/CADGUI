"""Compare full and occlusion-filtered assembly drawing snapshots in Chromium."""

import json
import math
from xml.etree import ElementTree

from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_kernel import create_box, prepare
from test_regression import browser, page


def covers_horizontal_x(view, x, y):
    return any(
        math.isclose(a[1], y, abs_tol=1e-5)
        and math.isclose(b[1], y, abs_tol=1e-5)
        and min(a[0], b[0]) < x < max(a[0], b[0])
        for a, b in view['assemblyView']['paths']
    )


def test_assembly_view_hidden_edges_split_and_refresh(page, tmp_path):
    prepare(page)
    create_box(page, size=(8, 4, 2))
    create_box(page, size=(3, 6, 2))
    create_box(page, size=(2, 2, 2))
    fixture = save_document(page, tmp_path, 'occlusion-source.json')
    parts = [
        ('back', [0, 0, 0]),
        ('cover', [3, -1, 8]),
        ('fully-hidden', [3.5, 1, 4]),
    ]
    for body in fixture['exactModel']['bodies']:
        body['visible'] = False
    # Body rows and exports preserve creation order.
    fixture['assemblyInstances'] = [
        {'id': part, 'name': part, 'sourceBodyId': body['id'],
         'position': position, 'rotation': [0, 0, 0]}
        for (part, position), body in zip(parts, fixture['exactModel']['bodies'], strict=True)
    ]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    fixture_file = tmp_path / 'assembly-for-occlusion.json'
    fixture_file.write_text(json.dumps(fixture, ensure_ascii=False), encoding='utf-8')
    open_native(fixture_file)
    workspace(page)

    def insert(hide_occluded, expected_count):
        page.get_by_role('button', name='Вид сборки', exact=True).click()
        dialog = page.get_by_role('dialog', name='Вид сборки', exact=True)
        dialog.get_by_label('Проекция', exact=True).select_option('front')
        checkbox = dialog.get_by_label('Скрывать перекрытые рёбра', exact=True)
        expect(checkbox).not_to_be_checked()
        if hide_occluded:
            checkbox.check()
        dialog.get_by_role('button', name='Вставить', exact=True).click()
        expect(dialog).not_to_be_visible(timeout=120000)
        expect(sheet(page).locator('[data-assembly-view="front"]')).to_have_count(
            expected_count, timeout=120000,
        )

    insert(False, 1)
    insert(True, 2)
    originals = save_document(page, tmp_path, 'occlusion-original.json')
    assert originals['schemaVersion'] == 27
    all_edges, filtered = [
        entity for current_sheet in originals['drawing']['sheets'] for entity in current_sheet['entities']
        if entity.get('assemblyView')
    ]
    assert 'hideOccluded' not in all_edges['assemblyView']
    assert filtered['assemblyView']['hideOccluded'] is True
    # World top bound at Y=5 makes the rear box's bottom paper Y=5.
    assert covers_horizontal_x(all_edges, 4.5, 5)
    assert covers_horizontal_x(filtered, 1, 5)
    assert not covers_horizontal_x(filtered, 4.5, 5)
    assert covers_horizontal_x(filtered, 7, 5)
    # The small box's bottom edge projects to paper Y=4 entirely behind the cover.
    assert covers_horizontal_x(all_edges, 4.5, 4)
    assert not covers_horizontal_x(filtered, 4.5, 4)

    with page.expect_download() as exported:
        page.get_by_role('button', name='Экспорт SVG', exact=True).click()
    svg_file = tmp_path / 'occlusion.svg'
    exported.value.save_as(svg_file)
    svg = ElementTree.parse(svg_file)
    rendered = sheet(page).locator(f'[data-drawing-id="{filtered["id"]}"] [data-assembly-view]')
    rendered_path = rendered.get_attribute('d')
    assert rendered_path
    assert rendered_path in [element.get('d') for element in svg.iter() if element.get('data-assembly-view') == 'front']

    page.get_by_role('button', name='Сборка', exact=True).click()
    cover = page.locator('[data-assembly-occurrence="cover"]')
    cover.get_by_role('button', name='Изменить вхождение', exact=True).click()
    edit = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    edit.get_by_label('Смещение X', exact=True).fill('10')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible()

    workspace(page)
    selected_view = sheet(page).locator(f'[data-drawing-id="{filtered["id"]}"]')
    selected_view.press('Space')
    page.get_by_role('button', name='Обновить вид сборки', exact=True).click()
    expect(page.get_by_text('Обновлён вид сборки', exact=False)).to_be_visible(timeout=120000)
    changed = save_document(page, tmp_path, 'occlusion-refreshed.json')
    by_id = {entity['id']: entity for current_sheet in changed['drawing']['sheets']
             for entity in current_sheet['entities']}
    refreshed = by_id[filtered['id']]
    assert refreshed['assemblyView']['hideOccluded'] is True
    assert by_id[all_edges['id']] == all_edges
    assert covers_horizontal_x(refreshed, 4.5, 5)
    assert covers_horizontal_x(refreshed, 4.5, 4)

    open_native(tmp_path / 'occlusion-refreshed.json')
    workspace(page)
    expect(rendered).to_have_count(1)
    drawing_after_reopen = save_document(page, tmp_path, 'occlusion-reopened.json')['drawing']
    assert drawing_after_reopen == changed['drawing']

    legacy = json.loads(json.dumps(originals))
    legacy['schemaVersion'] = 24
    for current_sheet in legacy['drawing']['sheets']:
        current_sheet['entities'] = [
            entity for entity in current_sheet['entities'] if entity['id'] != filtered['id']
        ]
    legacy_file = tmp_path / 'occlusion-legacy-v24.json'
    legacy_file.write_text(json.dumps(legacy, ensure_ascii=False), encoding='utf-8')
    open_native(legacy_file)
    workspace(page)
    expect(sheet(page).locator('[data-assembly-view="front"]')).to_have_count(1)
    reopened_legacy = save_document(page, tmp_path, 'occlusion-legacy-reopened.json')
    assert reopened_legacy['drawing']['sheets'][0]['entities'] == [all_edges]
