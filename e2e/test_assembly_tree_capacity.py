"""Exercise both assembly document limits with one shared exact body."""

import json

from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_full_capacity_tree_search_and_round_trip(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page)
    doc = save_document(page, tmp_path, 'source.json')
    source = doc['exactModel']['bodies'][0]['id']
    groups = [
        dict(id=f'group-{i}', name=f'Узел {i}', position=[i % 10 * 20, i // 10 * 20, 0], rotation=[0, 0, 0])
        for i in range(100)
    ]
    parts = [
        dict(id=f'part-{i}', parentId=g['id'], sourceBodyId=source, name=f'Втулка {i}',
             designation=f'ДЕТ-{i:03}', position=[0, 0, 0], rotation=[0, 0, 0])
        for i, g in enumerate(groups)
    ]
    doc.update(schemaVersion=60, assemblyGroups=groups, assemblyInstances=parts)
    fixture = tmp_path / 'capacity.json'
    fixture.write_text(json.dumps(doc), encoding='utf-8')
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(fixture))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    page.get_by_role('button', name='Сборка', exact=True).click()
    tree = page.get_by_role('tree', name='Компоненты модели')
    rows = tree.locator('[data-occurrence-id]')
    expect(rows).to_have_count(100, timeout=120000)
    expect(tree.locator('[data-group-id]')).to_have_count(100)
    actions = page.get_by_role('group', name='Управление группами дерева сборки')
    actions.get_by_role('button', name='Свернуть всё').click()
    expect(rows).to_have_count(0)
    search = page.get_by_placeholder('Фильтр компонентов')
    search.fill('дет-099')
    expect(rows).to_have_count(1)
    expect(rows).to_have_attribute('data-occurrence-id', 'part-99')
    expect(tree.locator('[data-group-id]')).to_have_attribute('data-group-id', 'group-99')
    search.clear()
    expect(rows).to_have_count(0)
    actions.get_by_role('button', name='Развернуть всё').click()
    expect(rows).to_have_count(100)
    saved = save_document(page, tmp_path, 'capacity-saved.json')
    assert saved['assemblyGroups'] == groups
    assert saved['assemblyInstances'] == parts
