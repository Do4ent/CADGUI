"""Confirm validated primitive size, position, rotation, and pipe bore in one edit."""

import pytest
from playwright.sync_api import expect

from test_regression import browser, page, items


@pytest.mark.parametrize('kind,create_label,dimension_label', [
    ('box', 'Добавить блок', 'Ширина'),
    ('cylinder', 'Добавить цилиндр', 'Диаметр'),
    ('pipe', 'Добавить трубу', 'Внешний диаметр'),
])
def test_edit_dimensions_translation_and_rotation_confirm_cancel_undo(page, kind, create_label, dimension_label):
    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    search = page.locator('.command-search input')
    search.fill(create_label)
    search.press('Enter')
    create = page.get_by_role('dialog', name=create_label, exact=True)
    expect(create).to_be_visible()
    create.get_by_role('button', name='ОК', exact=True).click()
    expect(create).not_to_be_visible()
    opener = page.get_by_role('button', name='Изменить параметры компонента', exact=True)
    expect(opener).to_be_visible()
    original = items(page)[-1]
    assert original['kind'] == kind

    opener.click()
    editor = page.get_by_role('dialog', name='Параметры компонента', exact=True)
    width = editor.get_by_label(dimension_label, exact=True)
    x = editor.get_by_label('Положение X', exact=True)
    angle = editor.get_by_label('Поворот Z', exact=True)
    confirm = editor.get_by_role('button', name='ОК', exact=True)
    expect(width).to_have_value(str(original['size'][0]))
    width.fill('0')
    expect(confirm).to_be_disabled()
    width.fill('5.5')
    x.fill('1e999')
    expect(confirm).to_be_disabled()
    x.fill('-2.25')
    angle.fill('361')
    expect(confirm).to_be_disabled()
    angle.fill('90')
    if kind == 'pipe':
        inner = editor.get_by_label('Внутренний радиус', exact=True)
        expect(inner).to_have_value(str(original['innerRadius']))
        inner.fill('')
        expect(confirm).to_be_disabled()
        inner.fill('2.75')
        expect(confirm).to_be_disabled()
        inner.fill('0.875')
    expect(confirm).to_be_enabled()
    assert items(page)[-1] == original
    page.keyboard.press('Escape')
    expect(editor).not_to_be_visible()
    expect(opener).to_be_focused()
    assert items(page)[-1] == original

    opener.click()
    width.fill('5.5')
    x.fill('-2.25')
    angle.fill('90')
    if kind == 'pipe':
        inner.fill('0.875')
    confirm.click()
    expect(editor).not_to_be_visible()
    edited = items(page)[-1]
    assert edited == {
        **original,
        **({'innerRadius': 0.875} if kind == 'pipe' else {}),
        'rotation': [0, 0, 90],
        'pos': [-2.25, *original['pos'][1:]],
        'size': [5.5, original['size'][1], original['size'][2] if kind == 'box' else 5.5],
    }

    opener.click()
    confirm.click()
    expect(editor).not_to_be_visible()
    assert items(page)[-1] == edited

    page.keyboard.press('Control+z')
    assert items(page)[-1] == original
    page.keyboard.press('Control+y')
    assert items(page)[-1] == edited

    page.reload()
    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    component_id = edited['id']
    page.locator(f'[data-tree-id="{component_id}"]').click()
    assert items(page)[-1] == edited
    opener.click()
    expect(angle).to_have_value('90')
    if kind == 'pipe':
        expect(inner).to_have_value('0.875')


def test_legacy_pipe_allows_edits_without_adding_a_bore(page):
    from test_documents import import_json

    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    legacy_pipe = {
        'id': 'legacy-pipe', 'kind': 'pipe', 'name': 'Труба из старого документа',
        'pos': [0, 0, 0], 'size': [4, 2, 4], 'color': '#a5b0bf', 'visible': True, 'group': 'Трубы',
    }
    import_json(page, {
        'schemaVersion': 1, 'id': 'legacy-pipe-document', 'name': 'Старая труба',
        'modifiedAt': '2025-01-01T00:00:00.000Z', 'items': [legacy_pipe],
    })
    page.get_by_role('treeitem', name=legacy_pipe['name']).click()
    opener = page.get_by_role('button', name='Изменить параметры компонента', exact=True)
    opener.click()
    editor = page.get_by_role('dialog', name='Параметры компонента', exact=True)
    inner = editor.get_by_label('Внутренний радиус', exact=True)
    confirm = editor.get_by_role('button', name='ОК', exact=True)
    expect(inner).to_have_value('')
    editor.get_by_label('Положение X', exact=True).fill('1')
    confirm.click()
    expect(editor).not_to_be_visible()
    moved = {**legacy_pipe, 'pos': [1, 0, 0]}
    assert items(page) == [moved]

    opener.click()
    inner.fill('1')
    confirm.click()
    expect(editor).not_to_be_visible()
    assert items(page) == [{**moved, 'innerRadius': 1}]
    page.keyboard.press('Control+z')
    assert items(page) == [moved]
