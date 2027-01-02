"""The assembly model tree shows exact occurrences and their group hierarchy."""

import re

from playwright.sync_api import expect

from test_assembly_groups import add_subassembly
from test_assembly_instances import add_occurrence
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page, reload_editor
from test_selection import command


def test_assembly_model_tree_occurrences_visibility_selection_and_filter(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page)
    source = save_document(page, tmp_path, 'model-tree-source.json')['exactModel']
    source_id = source['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    parent_name = 'Привод'
    child_name = 'Редуктор'
    parent_id = add_subassembly(page, parent_name, [0, 0, 0])
    child_id = add_subassembly(page, child_name, [2, 0, 0], parent_id)
    root_names = ('Корпус', 'Крышка')
    nested_name = 'Выходной вал'
    for index, name in enumerate((*root_names, nested_name)):
        add_occurrence(page, source_id, name, [index * 8, 0, 0], [0, 0, 0])

    saved = save_document(page, tmp_path, 'model-tree-occurrences.json')
    occurrence_ids = {item['name']: item['id'] for item in saved['assemblyInstances']}
    nested_id = occurrence_ids[nested_name]
    properties_row = page.locator(f'[data-assembly-occurrence="{nested_id}"]')
    properties_row.get_by_role('button', name='Изменить вхождение', exact=True).click()
    dialog = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    dialog.get_by_label('Родительская подсборка', exact=True).select_option(child_id)
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()
    saved = save_document(page, tmp_path, 'model-tree-nested.json')

    tree = page.get_by_role('tree', name='Компоненты модели', exact=True)
    rows = tree.locator('[role="treeitem"][data-occurrence-id]')
    expect(rows).to_have_count(3)
    for name, occurrence_id in occurrence_ids.items():
        row = tree.locator(f'[role="treeitem"][data-occurrence-id="{occurrence_id}"]')
        expect(row.get_by_text(name, exact=True)).to_be_visible()
        expect(row.get_by_title('Скрыть', exact=True)).to_be_visible()

    footer = page.locator('[role="tree"] + .pane-footer')
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))
    nested_row = tree.locator(f'[role="treeitem"][data-occurrence-id="{nested_id}"]')
    expect(nested_row).to_have_attribute('aria-selected', 'false')
    nested_row.get_by_text(nested_name, exact=True).click()
    expect(nested_row).to_have_attribute('aria-selected', 'true')
    marker = page.locator(f'[data-assembly-instance="{nested_id}"]').first
    expect(marker).to_have_attribute('data-occurrence-selected', 'true', timeout=120000)
    nested_row.get_by_title('Скрыть', exact=True).click()
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*2\b'))
    expect(marker).to_have_attribute('data-occurrence-visible', 'false')
    nested_row.get_by_title('Показать', exact=True).click()
    expect(nested_row.get_by_title('Скрыть', exact=True)).to_be_visible()
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))

    expect(marker).to_have_attribute('data-occurrence-visible', 'true')
    component_filter = page.get_by_placeholder('Фильтр компонентов', exact=True)
    component_filter.fill('ВЫХОДНОЙ')
    expect(rows).to_have_count(1)
    expect(nested_row).to_be_visible()
    expect(tree.get_by_text(parent_name, exact=True)).to_be_visible()
    expect(tree.get_by_text(child_name, exact=True)).to_be_visible()
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))
    component_filter.clear()
    expect(rows).to_have_count(3)

    nested_row.press('End')
    expect(rows.last).to_be_focused()
    expect(rows.last).to_have_attribute('aria-selected', 'true')
    rows.last.press('Home')
    parent = tree.get_by_role('treeitem', name=parent_name, exact=True)
    child = tree.get_by_role('treeitem', name=child_name, exact=True)
    expect(parent).to_be_focused()
    parent.press('ArrowDown')
    expect(child).to_be_focused()
    child.press('ArrowDown')
    expect(nested_row).to_be_focused()
    expect(nested_row).to_have_attribute('aria-selected', 'true')
    nested_row.get_by_title('Скрыть', exact=True).click()
    command(page, 'Показать всё')
    expect(marker).to_have_attribute('data-occurrence-visible', 'true')
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))
    restored = save_document(page, tmp_path, 'model-tree-restored.json')
    assert restored['assemblyInstances'] == saved['assemblyInstances']
    assert restored['assemblyGroups'] == saved['assemblyGroups']

    sibling_name = 'Опора'
    sibling_id = add_subassembly(page, sibling_name, [0, 2, 0], parent_id)
    sibling_occurrence_id = occurrence_ids[root_names[0]]
    sibling_properties = page.locator(f'[data-assembly-occurrence="{sibling_occurrence_id}"]')
    sibling_properties.get_by_role('button', name='Изменить вхождение', exact=True).click()
    dialog.get_by_label('Родительская подсборка', exact=True).select_option(sibling_id)
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()

    sibling = tree.get_by_role('treeitem', name=sibling_name, exact=True)
    sibling_occurrence = tree.locator(f'[role="treeitem"][data-occurrence-id="{sibling_occurrence_id}"]')
    expect(sibling).to_have_attribute('aria-expanded', 'true')
    expect(sibling_occurrence).to_be_visible()
    nested_row.get_by_text(nested_name, exact=True).click()
    child.press('Enter')
    expect(child).to_have_attribute('aria-expanded', 'false')
    expect(nested_row).to_be_hidden()
    expect(sibling_occurrence).to_be_visible()
    sibling.press('ArrowLeft')
    expect(sibling).to_have_attribute('aria-expanded', 'false')
    expect(rows).to_have_count(1)
    expect(marker).to_have_attribute('data-occurrence-selected', 'true')
    expect(marker).to_have_attribute('data-occurrence-visible', 'true')
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))

    parent.press('ArrowLeft')
    expect(parent).to_have_attribute('aria-expanded', 'false')
    expect(child).to_be_hidden()
    expect(sibling).to_be_hidden()
    component_filter.fill('ВЫХОДНОЙ')
    expect(parent).to_have_attribute('aria-expanded', 'true')
    expect(child).to_have_attribute('aria-expanded', 'true')
    expect(sibling).to_be_hidden()
    expect(nested_row).to_be_visible()
    expect(nested_row).to_have_attribute('aria-selected', 'true')
    expect(rows).to_have_count(1)
    component_filter.clear()
    expect(parent).to_have_attribute('aria-expanded', 'false')

    parent.press('ArrowRight')
    expect(parent).to_have_attribute('aria-expanded', 'true')
    expect(child).to_have_attribute('aria-expanded', 'false')
    expect(sibling).to_have_attribute('aria-expanded', 'false')
    expect(nested_row).to_be_hidden()
    expect(sibling_occurrence).to_be_hidden()
    child.press('ArrowRight')
    expect(child).to_have_attribute('aria-expanded', 'true')
    expect(nested_row).to_be_visible()
    expect(nested_row).to_have_attribute('aria-selected', 'true')
    expect(sibling_occurrence).to_be_hidden()
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))

    nested_row.press('ArrowLeft')
    expect(child).to_be_focused()
    child.press('ArrowRight')
    expect(nested_row).to_be_focused()
    parent.click()
    expect(parent).to_have_attribute('aria-expanded', 'false')
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tabs.first.click()
    expect(parent).to_have_count(0)
    tabs.nth(1).click()
    expect(parent).to_have_attribute('aria-expanded', 'false')
    reload_editor(page)
    expect(parent).to_have_attribute('aria-expanded', 'false')
    parent.press('Space')
    expect(child).to_have_attribute('aria-expanded', 'true')
    expect(sibling).to_have_attribute('aria-expanded', 'false')
    expect(nested_row).to_be_visible()

    # A designation belongs to the occurrence, even when all three share a body.
    properties_row.get_by_role('button', name='Изменить вхождение', exact=True).click()
    dialog.get_by_label('Обозначение', exact=True).fill('ВАЛ-017')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(nested_row).to_contain_text('ВАЛ-017')
    marked = save_document(page, tmp_path, 'designated.json')
    assert marked['schemaVersion'] == 60
    assert [i['id'] for i in marked['assemblyInstances'] if i.get('designation') == 'ВАЛ-017'] == [nested_id]

    actions = page.get_by_role('group', name='Управление группами дерева сборки')
    collapse = actions.get_by_role('button', name='Свернуть всё', exact=True)
    expand = actions.get_by_role('button', name='Развернуть всё', exact=True)
    expand.click()
    expect(expand).to_be_disabled()
    expect(rows).to_have_count(3)
    collapse.click()
    expect(collapse).to_be_disabled()
    expect(rows).to_have_count(1)
    expect(footer).to_have_text(re.compile(r'^3\b.*·\s*3\b'))
    component_filter.fill('вал-017')
    expect(rows).to_have_count(1)
    expect(nested_row).to_be_visible()
    expect(expand).to_be_disabled()
    expect(collapse).to_be_disabled()
    component_filter.fill(source['bodies'][0]['color'])
    expect(rows).to_have_count(3)
    component_filter.clear()
    expect(parent).to_have_attribute('aria-expanded', 'false')
    parent.click()
    expect(child).to_have_attribute('aria-expanded', 'false')
    expect(sibling).to_have_attribute('aria-expanded', 'false')
    expand.click()
    expect(rows).to_have_count(3)
    reload_editor(page)
    expect(nested_row).to_contain_text('ВАЛ-017')
    expect(rows).to_have_count(3)
