"""Preserve solid and dashed hidden lines through drawing, export, and reopen."""

import json
from xml.etree import ElementTree

from playwright.sync_api import expect

from test_drawing import save_document, sheet, workspace
from test_drawing_assembly_hidden_edges import covers_horizontal_x
from test_drawing_assembly_view import saved_assembly_view
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_assembly_hidden_edges_dashed_export_mode_switch_and_reopen(page, tmp_path):
    prepare(page)
    create_box(page, size=(8, 4, 2))
    create_box(page, size=(3, 6, 2))
    fixture = save_document(page, tmp_path, 'dashed-source.json')
    fixture['assemblyInstances'] = []
    for body, part, location in zip(
        fixture['exactModel']['bodies'], ('back', 'cover'), ([0, 0, 0], [3, -1, 8]), strict=True,
    ):
        body['visible'] = False
        fixture['assemblyInstances'].append(
            {'id': part, 'name': part, 'sourceBodyId': body['id'], 'position': location, 'rotation': [0, 0, 0]},
        )
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    file_input = page.get_by_label('Импорт документа JSON', exact=True)

    def open_native(path):
        count = tabs.count()
        file_input.set_input_files(str(path))
        expect(tabs).to_have_count(count + 1, timeout=120000)

    fixture_file = tmp_path / 'assembly-for-dashed-edges.json'
    fixture_file.write_text(json.dumps(fixture, ensure_ascii=False), encoding='utf-8')
    open_native(fixture_file)
    workspace(page)
    page.get_by_role('button', name='Вид сборки', exact=True).click()
    dialog = page.get_by_role('dialog', name='Вид сборки', exact=True)
    dashed_toggle = dialog.get_by_label('Показывать скрытые рёбра штрихом', exact=True)
    hide_toggle = dialog.get_by_label('Скрывать перекрытые рёбра', exact=True)
    dialog.get_by_label('Проекция', exact=True).select_option('front')
    dashed_toggle.check()
    expect(hide_toggle).not_to_be_checked()
    dialog.get_by_role('button', name='Вставить', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    hidden = sheet(page).locator('[data-assembly-view-hidden]')
    expect(hidden).to_have_count(1, timeout=120000)
    expect(hidden).to_have_attribute('stroke-dasharray', '2 1')

    saved = save_document(page, tmp_path, 'dashed-native.json')
    assert saved['schemaVersion'] == 27
    view = saved_assembly_view(saved)
    # The back edge at Y=0 appears at paper Y=5. Its centre is behind the cover.
    assert covers_horizontal_x(view, 1, 5)
    assert not covers_horizontal_x(view, 4.5, 5)
    assert covers_horizontal_x(view, 7, 5)
    hidden_view = {'assemblyView': {'paths': view['assemblyView']['hiddenPaths']}}
    assert covers_horizontal_x(hidden_view, 4.5, 5)
    assert not covers_horizontal_x(hidden_view, 1, 5)

    with page.expect_download() as exported:
        page.get_by_role('button', name='Экспорт SVG', exact=True).click()
    svg_file = tmp_path / 'dashed-edges.svg'
    exported.value.save_as(svg_file)
    svg = ElementTree.parse(svg_file)
    exported_hidden = [element for element in svg.iter() if 'data-assembly-view-hidden' in element.attrib]
    assert len(exported_hidden) == 1
    assert exported_hidden[0].get('stroke-dasharray') == '2 1'
    assert exported_hidden[0].get('d') == hidden.get_attribute('d')

    selected_view = sheet(page).locator(f'[data-drawing-id="{view["id"]}"]')
    selected_view.press('Space')
    page.get_by_role('button', name='Настроить вид сборки', exact=True).click()
    expect(dashed_toggle).to_be_checked()
    hide_toggle.check()
    expect(dashed_toggle).not_to_be_checked()
    dialog.get_by_role('button', name='Применить', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(hidden).to_have_count(0, timeout=120000)
    filtered = saved_assembly_view(save_document(page, tmp_path, 'dashed-switched-to-hide.json'))
    assert filtered['id'] == view['id']
    assert (filtered['x'], filtered['y']) == (view['x'], view['y'])
    assert 'hiddenPaths' not in filtered['assemblyView']
    assert filtered['assemblyView']['hideOccluded'] is True
    assert filtered['assemblyView']['paths'] == view['assemblyView']['paths']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(hidden).to_have_count(1)
    assert saved_assembly_view(save_document(page, tmp_path, 'dashed-mode-restored.json')) == view

    open_native(tmp_path / 'dashed-native.json')
    workspace(page)
    expect(hidden).to_have_attribute('stroke-dasharray', '2 1')
    assert saved_assembly_view(save_document(page, tmp_path, 'dashed-native-reopened.json')) == view
