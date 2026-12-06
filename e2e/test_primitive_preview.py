"""Draft geometry preview updates before the scene transaction commits."""

import pytest
from playwright.sync_api import expect

from test_regression import browser, page, items


@pytest.mark.parametrize('title,field,value,edit_field,edit_value', [
    ('Добавить блок', 'Ширина', '4', 'Глубина', '3'),
    ('Добавить цилиндр', 'Радиус', '3', 'Диаметр', '8'),
    ('Добавить трубу', 'Внутренний радиус', '0.4', 'Внутренний радиус', '0.3'),
])
def test_primitive_preview_changes_without_writing_scene(page, title, field, value, edit_field, edit_value):
    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    search = page.locator('.command-search input')
    search.fill(title)
    search.press('Enter')
    original = items(page)
    create = page.get_by_role('dialog', name=title, exact=True)
    preview = create.get_by_role('img', name='Предпросмотр формы', exact=True)
    expect(preview).to_be_visible()
    canvases = page.locator('canvas').count()
    initial_geometry = preview.inner_html()
    if title == 'Добавить трубу':
        expect(preview.locator('[data-preview-path^="bore"]')).to_have_count(2)
    draft = create.get_by_label(field, exact=True)
    draft.fill('0')
    expect(preview).to_have_count(0)
    expect(create.get_by_text('Предпросмотр недоступен.', exact=True)).to_be_visible()
    expect(create.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
    draft.fill(value)
    expect(preview).to_be_visible()
    assert preview.inner_html() != initial_geometry
    expect(page.locator('canvas')).to_have_count(canvases)
    assert items(page) == original
    create.get_by_role('button', name='ОК', exact=True).click()
    expect(create).not_to_be_visible()
    selected = items(page)
    assert len(selected) == len(original) + 1

    page.get_by_role('button', name='Изменить параметры компонента', exact=True).click()
    edit = page.get_by_role('dialog', name='Параметры компонента', exact=True)
    preview = edit.get_by_role('img', name='Предпросмотр формы', exact=True)
    expect(preview).to_be_visible()
    initial_geometry = preview.inner_html()
    edit.get_by_label(edit_field, exact=True).fill(edit_value)
    assert preview.inner_html() != initial_geometry
    unrotated = preview.inner_html()
    edit.get_by_label('Поворот X', exact=True).fill('37')
    assert preview.inner_html() != unrotated
    edit.get_by_label('Поворот X', exact=True).fill('361')
    expect(preview).to_have_count(0)
    assert items(page) == selected
    page.keyboard.press('Escape')
    expect(edit).not_to_be_visible()
    assert items(page) == selected
    page.keyboard.press('Control+z')
    assert items(page) == original
